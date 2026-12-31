import { createInterface } from "node:readline/promises";
import type { Detection } from "./detect.js";
import type { Change, Plan } from "./plan.js";

export function log(line = ""): void {
  process.stdout.write(`${line}\n`);
}

export function warn(line: string): void {
  process.stderr.write(`warning: ${line}\n`);
}

export function isInteractive(): boolean {
  return Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

export async function ask(question: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  // Ctrl+D closes the prompt without an answer; treat that as "no".
  const closed = new Promise<string>((resolve) => rl.once("close", () => resolve("n")));
  try {
    return (await Promise.race([rl.question(question), closed])).trim();
  } finally {
    rl.close();
  }
}

export function isNo(answer: string): boolean {
  return /^(n|no|q|quit)$/i.test(answer);
}

export function isYes(answer: string): boolean {
  return /^(y|yes)$/i.test(answer);
}

export function printDetections(detections: Detection[], available: string[]): void {
  if (detections.length === 0) {
    log("No known stack found.");
    return;
  }
  log("Detected stacks:");
  for (const { stack, dir, evidence } of detections) {
    const missing = available.includes(stack) ? "" : "  [no pack available yet]";
    log(`  ${stack.padEnd(11)} ${dir === "." ? "(root)" : dir}: ${evidence}${missing}`);
  }
}

const LABELS: Record<Change["kind"], string> = {
  create: "create",
  update: "update",
  overwrite: "overwrite",
  skip: "skipped",
  unchanged: "unchanged",
};

export function printPlan(plan: Plan): void {
  for (const { kind, path, note } of plan.changes) {
    log(`  ${LABELS[kind].padEnd(10)} ${path}${note ? ` (${note})` : ""}`);
  }
  if (plan.changes.some((change) => change.kind === "skip")) {
    log();
    log("Skipped files were left alone. Pass --force to replace them with the packaged version.");
  }
}
