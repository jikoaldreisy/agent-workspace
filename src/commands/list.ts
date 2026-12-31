import type { Adapter } from "../adapters/types.js";
import { availablePacks, loadPack } from "../packs.js";
import { findInstalled } from "../plan.js";
import { log } from "../ui.js";

const ACCESS_LABELS = { "read-only": "read-only", run: "runs commands", edit: "edits files" };

function summary(description: string): string {
  return description.split(/(?<=\.)\s/)[0] ?? description;
}

export function list(root: string, adapter: Adapter): number {
  const installed = findInstalled(root, adapter).packs ?? [];
  for (const name of availablePacks()) {
    const pack = loadPack(name);
    log(`${name}${installed.includes(name) ? " [installed]" : ""}: ${pack.description}`);
    for (const agent of pack.agents) {
      log(`  agent  ${agent.name} (${ACCESS_LABELS[agent.access]}): ${summary(agent.description)}`);
    }
    for (const skill of pack.skills) {
      log(`  skill  ${skill.name}${skill.userOnly ? " (you start it)" : ""}: ${summary(skill.description)}`);
    }
    log();
  }
  return 0;
}
