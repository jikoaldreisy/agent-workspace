import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { packsRoot } from "../src/packs.js";
import { brokenReferences, validatePacks } from "../src/validate.js";
import { tempDir, write } from "./helpers.js";

test("the shipped packs are valid", () => {
  assert.deepEqual(validatePacks(packsRoot()), []);
});

test("reports broken packs", (t) => {
  const root = tempDir(t);
  const agent = (name: string, extra = "access: read-only", body = "Do it.") =>
    `---\nname: ${name}\ndescription: Use when testing.\n${extra}\n---\n${body}\n`;
  write(
    root,
    "core/pack.json",
    '{ "title": "Core", "description": "d", "hooks": [{ "event": "x", "script": "gone.mjs" }] }',
  );
  write(root, "core/agents/same.md", agent("same"));
  write(root, "core/agents/no-frontmatter.md", "hello");
  write(root, "core/agents/x-reviewer.md", agent("x-reviewer", "access: edit"));
  write(
    root,
    "core/agents/filler.md",
    agent("filler", "access: run\ntols: x", "You are a senior software engineer."),
  );
  write(
    root,
    "core/skills/long/SKILL.md",
    `---\nname: long\ndescription: Something.\n---\n${"line\n".repeat(150)}`,
  );
  write(
    root,
    "core/skills/refs/SKILL.md",
    "---\nname: refs\ndescription: Use it.\nkind: implementation\n---\nSee [a](references/gone.md).\n\n## Other\n",
  );
  write(root, "extra/pack.json", '{ "title": "Extra", "description": "d" }');
  write(root, "extra/agents/same.md", agent("same"));

  const problems = validatePacks(root).join("\n");
  for (const expected of [
    /unknown hook event "x"/,
    /hook script "gone\.mjs" does not exist/,
    /duplicate agent name "same"/,
    /no-frontmatter\.md: no YAML frontmatter/,
    /reviewers must have access: read-only/,
    /unknown field "tols"/,
    /role-play filler/,
    /must be under 150 lines/,
    /must say when to use it/,
    /broken reference: references\/gone\.md/,
    /must end with a "Run the project's checks" section/,
  ]) {
    assert.match(problems, expected);
  }
});

test("reference check ignores URLs, anchors and code blocks", (t) => {
  const root = tempDir(t);
  write(root, "references/here.md", "");
  const text =
    "[u](https://example.com) [h](#top) [ok](references/here.md#part) `references/here.md`\n```\n[x](nope.md)\n```\n`scripts/gone.sh`\n";
  assert.deepEqual(brokenReferences(text, path.join(root)), ["scripts/gone.sh"]);
});
