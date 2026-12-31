import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { TestContext } from "node:test";
import { fileURLToPath } from "node:url";

// Compiled to build-test/test/, so the repository root is two levels up.
export const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const CLI = path.join(REPO, "build-test", "src", "cli.js");

export function tempDir(t: TestContext): string {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "agent-workspace-")));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
  return dir;
}

export function fixture(t: TestContext, name: string): string {
  const dir = tempDir(t);
  cpSync(path.join(REPO, "test", "fixtures", name), dir, { recursive: true });
  return dir;
}

export function write(root: string, file: string, content: string): void {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}

export function read(root: string, file: string): string {
  return readFileSync(path.join(root, file), "utf8");
}

export function run(cwd: string, args: string[], env: NodeJS.ProcessEnv = process.env) {
  const result = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8", input: "", env });
  return { code: result.status, out: result.stdout, err: result.stderr, all: result.stdout + result.stderr };
}

/** Every file under a directory with its content, to prove that nothing changed. */
export function snapshot(root: string): Record<string, string> {
  const files: Record<string, string> = {};
  const visit = (dir: string) => {
    for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const file = path.posix.join(dir, entry.name);
      if (entry.isDirectory()) visit(file);
      else if (entry.isFile()) files[file] = read(root, file);
    }
  };
  if (existsSync(root)) visit(".");
  return files;
}
