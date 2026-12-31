import type { Adapter, AdapterOutput } from "./adapters/types.js";
import type { Detection } from "./detect.js";
import { readInstalledPacks, renderBlock, upsertBlock } from "./merge/markers.js";
import { mergeSettings } from "./merge/settings.js";
import { CORE, loadPack } from "./packs.js";
import { readInside } from "./safe-path.js";
import { sameText } from "./text.js";

export type ChangeKind = "create" | "update" | "overwrite" | "skip" | "unchanged";

export interface Change {
  path: string;
  kind: ChangeKind;
  /** File content when the plan was made; undefined when the file did not exist. */
  before: string | undefined;
  after: string;
  note?: string;
}

export interface Plan {
  packs: string[];
  changes: Change[];
  warnings: string[];
}

export interface Installed {
  /** The instructions file that holds, or would hold, the generated block. */
  file: string;
  text: string | undefined;
  packs: string[] | undefined;
}

/** Find the instructions file: one with our block, else the first that exists, else the default. */
export function findInstalled(root: string, adapter: Adapter): Installed {
  const found = adapter.instructionPaths.map((file): Installed => {
    const text = readInside(root, file);
    return { file, text, packs: text === undefined ? undefined : readInstalledPacks(text, file) };
  });
  return (found.find((f) => f.packs) ?? found.find((f) => f.text !== undefined) ?? found[0]) as Installed;
}

function planInstructions(root: string, adapter: Adapter, output: AdapterOutput, packs: string[]): Change {
  const { file, text } = findInstalled(root, adapter);
  const block = renderBlock(packs, output.instructions.content);
  if (text === undefined) {
    const imports = output.instructions.importIfPresent.filter((p) => readInside(root, p) !== undefined);
    const head = imports.map((p) => `@${p}\n`).join("");
    return {
      path: file,
      kind: "create",
      before: undefined,
      after: upsertBlock(head, block, file),
      ...(imports.length > 0 ? { note: `imports your ${imports.join(" and ")}` } : {}),
    };
  }
  const after = upsertBlock(text, block, file);
  return after === text
    ? { path: file, kind: "unchanged", before: text, after }
    : { path: file, kind: "update", before: text, after, note: "agent-workspace block only" };
}

/** Compute every change without writing anything. Throws if any part can't be done safely. */
export function buildPlan(
  root: string,
  adapter: Adapter,
  packNames: string[],
  detections: Detection[],
  options: { force: boolean; packageDirs: string[] },
): Plan {
  const packs = packNames.map((name) => loadPack(name));
  const output = adapter.render(packs, detections);
  const changes: Change[] = [planInstructions(root, adapter, output, packNames)];

  const settings = [
    ...(output.settings ? [output.settings] : []),
    ...options.packageDirs.map((dir) => adapter.packageSettings(packs, dir)),
  ];
  for (const { path, additions } of settings) {
    const before = readInside(root, path);
    const { text, added } = mergeSettings(before, additions, path);
    const kind = before === undefined ? "create" : added.length > 0 ? "update" : "unchanged";
    const note = kind === "update" ? { note: `adds ${added.join(", ")}` } : {};
    changes.push({ path, kind, before, after: text, ...note });
  }

  for (const { path, content } of output.files) {
    const before = readInside(root, path);
    if (before === undefined) changes.push({ path, kind: "create", before, after: content });
    else if (sameText(before, content)) changes.push({ path, kind: "unchanged", before, after: before });
    else if (options.force) changes.push({ path, kind: "overwrite", before, after: content });
    else changes.push({ path, kind: "skip", before, after: before, note: "already exists and differs" });
  }
  return { packs: packNames, changes, warnings: output.warnings };
}

export function pendingChanges(plan: Plan): Change[] {
  return plan.changes.filter((change) => ["create", "update", "overwrite"].includes(change.kind));
}

/** Whether a package folder already has settings that agent-workspace added. */
export function isPackageProtected(root: string, adapter: Adapter, dir: string): boolean {
  const { path, additions } = adapter.packageSettings([loadPack(CORE)], dir);
  const text = readInside(root, path);
  return text !== undefined && additions.hooks.some((hook) => text.includes(hook.identity));
}
