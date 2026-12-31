import type { Adapter } from "../adapters/types.js";
import { detectStacks } from "../detect.js";
import { UserError } from "../errors.js";
import { availablePacks, CORE, requirePacks } from "../packs.js";
import { findInstalled } from "../plan.js";
import { ask, isInteractive, isNo, log, printDetections, warn } from "../ui.js";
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

  const { detections, warnings } = detectStacks(root);
  printDetections(detections, available);
  for (const warning of warnings) warn(warning);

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

  // Packs that were installed earlier stay, even if this run didn't name them.
  const packs = requirePacks([...selected, ...installed.filter((name) => available.includes(name))]);
  log();
  if (await install(root, adapter, packs, detections, options)) {
    log();
    log("Next steps:");
    log("  1. Review the new files with `git status`, then commit them for your team.");
    log(
      `  2. Start \`${adapter.command}\` in this folder, not a subfolder, and accept the trust prompt. Otherwise the file protection is off.`,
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
