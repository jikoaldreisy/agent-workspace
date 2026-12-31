import type { Pack, PackAgent, PackSkill } from "../packs.js";
import type { OutputFile } from "./types.js";

export const HOOK_TIMEOUTS = { "before-edit": 10, "after-edit": 30 } as const;

/** Tools that can't enforce an access level get it as the first instruction. */
export const ACCESS_RULES: Record<PackAgent["access"], string> = {
  "read-only":
    "You have read-only access. Use shell commands only to read and search, such as `rg`, `cat` or `git diff`, even where the text below says you can't run commands. Don't edit, create or delete files, and don't run anything else.",
  run: "You may run commands, but don't edit, create or delete source files yourself.",
  edit: "",
};

export function withAccessRule(agent: PackAgent): string {
  const rule = ACCESS_RULES[agent.access];
  return rule ? `${rule}\n\n${agent.body.trimStart()}` : agent.body;
}

export function hookFiles(packs: Pack[], dir: string): OutputFile[] {
  return packs.flatMap((pack) =>
    pack.hooks.map((hook) => ({ path: `${dir}/${hook.script}`, content: hook.content })),
  );
}

export function skillFiles(skill: PackSkill, dir: string): OutputFile[] {
  return skill.files.map((file) => ({ path: `${dir}/${file.path}`, content: file.content }));
}

export function agentNames(packs: Pack[], ...levels: PackAgent["access"][]): string {
  return packs
    .flatMap((pack) => pack.agents.filter((agent) => levels.includes(agent.access)))
    .map((agent) => agent.name)
    .join(", ");
}
