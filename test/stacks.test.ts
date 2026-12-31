import assert from "node:assert/strict";
import { test } from "node:test";
import { availablePacks, loadPack } from "../src/packs.js";
import { fixture, read, run, snapshot, write } from "./helpers.js";

const EXPECTED = {
  react: { pack: "react", agent: "react-reviewer", skills: ["react-component"] },
  nestjs: { pack: "nestjs", agent: "nest-reviewer", skills: ["nest-endpoint", "db-migration"] },
  cmake: { pack: "embedded-c", agent: "firmware-reviewer", skills: ["new-driver", "flash-device"] },
  cargo: { pack: "rust", agent: "rust-reviewer", skills: ["rust-module"] },
};
const PACKAGES = ["apps/api", "apps/web", "firmware", "tools/cli"];
const settingsOf = (dir: string) => `${dir}/.claude/settings.json`;

for (const [name, { pack, agent, skills }] of Object.entries(EXPECTED)) {
  test(`init on ${name} installs only core and the ${pack} pack`, (t) => {
    const root = fixture(t, name);
    assert.equal(run(root, ["init", "--yes"]).code, 0);
    const files = Object.keys(snapshot(root));
    assert.match(read(root, `.claude/agents/${agent}.md`), /^tools: Read, Grep, Glob$/m);
    for (const skill of skills) assert.ok(files.includes(`.claude/skills/${skill}/SKILL.md`));
    assert.equal(files.filter((file) => file.startsWith(".claude/agents/")).length, 4);
    assert.match(read(root, "CLAUDE.md"), new RegExp(`packs=core,${pack} -->`));
  });
}

test("only flash-device and db-migration are reserved for the user", (t) => {
  const reserved = availablePacks().flatMap((name) =>
    loadPack(name)
      .skills.filter((skill) => skill.userOnly)
      .map((skill) => skill.name),
  );
  assert.deepEqual(reserved.sort(), ["db-migration", "flash-device"]);

  const root = fixture(t, "monorepo");
  run(root, ["init", "--yes"]);
  for (const [file, content] of Object.entries(snapshot(root))) {
    if (!file.endsWith("/SKILL.md")) continue;
    const expected = reserved.some((name) => file.includes(`/${name}/`));
    assert.equal(/^disable-model-invocation: true$/m.test(content), expected, file);
  }
  assert.match(
    read(root, "CLAUDE.md"),
    /Only the user starts these skills: `\/flash-device`, `\/db-migration`\./,
  );
});

test("a monorepo gets every pack, and the instructions say where each stack lives", (t) => {
  const root = fixture(t, "monorepo");
  run(root, ["init", "--yes"]);
  const text = read(root, "CLAUDE.md");
  for (const line of [
    "React: `apps/web/`",
    "NestJS: `apps/api/`",
    "C/C++ and firmware: `firmware/`",
    "Rust: `tools/cli/`",
  ]) {
    assert.ok(text.includes(`- ${line}`), line);
  }
});

test("--stack replaces detection, and add keeps earlier packs", (t) => {
  const root = fixture(t, "react");
  run(root, ["init", "--yes", "--stack", "rust"]);
  assert.match(read(root, "CLAUDE.md"), /packs=core,rust -->/);
  assert.equal(run(root, ["add", "react", "--yes"]).code, 0);
  assert.match(read(root, "CLAUDE.md"), /packs=core,react,rust -->/);
  const before = snapshot(root);
  assert.match(run(root, ["init", "--yes"]).out, /Already up to date/);
  assert.deepEqual(snapshot(root), before);
});

test("package folders are left alone unless --workspaces is passed", (t) => {
  const root = fixture(t, "monorepo");
  const { out } = run(root, ["init", "--yes"]);
  assert.match(out, /doesn't cover sessions started in: apps\/api, apps\/web, firmware, tools\/cli/);
  assert.match(out, /Pass --workspaces/);
  const files = Object.keys(snapshot(root));
  for (const dir of PACKAGES) assert.ok(!files.includes(settingsOf(dir)));
  assert.match(
    run(root, ["doctor"]).out,
    /\[warn\] +File protection doesn't cover sessions started in: apps\/api/,
  );
});

test("--workspaces adds settings that use the root's hook scripts, once", (t) => {
  const root = fixture(t, "monorepo");
  write(root, settingsOf("apps/web"), '{ "model": "opus" }');
  const { code, all } = run(root, ["init", "--yes", "--workspaces"]);
  assert.equal(code, 0, all);
  const files = Object.keys(snapshot(root));
  for (const dir of PACKAGES) {
    const { permissions, hooks } = JSON.parse(read(root, settingsOf(dir)));
    assert.ok(permissions.deny.includes("Edit(.env)"));
    const up = "../".repeat(dir.split("/").length);
    assert.equal(
      hooks.PreToolUse[0].hooks[0].args[0],
      `\${CLAUDE_PROJECT_DIR}/${up}.claude/hooks/agent-workspace/protect-files.mjs`,
    );
    assert.deepEqual(
      files.filter((file) => file.startsWith(`${dir}/.claude/`)),
      [settingsOf(dir)],
    );
  }
  assert.equal(JSON.parse(read(root, settingsOf("apps/web"))).model, "opus");

  const before = snapshot(root);
  for (const args of [
    ["init", "--yes", "--workspaces"],
    ["init", "--yes"],
  ]) {
    const again = run(root, args);
    assert.match(again.out, /Already up to date/);
    assert.doesNotMatch(again.out, /doesn't cover/);
  }
  assert.deepEqual(snapshot(root), before);

  const doctor = run(root, ["doctor"]).out;
  assert.match(doctor, /\[ok\] +apps\/web\/\.claude\/settings\.json: PreToolUse hook is registered/);
  assert.doesNotMatch(doctor, /doesn't cover/);
});

test("--workspaces stops before any write if one package has broken settings", (t) => {
  const root = fixture(t, "monorepo");
  write(root, settingsOf("firmware"), "{ nope");
  const before = snapshot(root);
  const { code, err } = run(root, ["init", "--yes", "--workspaces"]);
  assert.equal(code, 1);
  assert.match(err, /firmware\/\.claude\/settings\.json is not valid JSON/);
  assert.deepEqual(snapshot(root), before);
});
