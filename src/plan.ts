import { ADAPTERS } from "./adapters/index.js";
import type { Adapter, Merge } from "./adapters/types.js";
import type { Detection } from "./detect.js";
import { renderInstructions } from "./instructions.js";
import { mergeIgnore } from "./merge/ignore.js";
import {
  hasOwnContent,
  type InstalledPacks,
  readInstalledPacks,
  renderBlock,
  upsertBlock,
} from "./merge/markers.js";
import { mergeSettings } from "./merge/settings.js";
import { availablePacks, CORE, loadPack } from "./packs.js";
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
  /** Packs installed for this tool; undefined when it isn't installed. */
  packs: string[] | undefined;
  /** Packs of every tool that shares the file, by marker key. */
  recorded: InstalledPacks;
}

/** Find the instructions file: one with our block, else the first that exists, else the default. */
export function findInstalled(root: string, adapter: Adapter): Installed {
  const found = adapter.instructionPaths.map((file): Installed => {
    const text = readInside(root, file);
    const recorded = (text === undefined ? undefined : readInstalledPacks(text, file)) ?? {};
    return { file, text, packs: recorded[adapter.markerKey], recorded };
  });
  return (found.find((f) => f.packs) ?? found.find((f) => f.text !== undefined) ?? found[0]) as Installed;
}

function planInstructions(root: string, adapter: Adapter, packs: string[], detections: Detection[]): Change {
  const { file, text, recorded } = findInstalled(root, adapter);
  // Tools that share the file share one block, written in a fixed order so that running init
  // for one tool never undoes the other's.
  const all: InstalledPacks = { ...recorded, [adapter.markerKey]: packs };
  const sharing = ADAPTERS.filter((a) => a.instructionPaths.includes(file) && all[a.markerKey]);
  const ordered = Object.fromEntries(sharing.map((a) => [a.markerKey, all[a.markerKey] ?? []]));
  const names = new Set(Object.values(ordered).flat());
  const content = renderInstructions(
    availablePacks()
      .filter((name) => names.has(name))
      .map((name) => loadPack(name)),
    detections,
    { skillCall: adapter.skillCall, notes: sharing.flatMap((a) => a.notes) },
  );
  const block = renderBlock(ordered, content);
  if (text === undefined) {
    // A file that only holds our block for another tool has nothing worth importing.
    const imports = adapter.importIfPresent.filter((p) => {
      const other = readInside(root, p);
      return other !== undefined && hasOwnContent(other, p);
    });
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

function planMerge(root: string, merge: Merge): Change {
  const { path } = merge;
  const before = readInside(root, path);
  let after: string;
  let added: string[];
  if (merge.kind === "settings") {
    ({ text: after, added } = mergeSettings(before, merge.additions, path));
  } else {
    const result = mergeIgnore(before, merge.patterns);
    after = result.text;
    added = result.added > 0 ? [`${result.added} patterns`] : [];
  }
  if (before === undefined) return { path, kind: "create", before, after };
  if (added.length === 0) return { path, kind: "unchanged", before, after };
  return { path, kind: "update", before, after, note: `adds ${added.join(", ")}` };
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
  const output = adapter.render(packs);
  const merges = [
    ...output.merges,
    ...options.packageDirs.flatMap((dir) => adapter.workspaces?.merges(packs, dir) ?? []),
  ];
  const changes: Change[] = [
    planInstructions(root, adapter, packNames, detections),
    ...merges.map((merge) => planMerge(root, merge)),
  ];

  for (const { path, content } of output.files) {
    const before = readInside(root, path);
    if (before === undefined) changes.push({ path, kind: "create", before, after: content });
    else if (sameText(before, content)) changes.push({ path, kind: "unchanged", before, after: before });
    else if (options.force) changes.push({ path, kind: "overwrite", before, after: content });
    else changes.push({ path, kind: "skip", before, after: before, note: "already exists and differs" });
  }
  const present = adapter.warnIfPresent.filter(({ path }) => readInside(root, path) !== undefined);
  return {
    packs: packNames,
    changes,
    warnings: [...output.warnings, ...present.map(({ message }) => message)],
  };
}

export function pendingChanges(plan: Plan): Change[] {
  return plan.changes.filter((change) => ["create", "update", "overwrite"].includes(change.kind));
}

/** Whether sessions started in a package folder are covered, by the tool itself or by our files. */
export function isPackageProtected(root: string, adapter: Adapter, dir: string): boolean {
  if (!adapter.workspaces) return true;
  return adapter.workspaces.merges([loadPack(CORE)], dir).some((merge) => {
    if (merge.kind !== "settings") return false;
    const text = readInside(root, merge.path);
    return text !== undefined && merge.additions.hooks.some((hook) => text.includes(hook.identity));
  });
}
