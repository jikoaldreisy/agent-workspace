#!/usr/bin/env node
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { getAdapter } from "./adapters/index.js";
import { add } from "./commands/add.js";
import { doctor } from "./commands/doctor.js";
import { init, splitList } from "./commands/init.js";
import { list } from "./commands/list.js";
import { UserError, usageError } from "./errors.js";
import { packsRoot } from "./packs.js";
import { log } from "./ui.js";

const HELP = `Set up AI coding agents in your project.

Usage:
  agent-workspace init            Detect your stack, confirm it, and install
  agent-workspace add <pack...>   Add stack packs later
  agent-workspace list            Show packs, agents and skills
  agent-workspace doctor          Check the agent CLI, installed files and tools

Options:
  --agent <claude|codex|cursor>   Tool to set up (default: claude)
  --stack <a,b>                   Packs for init to install instead of the detected ones
  --dry-run                       Show what would change without writing anything
  --yes, -y                       Don't ask for confirmation
  --force                         Replace existing files that differ from the packaged ones
  --workspaces                    Also protect sessions started in package folders (monorepos)
  --help, -h                      Show this help
  --version, -v                   Show the version`;

function parse(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        agent: { type: "string", default: "claude" },
        stack: { type: "string" },
        "dry-run": { type: "boolean", default: false },
        yes: { type: "boolean", short: "y", default: false },
        force: { type: "boolean", default: false },
        workspaces: { type: "boolean", default: false },
        help: { type: "boolean", short: "h", default: false },
        version: { type: "boolean", short: "v", default: false },
      },
    });
  } catch (error) {
    throw usageError(`${(error as Error).message}\nRun agent-workspace --help for usage.`);
  }
}

async function main(argv: string[]): Promise<number> {
  const { values, positionals } = parse(argv);
  if (values.version) {
    const manifest = readFileSync(path.join(packsRoot(), "..", "package.json"), "utf8");
    log((JSON.parse(manifest) as { version: string }).version);
    return 0;
  }
  const [command, ...rest] = positionals;
  if (values.help) {
    log(HELP);
    return 0;
  }
  if (!command) throw usageError(HELP);
  if (!["init", "add", "list", "doctor"].includes(command)) {
    throw usageError(`Unknown command "${command}". Run agent-workspace --help for usage.`);
  }
  if (command !== "add" && rest.length > 0) throw usageError(`Unexpected argument: ${rest.join(" ")}`);
  if (command === "add" && rest.length === 0)
    throw usageError("Name a pack to add, e.g. agent-workspace add react");
  if (values.workspaces && command !== "init" && command !== "add") {
    throw usageError("--workspaces only works with init and add");
  }
  if (command !== "init" && values.stack !== undefined) throw usageError("--stack only works with init");

  const root = process.cwd();
  const adapter = getAdapter(values.agent);
  const options = {
    dryRun: values["dry-run"],
    yes: values.yes,
    force: values.force,
    workspaces: values.workspaces,
  };
  switch (command) {
    case "init":
      return init(root, adapter, {
        ...options,
        stacks: values.stack === undefined ? undefined : splitList(values.stack),
      });
    case "add":
      return add(root, adapter, rest.flatMap(splitList), options);
    case "list":
      return list(root, adapter);
    default:
      return doctor(root, adapter);
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    const expected = error instanceof UserError;
    process.stderr.write(`${expected ? error.message : ((error as Error).stack ?? String(error))}\n`);
    process.exitCode = expected ? error.exitCode : 1;
  },
);
