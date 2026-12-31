import assert from "node:assert/strict";
import { chmodSync, existsSync, readdirSync, rmSync, symlinkSync } from "node:fs";
import path from "node:path";
import { type TestContext, test } from "node:test";
import { fixture, read, run, snapshot, tempDir, write } from "./helpers.js";

const REVIEWER = ".claude/agents/code-reviewer.md";

/** Windows needs a privilege to create symlinks; skip there when it is missing. */
function link(t: TestContext, target: string, file: string, type: "file" | "dir"): boolean {
  try {
    symlinkSync(target, file, type);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EPERM") throw error;
    t.skip("symlinks are not permitted here");
    return false;
  }
}

for (const name of ["react", "nestjs", "cmake", "cargo", "monorepo"]) {
  test(`init on ${name}: installs, and a second run changes nothing`, (t) => {
    const root = fixture(t, name);
    const source = snapshot(root);
    const first = run(root, ["init", "--yes"]);
    assert.equal(first.code, 0, first.all);
    const after = snapshot(root);
    for (const file of [
      "CLAUDE.md",
      ".claude/settings.json",
      REVIEWER,
      ".claude/agents/test-runner.md",
      ".claude/agents/debugger.md",
      ".claude/skills/onboard/SKILL.md",
      ".claude/skills/plan-feature/SKILL.md",
      ".claude/skills/fix-bug/SKILL.md",
      ".claude/skills/prepare-pr/SKILL.md",
      ".claude/hooks/agent-workspace/protect-files.mjs",
      ".claude/hooks/agent-workspace/format-file.mjs",
    ]) {
      assert.ok(after[file], `${file} was not created`);
    }
    for (const [file, content] of Object.entries(source)) assert.equal(after[file], content);

    const second = run(root, ["init", "--yes"]);
    assert.equal(second.code, 0);
    assert.match(second.out, /Already up to date/);
    assert.deepEqual(snapshot(root), after);
  });
}

test("dry run writes nothing and needs no confirmation", (t) => {
  const root = fixture(t, "react");
  const before = snapshot(root);
  const { code, out } = run(root, ["init", "--dry-run"]);
  assert.equal(code, 0);
  assert.match(out, /create +CLAUDE\.md/);
  assert.match(out, /Nothing was changed/);
  assert.deepEqual(snapshot(root), before);
});

test("an existing file is skipped, and only --force replaces it", (t) => {
  const root = fixture(t, "react");
  write(root, REVIEWER, "mine\n");
  const { out } = run(root, ["init", "--yes"]);
  assert.match(out, /skipped +\.claude\/agents\/code-reviewer\.md/);
  assert.equal(read(root, REVIEWER), "mine\n");
  assert.match(run(root, ["init", "--yes", "--force"]).out, /overwrite +\.claude\/agents\/code-reviewer\.md/);
  assert.match(read(root, REVIEWER), /^---\nname: code-reviewer/);
});

test("--force keeps user settings and text outside the markers", (t) => {
  const root = fixture(t, "react");
  write(root, "CLAUDE.md", "# Mine\n");
  write(root, ".claude/settings.json", '{ "model": "opus", "permissions": { "deny": ["Read(x)"] } }');
  assert.equal(run(root, ["init", "--yes", "--force"]).code, 0);
  assert.ok(read(root, "CLAUDE.md").startsWith("# Mine\n"));
  const settings = JSON.parse(read(root, ".claude/settings.json"));
  assert.equal(settings.model, "opus");
  assert.equal(settings.permissions.deny[0], "Read(x)");
  assert.ok(settings.permissions.deny.includes("Edit(.env)"));
});

test("the generated files match Claude Code's format", (t) => {
  const root = fixture(t, "react");
  run(root, ["init", "--yes"]);
  assert.match(read(root, REVIEWER), /^tools: Read, Grep, Glob$/m);
  assert.match(read(root, ".claude/agents/debugger.md"), /^tools: .*Edit, Write$/m);
  const { hooks, permissions } = JSON.parse(read(root, ".claude/settings.json"));
  assert.deepEqual(hooks.PreToolUse[0], {
    matcher: "Edit|Write|NotebookEdit",
    hooks: [
      {
        type: "command",
        command: "node",
        // biome-ignore lint/suspicious/noTemplateCurlyInString: Claude Code expands this placeholder
        args: ["${CLAUDE_PROJECT_DIR}/.claude/hooks/agent-workspace/protect-files.mjs"],
        timeout: 10,
      },
    ],
  });
  // Broad env rules would also block .env.example, and no allow rule can undo a deny rule.
  for (const rule of permissions.deny) assert.ok(!/^Edit\((!|\.env\.?\*\))/.test(rule), rule);
});

test("a new CLAUDE.md imports an existing AGENTS.md", (t) => {
  const root = fixture(t, "react");
  write(root, "AGENTS.md", "Shared rules\n");
  run(root, ["init", "--yes"]);
  assert.ok(read(root, "CLAUDE.md").startsWith("@AGENTS.md\n"));
  assert.equal(read(root, "AGENTS.md"), "Shared rules\n");
  assert.match(run(root, ["init", "--yes"]).out, /Already up to date/);
});

