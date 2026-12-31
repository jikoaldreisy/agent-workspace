import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { parse as parseToml } from "smol-toml";
import { parse as parseYaml } from "yaml";
import { parseFrontmatter } from "../src/frontmatter.js";
import { mergeIgnore } from "../src/merge/ignore.js";
import { availablePacks, loadPack } from "../src/packs.js";
import { fixture, read, run, snapshot, write } from "./helpers.js";

const packs = availablePacks().map((name) => loadPack(name));
const agents = packs.flatMap((pack) => pack.agents);
const skills = packs.flatMap((pack) => pack.skills);
const patterns = packs.flatMap((pack) => pack.protectedFiles);

interface CodexHooks {
  hooks: Record<string, Array<{ matcher: string; hooks: Array<{ command: string }> }>>;
}
interface CursorHooks {
  version: number;
  hooks: Record<string, Array<{ command: string; matcher: string }>>;
}

const init = (root: string, agent: string, ...rest: string[]) => {
  const result = run(root, ["init", "--yes", "--agent", agent, ...rest]);
  assert.equal(result.code, 0, result.all);
  return result;
};

/** Run a hook command the way the tool does: through a shell, with JSON on stdin. */
function shell(command: string, cwd: string, input: unknown) {
  const result = spawnSync(command, { shell: true, cwd, encoding: "utf8", input: JSON.stringify(input) });
  return {
    code: result.status,
    err: result.stderr,
    out: result.stdout ? JSON.parse(result.stdout) : undefined,
  };
}

for (const agent of ["codex", "cursor"]) {
  for (const name of ["react", "nestjs", "cmake", "cargo", "monorepo"]) {
    test(`${agent}: init on ${name} is repeatable and stays out of Claude's files`, (t) => {
      const root = fixture(t, name);
      const before = snapshot(root);
      const dry = run(root, ["init", "--dry-run", "--agent", agent]);
      assert.equal(dry.code, 0, dry.all);
      assert.deepEqual(snapshot(root), before);

      init(root, agent);
      const first = snapshot(root);
      for (const [file, content] of Object.entries(before)) assert.equal(first[file], content, file);
      assert.deepEqual(
        Object.keys(first).filter((file) => /^\.claude|^CLAUDE/.test(file)),
        [],
      );
      assert.match(init(root, agent).out, /Already up to date/);
      assert.deepEqual(snapshot(root), first);
    });
  }

  test(`${agent}: existing files are skipped without --force, and user hooks are kept`, (t) => {
    const root = fixture(t, "react");
    const skill = agent === "codex" ? ".agents/skills/onboard/SKILL.md" : ".cursor/skills/onboard/SKILL.md";
    const hooks = `.${agent}/hooks.json`;
    write(root, skill, "mine");
    write(root, "AGENTS.md", "# My rules\n");
    write(root, hooks, '{ "note": "mine", "hooks": { "stop": [{ "command": "x" }] } }');
    assert.match(init(root, agent).out, /skip.*SKILL\.md/);
    assert.equal(read(root, skill), "mine");
    assert.ok(read(root, "AGENTS.md").startsWith("# My rules\n"));
    const merged = JSON.parse(read(root, hooks));
    assert.equal(merged.note, "mine");
    assert.deepEqual(merged.hooks.stop, [{ command: "x" }]);
    init(root, agent, "--force");
    assert.notEqual(read(root, skill), "mine");
    assert.ok(read(root, "AGENTS.md").startsWith("# My rules\n"));
  });

  test(`${agent}: doctor passes after init and reports what is missing`, (t) => {
    const root = fixture(t, "react");
    const bin = path.join(root, "bin");
    mkdirSync(bin);
    const env = { ...process.env, PATH: bin, Path: bin };
    assert.match(run(root, ["doctor", "--agent", agent], env).out, /not installed here for/);
    init(root, agent);
    const healthy = run(root, ["doctor", "--agent", agent], env);
    // Codex is a CLI, so a missing command is an error. Cursor may be a desktop app only.
    assert.equal(healthy.code, agent === "codex" ? 1 : 0, healthy.all);
    assert.match(healthy.out, agent === "codex" ? /^1 errors/m : /^0 errors/m);
    assert.match(healthy.out, /No working "node"/);
    assert.match(healthy.out, /files are present/);
    rmSync(path.join(root, `.${agent}/hooks/agent-workspace/protect-files.mjs`));
    const broken = run(root, ["doctor", "--agent", agent], env);
    assert.equal(broken.code, 1);
    assert.match(broken.out, new RegExp(`protect-files\\.mjs is missing.*--agent ${agent}`));
  });
}

