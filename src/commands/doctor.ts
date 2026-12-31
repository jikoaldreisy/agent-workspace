import { type Dirent, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { SETTINGS_PATH } from "../adapters/claude.js";
import type { Adapter } from "../adapters/types.js";
import { detectStacks } from "../detect.js";
import { parseFrontmatter } from "../frontmatter.js";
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

  // Tools
  const cli = findCommand(adapter.command);
  if (!cli)
    report(
      "error",
      `${adapter.title} not found: no "${adapter.command}" on PATH. Install: ${adapter.installUrl}`,
    );
  else {
    const version = commandVersion(cli);
    if (version) report("ok", `${adapter.title}: ${version}`);
    else report("error", `${adapter.title} is at ${cli}, but "${adapter.command} --version" failed`);
  }

  // The hooks run whichever `node` is on PATH, which may not be the one running this command.
  const node = findCommand("node");
  const nodeVersion = node ? commandVersion(node) : undefined;
  const nodeEffect = "The protection and format hooks can't run; only the deny rules protect files.";
  if (!nodeVersion) report("warn", `No working "node" on PATH. ${nodeEffect} Install Node.js ${MIN_NODE}+.`);
  else if (Number(/^v(\d+)/.exec(nodeVersion)?.[1] ?? 0) < MIN_NODE) {
    report("warn", `Node.js ${nodeVersion} on PATH is older than ${MIN_NODE}. The hooks may not work.`);
  } else report("ok", `Node.js for hooks: ${nodeVersion}`);

  // What is installed
  const detected = detectStacks(root);
  const state = attempt(() => findInstalled(root, adapter));
  if (state && !state.packs) {
    report("error", "agent-workspace is not installed here. Run `agent-workspace init`.");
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

    const output = adapter.render(packs, []);
    let missing = 0;
    for (const file of output.files) {
      const text = attempt(() => readInside(root, file.path));
      if (text === undefined) {
        missing++;
        report("error", `${file.path} is missing. Run \`agent-workspace init\` to restore it.`);
      } else if (!sameText(text, file.content)) {
        report("info", `${file.path} differs from the packaged version (customised or older)`);
      }
    }
    if (missing === 0) report("ok", `All ${output.files.length} installed files are present`);

    const settings = [
      ...(output.settings ? [output.settings] : []),
      ...detected.packageDirs
        .filter((dir) => attempt(() => isPackageProtected(root, adapter, dir)))
        .map((dir) => adapter.packageSettings(packs, dir)),
    ];
    for (const { path: file, additions } of settings) checkSettings(root, file, additions, report);
    const open = detected.packageDirs.filter((dir) => !attempt(() => isPackageProtected(root, adapter, dir)));
    if (open.length > 0) {
      report(
        "warn",
        `File protection doesn't cover sessions started in: ${open.join(", ")}. Run \`agent-workspace init --workspaces\` to add it.`,
      );
    }
  }

  // Any settings file or project-local file that turns hooks off
  for (const file of [SETTINGS_PATH, ".claude/settings.local.json"]) {
    const text = attempt(() => readInside(root, file));
    if (text === undefined) continue;
    try {
      if (parseSettings(text, file).disableAllHooks === true)
        report("warn", `${file} sets disableAllHooks, so no hook runs`);
    } catch (error) {
      if (file !== SETTINGS_PATH || packs.length === 0) report("error", (error as Error).message);
    }
  }

  checkAgents(root, report);
  checkSkills(root, report);
  checkFormatters(root, [".", ...detected.packageDirs], report);

  log();
  log(`${counts.error} errors, ${counts.warn} warnings`);
  return counts.error > 0 ? 1 : 0;
}

type Report = (level: Level, message: string) => void;

function checkSettings(root: string, file: string, additions: SettingsAdditions, report: Report): void {
  let settings: Record<string, unknown>;
  try {
    const text = readInside(root, file);
    if (text === undefined) {
      report("error", `${file} is missing. Run \`agent-workspace init\`.`);
      return;
    }
    settings = parseSettings(text, file);
  } catch (error) {
    report("error", (error as Error).message);
    return;
  }
  const deny = (settings.permissions as { deny?: unknown } | undefined)?.deny;
  const absent = additions.deny.filter((rule) => !(Array.isArray(deny) && deny.includes(rule)));
  if (absent.length > 0) report("warn", `${file} lacks ${absent.length} deny rules: ${absent.join(", ")}`);
  else report("ok", `${file}: ${additions.deny.length} deny rules protect env files, keys and lockfiles`);
  for (const { event, identity } of additions.hooks) {
    const groups = (settings.hooks as Record<string, unknown> | undefined)?.[event];
    if (hasHook(groups, identity)) report("ok", `${file}: ${event} hook is registered`);
    else report("warn", `${file} doesn't register the ${event} hook ${identity}`);
  }
}

/** Every agent in the project, including ones agent-workspace did not write. */
function checkAgents(root: string, report: Report): void {
  const names = new Map<string, string>();
  const visit = (dir: string) => {
    for (const entry of listDir(path.join(root, dir))) {
      const file = `${dir}/${entry.name}`;
      if (entry.isDirectory()) visit(file);
      if (entry.isDirectory() || !entry.name.endsWith(".md")) continue;
      try {
        const { data, body } = parseFrontmatter(readInside(root, file) ?? "");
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
  visit(".claude/agents");
}

function checkSkills(root: string, report: Report): void {
  const names = new Map<string, string>();
  for (const { name: skill } of listDir(path.join(root, ".claude/skills"))) {
    const file = `.claude/skills/${skill}/SKILL.md`;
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
      for (const ref of brokenReferences(body, path.join(root, `.claude/skills/${skill}`))) {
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
