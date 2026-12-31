// Compile the tests and run every *.test.js file. Listing the files here avoids shell
// globs, which behave differently on Windows and across Node versions.
import { spawnSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "build-test");
const run = (args) => {
  const { status } = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
  if (status !== 0) process.exit(status ?? 1);
};

rmSync(outDir, { recursive: true, force: true });
run([path.join(root, "node_modules", "typescript", "bin", "tsc"), "-p", "tsconfig.test.json"]);
const tests = readdirSync(path.join(outDir, "test")).filter((file) => file.endsWith(".test.js"));
run(["--test", ...process.argv.slice(2), ...tests.map((file) => path.join("build-test", "test", file))]);
