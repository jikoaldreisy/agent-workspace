import { type Dirent, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import type { Adapter, Merge } from "../adapters/types.js";
import { detectStacks } from "../detect.js";
import { parseFrontmatter } from "../frontmatter.js";
import { mergeIgnore } from "../merge/ignore.js";
import { hasHook, parseSettings, type SettingsAdditions } from "../merge/settings.js";
import { availablePacks, loadPack } from "../packs.js";
import { findInstalled, isPackageProtected } from "../plan.js";
import { readInside } from "../safe-path.js";
import { commandVersion, findCommand } from "../system.js";
import { sameText } from "../text.js";
import { log } from "../ui.js";
import { brokenReferences } from "../validate.js";

type Level = "ok" | "info" | "warn" | "error";

const MIN_NODE = 20;

function listDir(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1));
  } catch {
    return [];
  }
}

export function doctor(root: string, adapter: Adapter): number {
  const counts: Record<Level, number> = { ok: 0, info: 0, warn: 0, error: 0 };
  const report = (level: Level, message: string) => {
    counts[level]++;
    log(`${`[${level}]`.padEnd(8)}${message}`);
  };
  const attempt = <T>(action: () => T): T | undefined => {
    try {
      return action();
    } catch (error) {
      report("error", (error as Error).message);
      return undefined;
    }
  };

  const initCommand = `agent-workspace init${adapter.id === "claude" ? "" : ` --agent ${adapter.id}`}`;

  // Tools
  const command = adapter.commands.find((name) => findCommand(name));
  const cli = command && findCommand(command);
  if (!cli) {
    const names = adapter.commands.map((name) => `"${name}"`).join(" or ");
    report(
      adapter.needsCommand ? "error" : "warn",
      `${adapter.title} not found: no ${names} on PATH. Install: ${adapter.installUrl}`,
    );
  } else {
    const version = commandVersion(cli);
    if (version) report("ok", `${adapter.title}: ${version}`);
    else report("error", `${adapter.title} is at ${cli}, but "${command} --version" failed`);
  }

  // The hooks run whichever `node` is on PATH, which may not be the one running this command.
  const node = findCommand("node");
  const nodeVersion = node ? commandVersion(node) : undefined;
  const nodeEffect = adapter.nodeMissing;
  if (!nodeVersion) report("warn", `No working "node" on PATH. ${nodeEffect} Install Node.js ${MIN_NODE}+.`);
  else if (Number(/^v(\d+)/.exec(nodeVersion)?.[1] ?? 0) < MIN_NODE) {
    report("warn", `Node.js ${nodeVersion} on PATH is older than ${MIN_NODE}. The hooks may not work.`);
  } else report("ok", `Node.js for hooks: ${nodeVersion}`);

  // What is installed
  const detected = detectStacks(root);
  const state = attempt(() => findInstalled(root, adapter));
  if (state && !state.packs) {
    report("error", `agent-workspace is not installed here for ${adapter.title}. Run \`${initCommand}\`.`);
  }
  const known = availablePacks();
  for (const name of state?.packs ?? []) {
    if (!known.includes(name))
      report("warn", `Pack "${name}" is recorded in ${state?.file}, but this version doesn't have it`);
  }
  const packs = (state?.packs ?? []).filter((name) => known.includes(name)).map((name) => loadPack(name));

  if (packs.length > 0) {
    report("ok", `Installed packs: ${packs.map((pack) => pack.name).join(", ")}`);
    const dirs = [".", ...detected.packageDirs];
    for (const { command, why, whenFile } of packs.flatMap((pack) => pack.tools)) {
      if (whenFile && !dirs.some((dir) => existsSync(path.join(root, dir, whenFile)))) continue;
      if (findCommand(command)) report("ok", `${command} found`);
      else report("warn", `${command} not found: ${why}`);
    }

    const output = adapter.render(packs);
    let missing = 0;
    for (const file of output.files) {
      const text = attempt(() => readInside(root, file.path));
      if (text === undefined) {
        missing++;
        report("error", `${file.path} is missing. Run \`${initCommand}\` to restore it.`);
      } else if (!sameText(text, file.content)) {
        report("info", `${file.path} differs from the packaged version (customised or older)`);
      }
    }
    if (missing === 0) report("ok", `All ${output.files.length} installed files are present`);

    const merges = [
      ...output.merges,
      ...detected.packageDirs
        .filter((dir) => attempt(() => isPackageProtected(root, adapter, dir)))
        .flatMap((dir) => adapter.workspaces?.merges(packs, dir) ?? []),
    ];
    for (const merge of merges) attempt(() => checkMerge(root, merge, initCommand, report));
    for (const { path: file, message } of adapter.warnIfPresent) {
      if (attempt(() => readInside(root, file)) !== undefined) report("info", message);
    }
    const open = detected.packageDirs.filter((dir) => !attempt(() => isPackageProtected(root, adapter, dir)));
    if (open.length > 0) {
      report(
        "warn",
        `File protection doesn't cover sessions started in: ${open.join(", ")}. Run \`${initCommand} --workspaces\` to add it.`,
      );
    }
  }

  // Any settings file or project-local file that turns hooks off
  const checked = packs.length > 0 ? adapter.render(packs).merges.map((merge) => merge.path) : [];
  for (const file of adapter.hookSwitchFiles) {
    const text = attempt(() => readInside(root, file));
    if (text === undefined) continue;
    try {
      if (parseSettings(text, file).disableAllHooks === true)
        report("warn", `${file} sets disableAllHooks, so no hook runs`);
    } catch (error) {
      if (!checked.includes(file)) report("error", (error as Error).message);
    }
  }

  checkAgents(root, adapter.agentsDir, report);
  checkSkills(root, adapter.skillsDir, report);
  checkFormatters(root, [".", ...detected.packageDirs], report);

  log();
  log(`${counts.error} errors, ${counts.warn} warnings`);
  return counts.error > 0 ? 1 : 0;
}

