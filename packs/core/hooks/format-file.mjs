// Installed by agent-workspace. Runs after the agent edits files and formats only those files,
// and only when the project already has a formatter configured. It never blocks: if the
// formatter is missing or fails, the file is left as the agent wrote it.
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

/**
 * The files an edit touches. Claude Code sends tool_input.file_path or notebook_path, Codex sends
 * patch text in tool_input.command, and Cursor's afterFileEdit sends file_path at the top level.
 */
function editedFiles({ cwd, file_path: topLevel, tool_name: tool, tool_input: raw }) {
  const input = (typeof raw === "string" ? JSON.parse(raw) : raw) ?? {};
  const files = [topLevel, input.file_path, input.notebook_path, input.path];
  if (tool === "apply_patch") {
    const headers = /^\s*\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+?)\s*$/gm;
    for (const [, file] of String(input.command).matchAll(headers)) files.push(file);
  }
  const base = typeof cwd === "string" ? cwd : process.cwd();
  return files.filter((file) => typeof file === "string" && file).map((file) => ({ file, base }));
}

/** Format one file. Returns its project-relative path if that changed it. */
function format(root, { file: name, base }) {
  const file = realpathSync(path.resolve(base, name));
  const relative = path.relative(root, file);
  const segments = relative.split(path.sep);
  if (segments[0] === ".." || path.isAbsolute(relative) || segments.includes("node_modules"))
    return undefined;

  const dirs = [];
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    dirs.push(dir);
    if (dir === root || dir === path.dirname(dir)) break;
  }
  const formatter = findFormatter(file, dirs);
  if (!formatter) return undefined;

  const before = read(file);
  formatter.run(file, { dir: formatter.dir, dirs });
  return read(file) === before ? undefined : relative;
}

function main(text) {
  const input = JSON.parse(text);
  // This script lives in <root>/.<tool>/hooks/agent-workspace/. The session may have started in a
  // package folder below the root, where a shared formatter configuration wouldn't be found.
  const root = realpathSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", ".."));
  const changed = [];
  for (const entry of editedFiles(input)) {
    try {
      const file = format(root, entry);
      if (file) changed.push(file);
    } catch {
      // Deleted by the patch, or the formatter failed. Carry on with the others.
    }
  }
  // Cursor's afterFileEdit has no output format, so only the other tools get the note.
  if (changed.length > 0 && input.hook_event_name !== "afterFileEdit") {
    const note = `The project's formatter changed ${changed.join(", ")} after your edit. Read it again before editing it further.`;
    console.log(
      JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: note } }),
    );
  }
}

let text = "";
for await (const chunk of process.stdin) text += chunk;
try {
  main(text);
} catch {
  // Formatting is a convenience; never get in the way of the edit.
}
