import { parse, stringify } from "yaml";

export interface Frontmatter {
  data: Record<string, unknown>;
  body: string;
}

/** Split a Markdown file into YAML frontmatter and body. Throws on malformed input. */
export function parseFrontmatter(text: string): Frontmatter {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(text);
  if (!match) throw new Error("no YAML frontmatter; the first line must be ---");
  const data: unknown = parse(match[1] ?? "");
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new Error("frontmatter must be a set of key: value fields");
  }
  return { data: data as Record<string, unknown>, body: match[2] ?? "" };
}

export function renderFrontmatter(data: Record<string, unknown>, body: string): string {
  const yaml = stringify(data, { lineWidth: 0 }).trimEnd();
  return `---\n${yaml}\n---\n\n${body.trim()}\n`;
}
