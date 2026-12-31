import type { Adapter } from "../adapters/types.js";
import { detectStacks } from "../detect.js";
import { availablePacks, requirePacks } from "../packs.js";
import { findInstalled } from "../plan.js";
import { warn } from "../ui.js";
import { checkTarget, type InstallOptions, install } from "./install.js";

export async function add(
  root: string,
  adapter: Adapter,
  names: string[],
  options: InstallOptions,
): Promise<number> {
  checkTarget(root);
  requirePacks(names);
  const available = availablePacks();
  const installed = (findInstalled(root, adapter).packs ?? []).filter((name) => available.includes(name));
  const detected = detectStacks(root);
  for (const warning of detected.warnings) warn(warning);
  await install(root, adapter, requirePacks([...installed, ...names]), detected, options);
  return 0;
}
