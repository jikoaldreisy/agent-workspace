// Packs the project, installs the package in a temporary project and runs init from it for each
// tool. This catches files missing from the package, which the tests can't see.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const temp = mkdtempSync(path.join(tmpdir(), "agent-workspace-package-"));

/** npm is a .cmd file on Windows, which needs a shell. Arguments here never contain spaces. */
function run(command, args, cwd) {
  const shell = process.platform === "win32" && command !== process.execPath;
  const result = spawnSync(command, args, { cwd, encoding: "utf8", shell });
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(" ")} failed\n${result.error ?? ""}${result.stdout}${result.stderr}`,
    );
  }
  return result.stdout;
}

try {
  const project = path.join(temp, "project");
  mkdirSync(project);
  // The tarball's path goes in package.json, so spaces in it never reach the shell.
  run("npm", ["pack", "--silent"], repo);
  const tarball = readdirSync(repo).find((file) => /^agent-workspace-.*\.tgz$/.test(file));
  if (!tarball) throw new Error("npm pack produced no file");
  writeFileSync(
    path.join(project, "package.json"),
    JSON.stringify({
      private: true,
      dependencies: { "agent-workspace": `file:${path.join(repo, tarball)}` },
    }),
  );
  run("npm", ["install", "--no-audit", "--no-fund"], project);
  rmSync(path.join(repo, tarball));

  for (const [agent, file] of [
    ["claude", ".claude/settings.json"],
    ["codex", ".codex/hooks.json"],
    ["cursor", ".cursor/hooks.json"],
  ]) {
    const args = [
      "agent-workspace",
      "init",
      "--yes",
      "--stack",
      "react,nestjs,embedded-c,rust",
      "--agent",
      agent,
    ];
    run("npx", args, project);
    if (!existsSync(path.join(project, file))) throw new Error(`${agent}: ${file} was not written`);
    if (!run("npx", args, project).includes("Already up to date")) {
      throw new Error(`${agent}: a second init made changes`);
    }
    console.log(`ok: ${agent}`);
  }
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
}
