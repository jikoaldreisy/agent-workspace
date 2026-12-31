import assert from "node:assert/strict";
import { test } from "node:test";
import { readInstalledPacks, renderBlock, upsertBlock } from "../src/merge/markers.js";
import { mergeSettings, type SettingsAdditions } from "../src/merge/settings.js";

const additions: SettingsAdditions = {
  deny: ["Edit(.env)", "Edit(*.pem)"],
  hooks: [
    {
      event: "PreToolUse",

      identity: "hooks/protect.mjs",
      entry: {
        matcher: "Edit",
        hooks: [{ type: "command", command: "node", args: ["x/hooks/protect.mjs"], timeout: 10 }],
      },
    },
  ],
};
const merge = (text?: string) => mergeSettings(text, additions, "settings.json");

test("settings: keeps every user value and adds what is missing", () => {
  const user = {
    model: "opus",
    permissions: { allow: ["Bash(ls *)"], deny: ["Edit(.env)", "Read(secret)"] },
    hooks: { PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: "mine.sh" }] }], Stop: [] },
  };
  const result = JSON.parse(merge(JSON.stringify(user)).text);
  assert.equal(result.model, "opus");
  assert.deepEqual(result.permissions.allow, ["Bash(ls *)"]);
  assert.deepEqual(result.permissions.deny, ["Edit(.env)", "Read(secret)", "Edit(*.pem)"]);
  assert.deepEqual(result.hooks.PreToolUse[0], user.hooks.PreToolUse[0]);
  assert.equal(result.hooks.PreToolUse.length, 2);
  assert.deepEqual(result.hooks.Stop, []);
});

test("settings: a second merge returns the text untouched", () => {
  const once = merge("{}").text;
  assert.equal(merge(once).text, once);
});

test("settings: a hook the user adjusted is not added again", () => {
  const settings = JSON.parse(merge().text);
  settings.hooks.PreToolUse[0].hooks[0].timeout = 99;
  settings.hooks.PreToolUse[0].matcher = "Write";
  const text = JSON.stringify(settings);
  assert.equal(merge(text).text, text);
});

test("settings: keeps indentation, CRLF and a byte order mark", () => {
  const text = merge('\uFEFF{\r\n\t"model": "opus"\r\n}\r\n').text;
  assert.ok(text.startsWith('\uFEFF{\r\n\t"model"'));
  assert.ok(!/[^\r]\n/.test(text));
});

test("settings: refuses invalid JSON, comments and unexpected types", () => {
  assert.throws(() => merge("{ nope"), /not valid JSON/);
  assert.throws(() => merge('{\n// note\n"model": "opus" }'), /not valid JSON/);
  assert.throws(() => merge("[]"), /JSON object/);
  assert.throws(() => merge('{"permissions":{"deny":"Edit"}}'), /permissions\.deny has an unexpected type/);
  assert.throws(() => merge('{"hooks":[]}'), /hooks has an unexpected type/);
});

test("markers: appends, then replaces only the block", () => {
  const mine = "# My project\n\nMy rules.\n";
  const first = upsertBlock(mine, renderBlock({ packs: ["core"] }, "one"), "CLAUDE.md");
  assert.ok(first.startsWith(mine));
  const edited = `${first}\nAfter.\n`;
  const second = upsertBlock(edited, renderBlock({ packs: ["core", "rust"] }, "two"), "CLAUDE.md");
  assert.ok(second.startsWith(mine) && second.endsWith("\nAfter.\n"));
  assert.ok(second.includes("two") && !second.includes("one"));
  assert.deepEqual(readInstalledPacks(second, "CLAUDE.md"), { packs: ["core", "rust"] });
  assert.equal(upsertBlock(second, renderBlock({ packs: ["core", "rust"] }, "two"), "CLAUDE.md"), second);
});

test("markers: keeps CRLF and content containing $ sequences", () => {
  const result = upsertBlock("a\r\nb", renderBlock({ packs: ["core"] }, "cost $& $1"), "CLAUDE.md");
  assert.ok(!/[^\r]\n/.test(result));
  assert.ok(result.includes("cost $& $1"));
});

test("markers: refuses damaged blocks", () => {
  const start = "<!-- agent-workspace:start packs=core -->";
  const end = "<!-- agent-workspace:end -->";
  for (const text of [start, end, `${end}\n${start}`, `${start}\n${start}\n${end}`]) {
    assert.throws(() => upsertBlock(text, "x", "CLAUDE.md"), /damaged agent-workspace markers/);
  }
});
