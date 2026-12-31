// Installed by agent-workspace. Runs after Claude edits a file and formats that one file,
// only when the project already has a formatter configured. It never blocks: if the
// formatter is missing or fails, the file is left as Claude wrote it.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PRETTIER_NAMES = [
  ".prettierrc",
  ...["json", "json5", "yaml", "yml", "toml", "js", "cjs", "mjs", "ts", "cts", "mts"].map(
    (e) => `.prettierrc.${e}`,
  ),
  ...["js", "cjs", "mjs", "ts", "cts", "mts"].map((e) => `prettier.config.${e}`),
];
const C_FILE = /\.(c|cc|cpp|cxx|h|hh|hpp|hxx)$/i;

function read(file) {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
}

function hasAny(dir, names) {
  return names.some((name) => existsSync(path.join(dir, name)));
}

function hasPrettierKey(dir) {
  try {
    return JSON.parse(read(path.join(dir, "package.json")) ?? "{}").prettier !== undefined;
  } catch {
    return false;
  }
}

/** The closest formatter configuration, searching from the file up to the project root. */
function findFormatter(file, dirs) {
  for (const dir of dirs) {
    if (file.endsWith(".rs")) {
      if (hasAny(dir, ["rustfmt.toml", ".rustfmt.toml"])) return { run: rustfmt, dir };
    } else if (C_FILE.test(file)) {
      if (hasAny(dir, [".clang-format", "_clang-format"])) return { run: clangFormat, dir };
    } else if (hasAny(dir, ["biome.json", "biome.jsonc"])) return { run: biome, dir };
    else if (hasAny(dir, PRETTIER_NAMES) || hasPrettierKey(dir)) return { run: prettier, dir };
  }
  return undefined;
}

function run(command, args, options) {
  return spawnSync(command, args, { encoding: "utf8", timeout: 20_000, windowsHide: true, ...options });
}

/** Run a package's own script with node: the .cmd shims in node_modules/.bin need a shell. */
function runPackage(name, args, { dir, dirs }) {
  for (const parent of dirs) {
    const packageDir = path.join(parent, "node_modules", name);
    const manifest = read(path.join(packageDir, "package.json"));
    if (!manifest) continue;
    const { bin } = JSON.parse(manifest);
    const script = typeof bin === "string" ? bin : Object.values(bin ?? {})[0];
    if (script) run(process.execPath, [path.join(packageDir, script), ...args], { cwd: dir });
    return;
  }
}

function prettier(file, context) {
  runPackage("prettier", ["--write", "--ignore-unknown", "--log-level", "silent", file], context);
}

function biome(file, context) {
  runPackage("@biomejs/biome", ["format", "--write", "--no-errors-on-unmatched", file], context);
}

function clangFormat(file, { dir }) {
  run("clang-format", ["-i", "--style=file", file], { cwd: dir });
}

function rustEdition(dirs) {
  let inherited = false;
  for (const dir of dirs) {
    const manifest = read(path.join(dir, "Cargo.toml"));
    if (!manifest) continue;
    const edition = /^\s*edition\s*=\s*["'](\d{4})["']/m.exec(manifest)?.[1];
    if (edition) return edition;
    inherited ||= /^\s*edition(\.workspace\s*=\s*true|\s*=\s*\{\s*workspace\s*=\s*true)/m.test(manifest);
    if (!inherited) return "2015"; // Cargo's default when the field is absent
  }
  return "2021";
}

/** Through stdin, because `rustfmt <file>` also rewrites the modules that file declares. */
function rustfmt(file, { dir, dirs }) {
  const source = readFileSync(file, "utf8");
  const args = ["--edition", rustEdition(dirs), "--config-path", dir];
  const result = run("rustfmt", args, { cwd: dir, input: source });
  const formatted = result.status === 0 ? result.stdout : "";
  if (formatted && formatted !== source && read(file) === source) writeFileSync(file, formatted);
}

function main(input) {
  const { tool_input: toolInput } = JSON.parse(input);
  // This script lives in <root>/.claude/hooks/agent-workspace/. CLAUDE_PROJECT_DIR may be a
  // package folder below the root, where a shared formatter configuration wouldn't be found.
  const root = realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", ".."));
  const file = realpathSync(toolInput.file_path);
  const relative = path.relative(root, file);
  const segments = relative.split(path.sep);
  if (segments[0] === ".." || path.isAbsolute(relative) || segments.includes("node_modules")) return;

  const dirs = [];
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    dirs.push(dir);
    if (dir === root || dir === path.dirname(dir)) break;
  }
  const formatter = findFormatter(file, dirs);
  if (!formatter) return;

  const before = read(file);
  formatter.run(file, { dir: formatter.dir, dirs });
  if (read(file) !== before) {
    const note = `The project's formatter changed ${relative} after your edit. Read it again before editing it further.`;
    console.log(
      JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: note } }),
    );
  }
}

let input = "";
for await (const chunk of process.stdin) input += chunk;
try {
  main(input);
} catch {
  // Formatting is a convenience; never get in the way of the edit.
}