type Report = (level: Level, message: string) => void;

function checkMerge(root: string, merge: Merge, initCommand: string, report: Report): void {
  const { path: file } = merge;
  const text = readInside(root, file);
  if (text === undefined) report("error", `${file} is missing. Run \`${initCommand}\`.`);
  else if (merge.kind === "settings") checkSettings(parseSettings(text, file), file, merge.additions, report);
  else {
    const { added } = mergeIgnore(text, merge.patterns);
    if (added > 0) report("warn", `${file} lacks ${added} of the protected file patterns`);
    else report("ok", `${file}: ${merge.patterns.length} patterns cover env files, keys and lockfiles`);
  }
}

function checkSettings(
  settings: Record<string, unknown>,
  file: string,
  additions: SettingsAdditions,
  report: Report,
): void {
  const deny = (settings.permissions as { deny?: unknown } | undefined)?.deny;
  const absent = additions.deny.filter((rule) => !(Array.isArray(deny) && deny.includes(rule)));
  if (absent.length > 0) report("warn", `${file} lacks ${absent.length} deny rules: ${absent.join(", ")}`);
  else if (additions.deny.length > 0)
    report("ok", `${file}: ${additions.deny.length} deny rules protect env files, keys and lockfiles`);
  for (const { event, identity } of additions.hooks) {
    const groups = (settings.hooks as Record<string, unknown> | undefined)?.[event];
    if (hasHook(groups, identity)) report("ok", `${file}: ${event} hook is registered`);
    else report("warn", `${file} doesn't register the ${event} hook ${identity}`);
  }
}

/** Every agent in the project, including ones agent-workspace did not write. */
function checkAgents(root: string, agentsDir: string, report: Report): void {
  const names = new Map<string, string>();
  const visit = (dir: string) => {
    for (const entry of listDir(path.join(root, dir))) {
      const file = `${dir}/${entry.name}`;
      if (entry.isDirectory()) visit(file);
      if (entry.isDirectory() || !/\.(md|toml)$/.test(entry.name)) continue;
      try {
        const text = readInside(root, file) ?? "";
        const { data, body } = file.endsWith(".toml") ? readTomlAgent(text) : parseFrontmatter(text);
        const name = data.name;
        if (typeof name !== "string") {
          report("info", `${file} has no name, so it is treated as documentation`);
          continue;
        }
        if (typeof data.description !== "string")
          report("error", `${file} has no description, so it won't load`);
        const other = names.get(name);
        if (other)
          report("error", `${file} and ${other} both define the agent "${name}"; only one will load`);
        names.set(name, file);
        for (const ref of brokenReferences(body, path.join(root, dir)))
          report("warn", `${file} refers to missing file ${ref}`);
      } catch (error) {
        report("warn", `${file} won't load as an agent: ${(error as Error).message}`);
      }
    }
  };
  visit(agentsDir);
}

/** The top-level string keys of a Codex agent file. Not a full TOML parser: enough to spot gaps. */
function readTomlAgent(text: string): { data: Record<string, unknown>; body: string } {
  const data: Record<string, unknown> = {};
  for (const [, key, value] of text.matchAll(
    /^(name|description)[ \t]*=[ \t]*["'](.+?)["'][ \t]*(?:#.*)?$/gm,
  )) {
    if (key) data[key] = value;
  }
  if (!/^developer_instructions[ \t]*=/m.test(text)) throw new Error("developer_instructions is missing");
  return { data, body: "" };
}

function checkSkills(root: string, skillsDir: string, report: Report): void {
  const names = new Map<string, string>();
  for (const { name: skill } of listDir(path.join(root, skillsDir))) {
    const file = `${skillsDir}/${skill}/SKILL.md`;
    try {
      const text = readInside(root, file);
      if (text === undefined) continue;
      const { data, body } = parseFrontmatter(text);
      if (typeof data.description !== "string")
        report("warn", `${file} has no description, so it may never trigger`);
      const name = typeof data.name === "string" ? data.name : skill;
      const other = names.get(name);
      if (other) report("error", `${file} and ${other} both define the skill "${name}"`);
      names.set(name, file);
      for (const ref of brokenReferences(body, path.join(root, skillsDir, skill))) {
        report("warn", `${file} refers to missing file ${ref}`);
      }
    } catch (error) {
      report("error", `${file}: ${(error as Error).message}`);
    }
  }
}

/** Formatters the format hook would use but can't find. */
function checkFormatters(root: string, dirs: string[], report: Report): void {
  const missing = new Set<string>();
  for (const dir of dirs) {
    const has = (...names: string[]) => names.some((name) => existsSync(path.join(root, dir, name)));
    if (has("rustfmt.toml", ".rustfmt.toml") && !findCommand("rustfmt")) missing.add("rustfmt");
    if (has(".clang-format", "_clang-format") && !findCommand("clang-format")) missing.add("clang-format");
  }
  for (const command of missing)
    report("warn", `${command} is configured but not on PATH, so edits won't be formatted`);
}
