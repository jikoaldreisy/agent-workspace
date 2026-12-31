import type { Detection } from "./detect.js";
import type { Pack } from "./packs.js";

export interface InstructionStyle {
  /** How a user starts a skill, e.g. (name) => `/${name}`. */
  skillCall: (name: string) => string;
  /** Tool-specific notes appended to the block. */
  notes: string[];
}

/** The generated section of CLAUDE.md / AGENTS.md. Kept short: it is loaded in every session. */
export function renderInstructions(packs: Pack[], detections: Detection[], style: InstructionStyle): string {
  const lines = ["## Agent workspace", ""];

  const stacks = packs.flatMap((pack) => {
    const dirs = detections
      .filter((d) => d.stack === pack.name)
      .map((d) => (d.dir === "." ? "project root" : `\`${d.dir}/\``));
    return dirs.length > 0 ? [`- ${pack.title}: ${dirs.join(", ")}`] : [];
  });
  if (stacks.length > 0) lines.push("Stacks in this repository:", "", ...stacks, "");

  for (const pack of packs) {
    if (pack.instructions) lines.push(pack.instructions, "");
  }

  const userOnly = packs.flatMap((pack) => pack.skills.filter((skill) => skill.userOnly));
  if (userOnly.length > 0) {
    lines.push(
      `Only the user starts these skills: ${userOnly.map((skill) => `\`${style.skillCall(skill.name)}\``).join(", ")}. Suggest them; don't perform their steps on your own.`,
      "",
    );
  }
  for (const note of style.notes) lines.push(note, "");
  return lines.join("\n").trim();
}
