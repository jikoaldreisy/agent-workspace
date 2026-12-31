import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { UserError } from "./errors.js";
import { parseFrontmatter } from "./frontmatter.js";

export const CORE = "core";

export const ACCESS_LEVELS = ["read-only", "run", "edit"] as const;
/** read-only: read and search. run: also run commands. edit: also change files. */
export type Access = (typeof ACCESS_LEVELS)[number];

export interface PackAgent {
  name: string;
  description: string;
  access: Access;
  body: string;
}

export interface PackSkill {
  name: string;
  description: string;
  /** Only the user may start it; the model must not. */
  userOnly: boolean;
  argumentHint?: string;
  body: string;
  /** Supporting files, relative to the skill directory. */
  files: Array<{ path: string; content: string }>;
}

export interface PackHook {
  event: "before-edit" | "after-edit";
  script: string;
  content: string;
}

export interface PackTool {
  command: string;
  why: string;
  /** Only needed when a detected project folder contains this file. */
  whenFile?: string;
}

export interface Pack {
  name: string;
  title: string;
  description: string;
  instructions: string;
  tools: PackTool[];
  agents: PackAgent[];
  skills: PackSkill[];
  hooks: PackHook[];
  /** File-name patterns (gitignore syntax) that agents must not edit. */
  protectedFiles: string[];
}

/** The package's packs/ directory, found from wherever the compiled code runs. */
export function packsRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (;;) {
    const candidate = path.join(dir, "packs");
    if (existsSync(path.join(candidate, CORE, "pack.json"))) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error("packs/ directory not found; the installation is broken");
    dir = parent;
  }
}

function listFiles(dir: string, prefix = ""): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap((entry) =>
      entry.isDirectory()
        ? listFiles(path.join(dir, entry.name), `${prefix}${entry.name}/`)
        : [`${prefix}${entry.name}`],
    );
}

function read(file: string): string {
  return readFileSync(file, "utf8").replace(/\r\n/g, "\n");
}

export function loadPack(name: string, root = packsRoot()): Pack {
  const dir = path.join(root, name);
  const meta = JSON.parse(read(path.join(dir, "pack.json"))) as {
    title: string;
    description: string;
    tools?: PackTool[];
    hooks?: Array<{ event: PackHook["event"]; script: string }>;
    protectedFiles?: string[];
  };

  const agents = listFiles(path.join(dir, "agents")).map((file): PackAgent => {
    const { data, body } = parseFrontmatter(read(path.join(dir, "agents", file)));
    return {
      name: String(data.name),
      description: String(data.description),
      access: data.access as Access,
      body,
    };
  });

  const skillsDir = path.join(dir, "skills");
  const skillNames = existsSync(skillsDir) ? readdirSync(skillsDir).sort() : [];
  const skills = skillNames.map((skill): PackSkill => {
    const skillDir = path.join(skillsDir, skill);
    const { data, body } = parseFrontmatter(read(path.join(skillDir, "SKILL.md")));
    return {
      name: String(data.name),
      description: String(data.description),
      userOnly: data["user-only"] === true,
      ...(data["argument-hint"] ? { argumentHint: String(data["argument-hint"]) } : {}),
      body,
      files: listFiles(skillDir)
        .filter((file) => file !== "SKILL.md")
        .map((file) => ({ path: file, content: read(path.join(skillDir, file)) })),
    };
  });

  const instructions = path.join(dir, "instructions.md");
  return {
    name,
    title: meta.title,
    description: meta.description,
    instructions: existsSync(instructions) ? read(instructions).trim() : "",
    tools: meta.tools ?? [],
    agents,
    skills,
    hooks: (meta.hooks ?? []).map((hook) => ({
      ...hook,
      content: read(path.join(dir, "hooks", hook.script)),
    })),
    protectedFiles: meta.protectedFiles ?? [],
  };
}

/** Pack names, core first. */
export function availablePacks(root = packsRoot()): string[] {
  const names = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(root, entry.name, "pack.json")))
    .map((entry) => entry.name)
    .sort();
  return [CORE, ...names.filter((name) => name !== CORE)];
}

export function requirePacks(names: Iterable<string>): string[] {
  const available = availablePacks();
  const unique = [...new Set(names)];
  const unknown = unique.filter((name) => !available.includes(name));
  if (unknown.length > 0) {
    throw new UserError(`Unknown pack: ${unknown.join(", ")}. Available packs: ${available.join(", ")}.`, 2);
  }
  return available.filter((name) => name === CORE || unique.includes(name));
}
