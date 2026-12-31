import path from "node:path";
import { fileURLToPath } from "node:url";
import { availablePacks, loadPack } from "../dist/packs.js";
import { validatePacks } from "../dist/validate.js";

const root = process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "packs");
const problems = validatePacks(root);
if (problems.length > 0) {
  for (const problem of problems) console.error(`error: ${problem}`);
  console.error(`\n${problems.length} problems found`);
  process.exit(1);
}
for (const name of availablePacks(root)) {
  const pack = loadPack(name, root);
  console.log(
    `ok: ${name} (${pack.agents.length} agents, ${pack.skills.length} skills, ${pack.hooks.length} hooks)`,
  );
}
