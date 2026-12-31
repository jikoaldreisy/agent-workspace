import { UserError } from "../errors.js";
import { matchEol } from "../text.js";

export interface HookEntry {
  event: string;
  /** What to append to the event's list, in the tool's own format. */
  entry: Record<string, unknown>;
  /** An entry that mentions this path is treated as already installed. */
  identity: string;
}

export interface SettingsAdditions {
  /** Top-level values to set when they are absent. */
  defaults?: Record<string, unknown>;
  /** Rules for permissions.deny. */
  deny: string[];
  hooks: HookEntry[];
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseSettings(text: string, file: string): Json {
  let value: unknown;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new UserError(
      `${file} is not valid JSON (${(error as Error).message}). Fix it and run the command again. Nothing was written.`,
    );
  }
  if (!isObject(value)) {
    throw new UserError(`${file} must contain a JSON object. Nothing was written.`);
  }
  return value;
}

function child<T>(parent: Json, key: string, fallback: T, valid: (v: unknown) => boolean, where: string): T {
  const value = parent[key];
  if (value === undefined) {
    parent[key] = fallback;
    return fallback;
  }
  if (!valid(value)) {
    throw new UserError(`${where} has an unexpected type, so it can't be merged. Nothing was written.`);
  }
  return value as T;
}

export function hasHook(groups: unknown, identity: string): boolean {
  return Array.isArray(groups) && JSON.stringify(groups).includes(identity);
}

/** Add missing entries only. Existing values are never changed, moved or removed. */
export function mergeSettings(
  existing: string | undefined,
  additions: SettingsAdditions,
  file: string,
): { text: string; added: string[] } {
  const settings = existing?.trim() ? parseSettings(existing, file) : {};
  const added: string[] = [];

  for (const [key, value] of Object.entries(additions.defaults ?? {})) {
    if (settings[key] !== undefined) continue;
    settings[key] = value;
    added.push(key);
  }

  if (additions.deny.length > 0) {
    const permissions = child<Json>(settings, "permissions", {}, isObject, `${file}: permissions`);
    const deny = child<unknown[]>(permissions, "deny", [], Array.isArray, `${file}: permissions.deny`);
    const missing = additions.deny.filter((rule) => !deny.includes(rule));
    deny.push(...missing);
    if (missing.length > 0) added.push(`${missing.length} deny rules`);
  }

  if (additions.hooks.length > 0) {
    const hooks = child<Json>(settings, "hooks", {}, isObject, `${file}: hooks`);
    for (const { event, entry, identity } of additions.hooks) {
      const groups = child<unknown[]>(hooks, event, [], Array.isArray, `${file}: hooks.${event}`);
      if (hasHook(groups, identity)) continue;
      groups.push(entry);
      added.push(`${event} hook`);
    }
  }

  if (existing !== undefined && added.length === 0) return { text: existing, added };
  const indent = /^[ \t]+(?=")/m.exec(existing ?? "")?.[0] ?? "  ";
  const bom = existing?.startsWith("\uFEFF") ? "\uFEFF" : "";
  const text = `${JSON.stringify(settings, null, indent)}\n`;
  return { text: bom + matchEol(text, existing ?? ""), added };
}
