import { UserError } from "../errors.js";
import { matchEol, toLf } from "../text.js";

const START = /^<!-- agent-workspace:start((?: [a-z]+=[a-z0-9,-]*)*) -->[ \t]*$/;
const END = /^<!-- agent-workspace:end -->[ \t]*$/;

/** Installed packs by marker key. AGENTS.md is shared, so each tool records its own list. */
export type InstalledPacks = Record<string, string[]>;

interface Block {
  start: number;
  end: number;
  packs: InstalledPacks;
}

function findBlock(lines: string[], file: string): Block | undefined {
  const starts = lines.flatMap((line, index) => (START.test(line) ? [index] : []));
  const ends = lines.flatMap((line, index) => (END.test(line) ? [index] : []));
  if (starts.length === 0 && ends.length === 0) return undefined;
  const [start] = starts;
  const [end] = ends;
  if (starts.length !== 1 || ends.length !== 1 || start === undefined || end === undefined || end < start) {
    throw new UserError(
      `${file} has damaged agent-workspace markers. Keep exactly one "<!-- agent-workspace:start ... -->" line followed by one "<!-- agent-workspace:end -->" line, or delete both. Nothing was written.`,
    );
  }
  const packs: InstalledPacks = {};
  for (const field of (START.exec(lines[start] ?? "")?.[1] ?? "").split(" ").filter(Boolean)) {
    const [key = "", value = ""] = field.split("=");
    packs[key] = value.split(",").filter(Boolean);
  }
  return { start, end, packs };
}

/** Packs recorded in the block, or undefined when the file has no block. */
export function readInstalledPacks(text: string, file: string): InstalledPacks | undefined {
  return findBlock(toLf(text.replace(/^\uFEFF/, "")).split("\n"), file)?.packs;
}

/** Whether the file has anything besides the block. */
export function hasOwnContent(text: string, file: string): boolean {
  const lines = toLf(text.replace(/^\uFEFF/, "")).split("\n");
  const block = findBlock(lines, file);
  if (block) lines.splice(block.start, block.end - block.start + 1);
  return lines.some((line) => line.trim() !== "");
}

export function renderBlock(packs: InstalledPacks, content: string): string {
  const fields = Object.entries(packs).map(([key, names]) => ` ${key}=${names.join(",")}`);
  return `<!-- agent-workspace:start${fields.join("")} -->\n${content.trim()}\n<!-- agent-workspace:end -->`;
}

/** Replace the block in `text`, or append it. Everything outside the block is kept as is. */
export function upsertBlock(text: string, block: string, file: string): string {
  const bom = text.startsWith("\uFEFF") ? "\uFEFF" : "";
  const content = text.slice(bom.length);
  const eolBlock = matchEol(block, content);
  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(newline);
  const found = findBlock(lines, file);
  if (found) {
    lines.splice(found.start, found.end - found.start + 1, ...eolBlock.split(newline));
    return bom + lines.join(newline);
  }
  if (content.trim() === "") return `${bom}${eolBlock}${newline}`;
  const gap = content.endsWith(newline + newline)
    ? ""
    : content.endsWith(newline)
      ? newline
      : newline + newline;
  return `${bom}${content}${gap}${eolBlock}${newline}`;
}