test("uses .claude/CLAUDE.md when that is the project's instructions file", (t) => {
  const root = fixture(t, "react");
  write(root, ".claude/CLAUDE.md", "Mine\n");
  run(root, ["init", "--yes"]);
  assert.ok(!existsSync(path.join(root, "CLAUDE.md")));
  assert.match(read(root, ".claude/CLAUDE.md"), /^Mine\n\n<!-- agent-workspace:start/);
});

test("invalid settings or damaged markers stop the run before any write", (t) => {
  for (const [file, content] of [
    [".claude/settings.json", "{ nope"],
    ["CLAUDE.md", "<!-- agent-workspace:end -->\n"],
  ] as const) {
    const root = tempDir(t);
    write(root, file, content);
    const { code, err } = run(root, ["init", "--yes"]);
    assert.equal(code, 1);
    assert.match(err, /Nothing was written/);
    assert.deepEqual(snapshot(root), { [file]: content });
  }
});

test("refuses to write through a symlink that leaves the project", (t) => {
  const root = tempDir(t);
  const outside = tempDir(t);
  if (!link(t, outside, path.join(root, ".claude"), "dir")) return;
  const { code, err } = run(root, ["init", "--yes", "--force"]);
  assert.equal(code, 1);
  assert.match(err, /leads outside the project/);
  assert.deepEqual(readdirSync(outside), []);
  assert.deepEqual(readdirSync(root), [".claude"]);
});

test("follows a symlink that stays inside the project", (t) => {
  const root = tempDir(t);
  write(root, "AGENTS.md", "Shared\n");
  if (!link(t, "AGENTS.md", path.join(root, "CLAUDE.md"), "file")) return;
  assert.equal(run(root, ["init", "--yes"]).code, 0);
  assert.match(read(root, "AGENTS.md"), /^Shared\n\n<!-- agent-workspace:start/);
});

test("without a terminal, init needs --yes or --dry-run", (t) => {
  const root = fixture(t, "react");
  const before = snapshot(root);
  const { code, err } = run(root, ["init"]);
  assert.equal(code, 2);
  assert.match(err, /--yes or --dry-run/);
  assert.deepEqual(snapshot(root), before);
});

test("codex and cursor are rejected with a clear message", (t) => {
  const root = fixture(t, "react");
  const before = snapshot(root);
  for (const agent of ["codex", "cursor"]) {
    const { code, err } = run(root, ["init", "--yes", "--agent", agent]);
    assert.equal(code, 1);
    assert.match(err, new RegExp(`--agent ${agent} is not supported yet`));
  }
  assert.deepEqual(snapshot(root), before);
});

test("usage errors exit with code 2", (t) => {
  const root = tempDir(t);
  for (const args of [
    [],
    ["nope"],
    ["init", "--nope"],
    ["init", "extra"],
    ["add"],
    ["add", "nope"],
    ["init", "--yes", "--stack", "nope"],
    ["list", "--stack", "core"],
    ["init", "--agent", "nope"],
  ]) {
    assert.equal(run(root, args).code, 2, args.join(" "));
  }
  assert.deepEqual(snapshot(root), {});
});

test("add installs into a project, and list marks the pack", (t) => {
  const root = tempDir(t);
  assert.equal(run(root, ["add", "core", "--yes"]).code, 0);
  assert.match(run(root, ["list"]).out, /^core \[installed\]/m);
});

test("doctor passes after init, and reports missing Node and missing files", (t) => {
  const root = fixture(t, "react");
  const bin = tempDir(t);
  const env = (dir: string): NodeJS.ProcessEnv => {
    const { PATH: _a, Path: _b, ...rest } = process.env;
    return { ...rest, PATH: dir };
  };
  const windows = process.platform === "win32";
  const fake = windows ? "claude.cmd" : "claude";
  write(bin, fake, windows ? "@echo 9.9.9\r\n" : "#!/bin/sh\necho 9.9.9\n");
  if (!windows) chmodSync(path.join(bin, fake), 0o755);

  assert.match(run(root, ["doctor"], env(bin)).out, /not installed here/);
  run(root, ["init", "--yes"]);
  const healthy = run(root, ["doctor"], env(bin));
  assert.equal(healthy.code, 0, healthy.all);
  assert.match(healthy.out, /\[ok\] +Claude Code: 9\.9\.9/);
  assert.match(healthy.out, /\[warn\] +No working "node" on PATH/);
  assert.match(healthy.out, /deny rules protect env files/);

  rmSync(path.join(root, REVIEWER));
  const broken = run(root, ["doctor"], env(tempDir(t)));
  assert.equal(broken.code, 1);
  assert.match(broken.out, /Claude Code not found/);
  assert.match(broken.out, /code-reviewer\.md is missing/);
});
