import { matchEol, toLf } from "../text.js";

const HEADER = "# Added by agent-workspace: files the agent must not touch";

/**
 * Add missing patterns to an ignore file. They go first because later lines win, so the
 * user's own patterns, including `!` exceptions, keep their effect.
 */
export function mergeIgnore(
  existing: string | undefined,
  patterns: string[],
): { text: string; added: number } {
  const text = existing ?? "";
  const lines = new Set(
    toLf(text.replace(/^\uFEFF/, ""))
      .split("\n")
      .map((line) => line.trimEnd()),
  );
  const missing = patterns.filter((pattern) => !lines.has(pattern));
  if (missing.length === 0) return { text, added: 0 };
  const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
  const rest = text.slice(bom.length);
  const block = `${[HEADER, ...missing].join("\n")}\n${rest.trim() ? "\n" : ""}`;
  return { text: bom + matchEol(block, rest) + rest, added: missing.length };
}
