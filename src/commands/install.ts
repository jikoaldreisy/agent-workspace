import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { Adapter } from "../adapters/types.js";
import { applyPlan } from "../apply.js";
import type { Detection } from "../detect.js";
import { UserError } from "../errors.js";
import { buildPlan, pendingChanges } from "../plan.js";
import { ask, isInteractive, isNo, log, printPlan, warn } from "../ui.js";

export interface InstallOptions {
  dryRun: boolean;
  yes: boolean;
  force: boolean;
}

/** Refuse places where installing "into the project" would really mean something wider. */
export function checkTarget(root: string): void {
  const real = realpathSync(root);
  if (real === path.parse(real).root || real === realpathSync(homedir())) {
    throw new UserError("Run this inside a project folder, not your home folder or the filesystem root.");
  }
  if (existsSync(path.join(real, ".git"))) return;
  for (let dir = path.dirname(real); dir !== path.dirname(dir); dir = path.dirname(dir)) {
    if (existsSync(path.join(dir, ".git"))) {
      warn(
        `this folder is inside the repository at ${dir}. Settings only apply when the agent starts in this folder.`,
      );
      return;
    }
  }
}

/** Shared by init and add: show the plan, confirm, write. Returns true when files were written. */
export async function install(
  root: string,
  adapter: Adapter,
  packs: string[],
  detections: Detection[],
  options: InstallOptions,
): Promise<boolean> {
  const plan = buildPlan(root, adapter, packs, detections, { force: options.force });
  log(`Packs: ${packs.join(", ")}`);
  log(`Files for ${adapter.title}:`);
  printPlan(plan);
  for (const warning of plan.warnings) warn(warning);
  log();

  const count = pendingChanges(plan).length;
  if (count === 0) {
    log("Already up to date. Nothing to write.");
    return false;
  }
  if (options.dryRun) {
    log(`Dry run: ${count} files would be written. Nothing was changed.`);
    return false;
  }
  if (!options.yes) {
    if (!isInteractive()) {
      throw new UserError(
        "Not running in a terminal, so I can't ask for confirmation. Pass --yes or --dry-run.",
        2,
      );
    }
    if (isNo(await ask(`Write ${count} files? [Y/n] `))) {
      log("Cancelled. Nothing was changed.");
      return false;
    }
  }
  log(`Wrote ${applyPlan(root, plan)} files.`);
  return true;
}