test("codex: agents are valid TOML with the pack's text, and limits are stated", (t) => {
  const root = fixture(t, "monorepo");
  const { all } = init(root, "codex");
  for (const agent of agents) {
    const data = parseToml(read(root, `.codex/agents/${agent.name}.toml`));
    assert.deepEqual(Object.keys(data), ["name", "description", "developer_instructions"]);
    assert.equal(data.name, agent.name);
    assert.equal(data.description, agent.description);
    const text = String(data.developer_instructions);
    assert.ok(text.includes(agent.body.trim()), agent.name);
    if (agent.access === "read-only")
      assert.match(text, /^You have read-only access\. Use shell commands only to read/);
    if (agent.access === "run") assert.match(text, /^You may run commands, but don't edit/);
  }
  assert.match(all, /Codex can't limit what a single agent may do.*code-reviewer.*test-runner/);
  assert.match(all, /needs Node\.js and your approval in \/hooks/);
});

test("codex and cursor: only flash-device and db-migration are reserved for the user", (t) => {
  const root = fixture(t, "monorepo");
  init(root, "codex");
  init(root, "cursor");
  for (const skill of skills) {
    const reserved = ["flash-device", "db-migration"].includes(skill.name);
    // Cursor also reads .agents/skills, so Codex's copy must carry Cursor's switch as well.
    for (const dir of [".agents/skills", ".cursor/skills"]) {
      const { data, body } = parseFrontmatter(read(root, `${dir}/${skill.name}/SKILL.md`));
      assert.equal(data.name, skill.name);
      assert.equal(data.description, skill.description);
      assert.equal(data["disable-model-invocation"], reserved ? true : undefined, skill.name);
      assert.equal(body.trim(), skill.body.trim());
      for (const file of skill.files)
        assert.equal(read(root, `${dir}/${skill.name}/${file.path}`), file.content);
    }
    const policy = snapshot(root)[`.agents/skills/${skill.name}/agents/openai.yaml`];
    assert.equal(policy !== undefined, reserved, skill.name);
    if (policy) assert.deepEqual(parseYaml(policy), { policy: { allow_implicit_invocation: false } });
  }
});

test("cursor: reviewers are readonly, and other limits are stated", (t) => {
  const root = fixture(t, "monorepo");
  const { all } = init(root, "cursor");
  for (const agent of agents) {
    const { data, body } = parseFrontmatter(read(root, `.cursor/agents/${agent.name}.md`));
    assert.equal(data.readonly, agent.access === "read-only" ? true : undefined, agent.name);
    if (agent.access === "run") assert.match(body.trim(), /^You may run commands, but don't edit/);
  }
  assert.match(all, /can't let an agent run commands but not edit.*test-runner/);
});

test("codex: the registered hooks block and allow patches, from the root or a subfolder", (t) => {
  const root = fixture(t, "monorepo");
  init(root, "codex");
  const { hooks } = JSON.parse(read(root, ".codex/hooks.json")) as CodexHooks;
  const [group] = hooks.PreToolUse ?? [];
  assert.equal(group?.matcher, "^apply_patch$");
  const command = group?.hooks[0]?.command ?? "";
  // Characters that sh, cmd.exe or PowerShell would expand inside double quotes.
  assert.ok(!/[$!%`\\]/.test(command), command);
  const patch = (cwd: string, ...lines: string[]) =>
    shell(command, cwd, {
      cwd,
      hook_event_name: "PreToolUse",
      tool_name: "apply_patch",
      tool_input: { command: ["*** Begin Patch", ...lines, "*** End Patch"].join("\n") },
    });
  for (const cwd of [root, path.join(root, "apps/web")]) {
    for (const lines of [
      ["*** Add File: .env", "+A=1"],
      ["*** Update File: src/a.ts", "@@", "-a", "+b", "*** Update File: config/.env.weird", "@@", "-a", "+b"],
      ["*** Delete File: package-lock.json"],
      ["*** Update File: a.txt", "*** Move to: keys/server.pem", "@@", "-a", "+b"],
    ]) {
      const { out } = patch(cwd, ...lines);
      assert.equal(out?.hookSpecificOutput.permissionDecision, "deny", lines.join("|"));
      assert.deepEqual(Object.keys(out), ["hookSpecificOutput"]);
    }
    const allowed = patch(
      cwd,
      "*** Add File: .env.example",
      "+*** Add File: .env",
      "*** Add File: a.ts",
      "+a",
    );
    assert.deepEqual({ code: allowed.code, out: allowed.out }, { code: 0, out: undefined }, allowed.err);
  }
  // An unreadable patch is let through, but not silently.
  const unknown = patch(root);
  assert.equal(unknown.code, 1);
  assert.match(unknown.err, /was not checked/);
});

test("cursor: the registered hooks use Cursor's input and output", (t) => {
  const root = fixture(t, "monorepo");
  init(root, "cursor", "--workspaces");
  for (const dir of [".", "apps/web"]) {
    const cwd = path.join(root, dir);
    const config = JSON.parse(read(cwd, ".cursor/hooks.json")) as CursorHooks;
    assert.equal(config.version, 1);
    const [before] = config.hooks.preToolUse ?? [];
    assert.equal(before?.matcher, "Write|Delete");
    const write = (file: string) =>
      shell(before?.command ?? "", cwd, {
        cwd,
        hook_event_name: "preToolUse",
        tool_name: "Write",
        tool_input: { file_path: path.join(cwd, file) },
      });
    const denied = write(".env.weird").out;
    assert.equal(denied.permission, "deny");
    assert.match(denied.user_message, /\.env\.weird/);
    assert.equal(write(".env.example").out, undefined);
    assert.equal(write("src/a.ts").code, 0);
  }
});

test("codex and cursor: the format hook formats every edited file", (t) => {
  for (const agent of ["codex", "cursor"]) {
    const root = fixture(t, "react");
    init(root, agent);
    write(root, ".prettierrc", "{}");
    write(root, "node_modules/prettier/package.json", '{ "bin": "cli.cjs" }');
    write(
      root,
      "node_modules/prettier/cli.cjs",
      'const fs = require("fs"); const f = process.argv.at(-1); fs.writeFileSync(f, fs.readFileSync(f, "utf8").toUpperCase());',
    );
    for (const file of ["a.ts", "b.ts", "c.ts"]) write(root, file, "abc");
    if (agent === "codex") {
      const { hooks } = JSON.parse(read(root, ".codex/hooks.json")) as CodexHooks;
      const command =
        "*** Begin Patch\n*** Update File: a.ts\n*** Delete File: gone.ts\n*** Update File: b.ts\n";
      const { out } = shell(hooks.PostToolUse?.[0]?.hooks[0]?.command ?? "", root, {
        cwd: root,
        hook_event_name: "PostToolUse",
        tool_name: "apply_patch",
        tool_input: { command },
      });
      assert.match(out.hookSpecificOutput.additionalContext, /a\.ts, b\.ts/);
      assert.equal(read(root, "b.ts"), "ABC");
    } else {
      const { hooks } = JSON.parse(read(root, ".cursor/hooks.json")) as CursorHooks;
      const input = { hook_event_name: "afterFileEdit", file_path: path.join(root, "a.ts"), edits: [] };
      assert.equal(shell(hooks.afterFileEdit?.[0]?.command ?? "", root, input).out, undefined);
    }
    assert.equal(read(root, "a.ts"), "ABC");
    assert.equal(read(root, "c.ts"), "abc");
  }
});

test("codex and cursor share one AGENTS.md block without undoing each other", (t) => {
  const root = fixture(t, "react");
  init(root, "codex", "--stack", "react");
  init(root, "cursor", "--stack", "rust");
  const text = read(root, "AGENTS.md");
  assert.match(text, /^<!-- agent-workspace:start codex=core,react cursor=core,rust -->$/m);
  assert.equal(text.match(/agent-workspace:start/g)?.length, 1);
  assert.match(text, /Codex: start a skill/);
  assert.match(text, /Cursor: start a skill/);
  assert.match(init(root, "codex", "--stack", "react").out, /Already up to date/);
  assert.match(init(root, "cursor", "--stack", "rust").out, /Already up to date/);
  assert.equal(read(root, "AGENTS.md"), text);
  // Each tool keeps its own packs.
  assert.match(run(root, ["list", "--agent", "codex"]).out, /^rust:/m);
  assert.match(run(root, ["list", "--agent", "cursor"]).out, /^rust \[installed\]:/m);
});

test("the order of installing claude and codex doesn't matter", (t) => {
  const one = fixture(t, "react");
  init(one, "claude");
  init(one, "codex");
  const two = fixture(t, "react");
  init(two, "codex");
  init(two, "claude");
  // The generated AGENTS.md repeats what CLAUDE.md says, so it isn't imported.
  assert.deepEqual(snapshot(two), snapshot(one));
  const three = fixture(t, "react");
  write(three, "AGENTS.md", "# Team rules\n");
  init(three, "codex");
  init(three, "claude");
  assert.match(read(three, "CLAUDE.md"), /^@AGENTS\.md\n/);
});

test("cursor: .cursorignore keeps the user's lines last, so their exceptions win", (t) => {
  const root = fixture(t, "react");
  write(root, ".cursorignore", "dist/\n!yarn.lock\n");
  init(root, "cursor");
  const text = read(root, ".cursorignore");
  assert.ok(text.endsWith("\ndist/\n!yarn.lock\n"));
  for (const pattern of patterns) assert.ok(text.split("\n").includes(pattern), pattern);
  assert.deepEqual(mergeIgnore(text, patterns), { text, added: 0 });
  assert.equal(mergeIgnore("a\r\n", ["b"]).text.replaceAll("\r\n", "").includes("\n"), false);
});

test("--workspaces: cursor protects package folders, codex doesn't need it", (t) => {
  const root = fixture(t, "monorepo");
  assert.match(init(root, "cursor").out, /Pass --workspaces to add \.cursor\/hooks\.json and \.cursorignore/);
  init(root, "cursor", "--workspaces");
  assert.match(read(root, "apps/web/.cursor/hooks.json"), /node \.\.\/\.\.\/\.cursor\/hooks/);
  assert.ok(read(root, "apps/web/.cursorignore").includes("*.pem"));

  const other = fixture(t, "monorepo");
  const { out } = init(other, "codex", "--workspaces");
  assert.match(out, /--workspaces isn't needed/);
  assert.deepEqual(
    Object.keys(snapshot(other)).filter((file) => /^apps.*\.codex/.test(file)),
    [],
  );
});

test("warns when another file changes what the tool reads", (t) => {
  const root = fixture(t, "react");
  init(root, "claude");
  write(root, "AGENTS.override.md", "x");
  assert.match(init(root, "codex").all, /AGENTS\.override\.md instead of AGENTS\.md/);
  assert.match(init(root, "cursor").all, /also loads \.claude\/[\s\S]*also loads \.agents\/skills/);
});
