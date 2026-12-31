import { usageError } from "../errors.js";
import { claude } from "./claude.js";
import { codex } from "./codex.js";
import { cursor } from "./cursor.js";
import type { Adapter } from "./types.js";

export const ADAPTERS: readonly Adapter[] = [claude, codex, cursor];

export function getAdapter(id: string): Adapter {
  const adapter = ADAPTERS.find((candidate) => candidate.id === id);
  if (!adapter) {
    throw usageError(`Unknown agent "${id}". Use one of: ${ADAPTERS.map((a) => a.id).join(", ")}.`);
  }
  return adapter;
}
