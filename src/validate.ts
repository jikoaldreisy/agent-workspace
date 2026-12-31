import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parseFrontmatter } from "./frontmatter.js";
import { ACCESS_LEVELS, availablePacks, CORE } from "./packs.js";

export const MAX_SKILL_LINES = 150;
const MAX_DESCRIPTION = 1024;
const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FINAL_HEADING = "Run the project's checks";

const AGENT_FIELDS = new Set(["name", "description", "access"]);
const SKILL_FIELDS = new Set(["name", "description", "user-only", "argument-hint", "kind"]);

/** Files a Markdown document refers to that don't exist next to it. */
export function brokenReferences(markdown: string, dir: string): string[] {
  const refs = new Set<string>();
  const prose = markdown.replace(/^(`{3,}|~{3,})[\s\S]*?^\1[ \t]*$/gm, "");
  for (const [, target] of prose.matchAll(/\]\(([^)\s]+)\)/g)) {
    if (target && !/^([a-z][a-z0-9+.-]*:|#|\/)/i.test(target)) refs.add(target.replace(/#.*$/, ""));
  }
  for (const [, target] of prose.matchAll(/`((?:references|scripts|assets)\/[^`\s]+)`/g)) {
    if (target) refs.add(target);
  }
  return [...refs].filter((ref) => !existsSync(path.join(dir, ref)));
}

function checkCommon(data: Record<string, unknown>, expectedName: string, allowed: Set<string>): string[] {
  const problems: string[] = [];
  const { name, description } = data;
  if (typeof name !== "string" || !NAME.test(name)) problems.push("name must be lowercase-with-hyphens");
  else if (name !== expectedName)
    problems.push(`name "${name}" must match its file or folder name "${expectedName}"`);
  if (typeof description !== "string" || description.trim() === "") problems.push("description is missing");
  else {
    if (description.length > MAX_DESCRIPTION)
      problems.push(`description is over ${MAX_DESCRIPTION} characters`);
    if (!/\buse\b/i.test(description)) problems.push('description must say when to use it ("Use when ...")');
  }
  for (const field of Object.keys(data)) {
    if (!allowed.has(field)) problems.push(`unknown field "${field}"`);
  }
  return problems;
}

function checkBody(body: string): string[] {
  const problems: string[] = [];
  if (body.trim() === "") problems.push("body is empty");
  if (/\byou are an? (?:\w+[ -]){0,3}(?:engineer|expert|developer|specialist)\b/i.test(body)) {
    problems.push("body contains role-play filler; write steps or checks instead");
  }
  return problems;
}

/** Validate the pack sources. Returns one message per problem. */
export function validatePacks(root: string): string[] {
  const problems: string[] = [];
  const owners = new Map<string, string>();
  const claim = (kind: string, name: string, where: string) => {
    const key = `${kind}:${name}`;
    const owner = owners.get(key);
    if (owner) problems.push(`${where}: duplicate ${kind} name "${name}", also used by ${owner}`);
    else owners.set(key, where);
  };

  for (const pack of availablePacks(root)) {
    const dir = path.join(root, pack);
    const report = (file: string, messages: string[]) => {
      for (const message of messages) problems.push(`${pack}/${file}: ${message}`);
    };

    let meta: Record<string, unknown> = {};
    try {
      meta = JSON.parse(readFileSync(path.join(dir, "pack.json"), "utf8")) as Record<string, unknown>;
    } catch (error) {
      report("pack.json", [`invalid JSON: ${(error as Error).message}`]);
    }
    for (const field of ["title", "description"]) {
      if (typeof meta[field] !== "string") report("pack.json", [`${field} is missing`]);
    }
    for (const hook of (meta.hooks as Array<{ event?: string; script?: string }> | undefined) ?? []) {
      if (hook.event !== "before-edit" && hook.event !== "after-edit") {
        report("pack.json", [`unknown hook event "${hook.event}"`]);
      }
      if (!hook.script || !existsSync(path.join(dir, "hooks", hook.script))) {
        report("pack.json", [`hook script "${hook.script}" does not exist`]);
      }
    }
    if (pack !== CORE && !existsSync(path.join(dir, "agents")) && !existsSync(path.join(dir, "skills"))) {
      report("pack.json", ["pack has no agents or skills"]);
    }

    const agentsDir = path.join(dir, "agents");
    for (const file of existsSync(agentsDir) ? readdirSync(agentsDir).sort() : []) {
      const where = `agents/${file}`;
      if (!file.endsWith(".md")) {
        report(where, ["agents must be .md files"]);
        continue;
      }
      try {
        const { data, body } = parseFrontmatter(readFileSync(path.join(agentsDir, file), "utf8"));
        report(where, [...checkCommon(data, file.slice(0, -3), AGENT_FIELDS), ...checkBody(body)]);
        if (!(ACCESS_LEVELS as readonly unknown[]).includes(data.access)) {
          report(where, [`access must be one of ${ACCESS_LEVELS.join(", ")}`]);
        }
        if (file.endsWith("-reviewer.md") && data.access !== "read-only") {
          report(where, ["reviewers must have access: read-only"]);
        }
        report(
          where,
          brokenReferences(body, agentsDir).map((ref) => `broken reference: ${ref}`),
        );
        claim("agent", String(data.name), `${pack}/${where}`);
      } catch (error) {
        report(where, [(error as Error).message]);
      }
    }

    const skillsDir = path.join(dir, "skills");
    for (const skill of existsSync(skillsDir) ? readdirSync(skillsDir).sort() : []) {
      const where = `skills/${skill}/SKILL.md`;
      const skillDir = path.join(skillsDir, skill);
      const file = path.join(skillDir, "SKILL.md");
      if (!statSync(skillDir).isDirectory() || !existsSync(file)) {
        report(`skills/${skill}`, ["a skill must be a folder containing SKILL.md"]);
        continue;
      }
      try {
        const text = readFileSync(file, "utf8");
        const { data, body } = parseFrontmatter(text);
        report(where, [...checkCommon(data, skill, SKILL_FIELDS), ...checkBody(body)]);
        if (text.trimEnd().split("\n").length >= MAX_SKILL_LINES) {
          report(where, [`must be under ${MAX_SKILL_LINES} lines; move detail to a reference file`]);
        }
        if (data["user-only"] !== undefined && typeof data["user-only"] !== "boolean") {
          report(where, ["user-only must be true or false"]);
        }
        if (data.kind !== undefined && data.kind !== "implementation") {
          report(where, ['kind can only be "implementation"']);
        }
        if (data.kind === "implementation") {
          const last = [...body.matchAll(/^## (.+)$/gm)].at(-1)?.[1] ?? "";
          if (!last.includes(FINAL_HEADING)) {
            report(where, [`implementation skills must end with a "${FINAL_HEADING}" section`]);
          }
        }
        report(
          where,
          brokenReferences(body, skillDir).map((ref) => `broken reference: ${ref}`),
        );
        claim("skill", String(data.name), `${pack}/${where}`);
      } catch (error) {
        report(where, [(error as Error).message]);
      }
    }
  }
  return problems;
}
