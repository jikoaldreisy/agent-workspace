import { UserError, usageError } from "../errors.js";
import { claude } from "./claude.js";
import type { Adapter } from "./types.js";

export const AGENT_IDS = ["claude", "codex", "cursor"] as const;

const ADAPTERS: Partial<Record<(typeof AGENT_IDS)[number], Adapter>> = { claude };

export function getAdapter(id: string): Adapter {
  if (!(AGENT_IDS as readonly string[]).includes(id)) {
    throw usageError(`Unknown agent "${id}". Use one of: ${AGENT_IDS.join(", ")}.`);
  }
  const adapter = ADAPTERS[id as (typeof AGENT_IDS)[number]];
  if (!adapter) {
    throw new UserError(`--agent ${id} is not supported yet. Only Claude Code (--agent claude) works today.`);
  }
  return adapter;
}
