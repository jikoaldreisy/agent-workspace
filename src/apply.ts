import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { UserError } from "./errors.js";
import { type Plan, pendingChanges } from "./plan.js";
import { readInside, resolveInside } from "./safe-path.js";

/**
 * The only place that writes to the target project. Every file is checked first, so a
 * file that changed since the plan was shown stops the run before anything is written.
 */
export function applyPlan(root: string, plan: Plan): number {
  const pending = pendingChanges(plan);
  for (const change of pending) {
    if (readInside(root, change.path) !== change.before) {
      throw new UserError(
        `${change.path} changed while this command was running. Nothing was written; run it again.`,
      );
    }
  }
  for (const [index, change] of pending.entries()) {
    try {
      const target = resolveInside(root, change.path);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, change.after, { flag: change.before === undefined ? "wx" : "w" });
    } catch (error) {
      throw new UserError(
        `Could not write ${change.path}: ${(error as Error).message}. ${index} of ${pending.length} files were written; run the command again to finish.`,
      );
    }
  }
  return pending.length;
}
