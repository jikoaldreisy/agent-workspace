import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, symlinkSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { loadPack } from "../src/packs.js";
import { REPO, read, tempDir, write } from "./helpers.js";

const HOOKS = path.join(REPO, "packs", "core", "hooks");

function hook(script: string, input: unknown, projectDir?: string) {
  let file = path.join(HOOKS, script);
  if (projectDir) {
    // Install it where the adapter does: the format hook finds the project from its own location.
    file = path.join(projectDir, ".claude", "hooks", "agent-workspace", script);
    mkdirSync(path.dirname(file), { recursive: true });
    copyFileSync(path.join(HOOKS, script), file);
  }
  const result = spawnSync(process.execPath, [file], {
    input: typeof input === "string" ? input : JSON.stringify(input),
    encoding: "utf8",
  });
  return { code: result.status, out: result.stdout ? JSON.parse(result.stdout) : undefined };
}
const protect = (file: string) =>
  hook("protect-files.mjs", { tool_name: "Write", tool_input: { file_path: file } }).out?.hookSpecificOutput;

test("protect: blocks env files, keys and lockfiles with a reason", () => {
  for (const file of [
    "/p/.env",
    "/p/apps/web/.env.local",
    "/p/.env.weird-name",
    "/p/.envrc",
    "/p/.ENV",
    "C:\\p\\.env",
    "C:\\p\\certs\\server.PEM",
    "/p/id_ed25519",
    "/p/package-lock.json",
    "/p/crates/a/Cargo.lock",
  ]) {
    const output = protect(file);
    assert.equal(output?.permissionDecision, "deny", file);
    assert.equal(output.hookEventName, "PreToolUse");
    assert.ok(output.permissionDecisionReason.includes(file));
  }
});

test("protect: allows .env.example and ordinary files", () => {
  for (const file of [
    "/p/.env.example",
    "C:\\p\\.env.example",
    "/p/src/env.ts",
    "/p/id_rsa.pub",
    "/p/keys.ts",
    "/p/.env/../a.ts",
  ]) {
    assert.equal(protect(file), undefined, file);
  }
});

test("protect: covers every pattern in the deny list", () => {
  for (const pattern of loadPack("core").protectedFiles) {
    assert.equal(protect(`/p/${pattern.replace("*", "sample")}`)?.permissionDecision, "deny", pattern);
  }
});

test("protect: handles notebooks, and fails without blocking on bad input", () => {
  const notebook = hook("protect-files.mjs", { tool_input: { notebook_path: "/p/.env" } });
  assert.equal(notebook.out.hookSpecificOutput.permissionDecision, "deny");
  assert.equal(hook("protect-files.mjs", "not json").code, 1);
});

test("protect: sees through a symlink", (t) => {
  const root = tempDir(t);
  write(root, ".env", "A=1");
  try {
    symlinkSync(".env", path.join(root, "notes.txt"), "file");
  } catch {
    t.skip("symlinks are not permitted here");
    return;
  }
  assert.equal(protect(path.join(root, "notes.txt"))?.permissionDecision, "deny");
});

/** A stand-in for a formatter package that upper-cases the file it is given. */
function fakeFormatter(root: string, name: string): void {
  write(root, `node_modules/${name}/package.json`, JSON.stringify({ name, bin: "cli.cjs" }));
  write(
    root,
    `node_modules/${name}/cli.cjs`,
    'const fs = require("fs"); const f = process.argv.at(-1); fs.writeFileSync(f, fs.readFileSync(f, "utf8").toUpperCase());',
  );
}
const format = (root: string, file: string) =>
  hook("format-file.mjs", { cwd: root, tool_input: { file_path: path.join(root, file) } }, root);

test("format: does nothing unless the project configured a formatter", (t) => {
  const root = tempDir(t);
  fakeFormatter(root, "prettier");
  write(root, "package.json", "{}");
  write(root, "a.ts", "abc");
  assert.equal(format(root, "a.ts").out, undefined);
  assert.equal(read(root, "a.ts"), "abc");
});

test("format: runs the configured formatter on the edited file only", (t) => {
  for (const [name, config] of [
    ["prettier", ".prettierrc"],
    ["@biomejs/biome", "biome.json"],
  ] as const) {
    const root = tempDir(t);
    fakeFormatter(root, name);
    write(root, config, "{}");
    write(root, "src/my file.ts", "abc");
    write(root, "src/other.ts", "abc");
    const { code, out } = format(root, "src/my file.ts");
    assert.equal(code, 0);
    assert.equal(read(root, "src/my file.ts"), "ABC");
    assert.equal(read(root, "src/other.ts"), "abc");
    assert.match(out.hookSpecificOutput.additionalContext, /Read it again/);
  }
});

test("format: accepts a prettier key in package.json", (t) => {
  const root = tempDir(t);
  fakeFormatter(root, "prettier");
  write(root, "package.json", '{ "prettier": {} }');
  write(root, "a.css", "abc");
  format(root, "a.css");
  assert.equal(read(root, "a.css"), "ABC");
});

test("format: leaves files outside the project alone, and never fails", (t) => {
  const root = tempDir(t);
  const outside = tempDir(t);
  fakeFormatter(outside, "prettier");
  write(outside, ".prettierrc", "{}");
  write(outside, "a.ts", "abc");
  assert.equal(
    hook("format-file.mjs", { cwd: root, tool_input: { file_path: path.join(outside, "a.ts") } }, root).code,
    0,
  );
  assert.equal(read(outside, "a.ts"), "abc");
  assert.equal(hook("format-file.mjs", "not json").code, 0);
  write(root, ".prettierrc", "{}"); // configured, but not installed
  write(root, "a.ts", "abc");
  assert.equal(format(root, "a.ts").code, 0);
});

test("format: a file in a package uses the formatter configured at the root", (t) => {
  const root = tempDir(t);
  fakeFormatter(root, "prettier");
  write(root, ".prettierrc", "{}");
  write(root, "apps/web/package.json", "{}");
  write(root, "apps/web/a.ts", "abc");
  format(root, "apps/web/a.ts");
  assert.equal(read(root, "apps/web/a.ts"), "ABC");
});
