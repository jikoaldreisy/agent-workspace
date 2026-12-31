import type { Adapter } from "../adapters/types.js";
import { detectStacks } from "../detect.js";
import { UserError } from "../errors.js";
import { availablePacks, CORE, requirePacks } from "../packs.js";
import { findInstalled, isPackageProtected } from "../plan.js";
import { ask, isInteractive, isNo, isYes, log, printDetections, warn } from "../ui.js";
import { checkTarget, type InstallOptions, install } from "./install.js";

export async function init(
  root: string,
  adapter: Adapter,
  options: InstallOptions & { stacks: string[] | undefined },
): Promise<number> {
  checkTarget(root);
  const available = availablePacks();
  // Reject bad --stack values and damaged markers before asking anything.
  const requested = options.stacks ? requirePacks(options.stacks) : undefined;
  const installed = findInstalled(root, adapter).packs ?? [];

  const detected = detectStacks(root);
  const { detections, packageDirs, warnings } = detected;
  printDetections(detections, available);
  for (const warning of warnings) warn(warning);

  const unprotected = options.workspaces
    ? []
    : packageDirs.filter((dir) => !isPackageProtected(root, adapter, dir));
  let workspaces = options.workspaces;
  let selected =
    requested ?? requirePacks(detections.map((d) => d.stack).filter((s) => available.includes(s)));
  if (!requested && !options.yes && !options.dryRun) {
    if (!isInteractive()) {
      throw new UserError(
        "Not running in a terminal, so I can't ask for confirmation. Pass --yes or --dry-run.",
        2,
      );
    }
    log(`Available packs: ${available.join(", ")} (${CORE} is always installed)`);
    const answer = await ask(
      `Install ${selected.join(", ")}? Press Enter to accept, type a comma-separated list to change it, or n to cancel: `,
    );
    if (isNo(answer)) {
      log("Cancelled. Nothing was changed.");
      return 0;
    }
    if (answer && !/^(y|yes)$/i.test(answer)) selected = requirePacks(splitList(answer));
  }
  if (unprotected.length > 0) {
    log();
    log(`File protection doesn't cover sessions started in: ${unprotected.join(", ")}`);
    if (isInteractive() && !options.yes && !options.dryRun) {
      workspaces = isYes(await ask("Add a .claude/settings.json to these folders too? [y/N] "));
    } else log("Pass --workspaces to add a .claude/settings.json to these folders too.");
  }

  // Packs that were installed earlier stay, even if this run didn't name them.
  const packs = requirePacks([...selected, ...installed.filter((name) => available.includes(name))]);
  log();
  if (await install(root, adapter, packs, detected, { ...options, workspaces })) {
    log();
    log("Next steps:");
    log("  1. Review the new files with `git status`, then commit them for your team.");
    log(
      `  2. Start \`${adapter.command}\` in this folder and accept the trust prompt. The file protection only applies in folders with a .claude/settings.json.`,
    );
    log("  3. Try: /onboard");
  }
  return 0;
}

export function splitList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}
