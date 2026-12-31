import { renderFrontmatter } from "../frontmatter.js";
import type { SettingsAdditions } from "../merge/settings.js";
import type { Pack, PackHook } from "../packs.js";
import { agentNames, HOOK_TIMEOUTS, hookFiles, skillFiles, withAccessRule } from "./shared.js";
import type { Adapter, Merge, OutputFile } from "./types.js";

// Formats: https://docs.grok.com/build/agents-window/ (subagents, skills, hooks, reference/ignore-file).
// cursor.com/docs redirects there; the product is now called Grok Build but keeps .cursor/ paths.

const HOOKS_DIR = ".cursor/hooks/agent-workspace";
const HOOKS_PATH = ".cursor/hooks.json";
const IGNORE_PATH = ".cursorignore";

const HOOK_EVENTS: Record<PackHook["event"], { event: string; matcher: string }> = {
  "before-edit": { event: "preToolUse", matcher: "Write|Delete" },
  // afterFileEdit rather than postToolUse, because its input is documented to hold the file path.
  "after-edit": { event: "afterFileEdit", matcher: "Write" },
};

/** Project hooks run from the opened folder; `up` leads from there to the project root. */
function hookAdditions(packs: Pack[], up: string): SettingsAdditions {
  return {
    defaults: { version: 1 },
    deny: [],
    hooks: packs.flatMap((pack) =>
      pack.hooks.map((hook) => {
        const script = `${HOOKS_DIR}/${hook.script}`;
        const { event, matcher } = HOOK_EVENTS[hook.event];
        // No failClosed: without Node, edits continue and .cursorignore still applies.
        const entry = { command: `node ${up}${script}`, matcher, timeout: HOOK_TIMEOUTS[hook.event] };
        return { event, identity: script, entry };
      }),
    ),
  };
}

function merges(packs: Pack[], prefix: string, up: string): Merge[] {
  return [
    { kind: "settings", path: `${prefix}${HOOKS_PATH}`, additions: hookAdditions(packs, up) },
    {
      kind: "ignore",
      path: `${prefix}${IGNORE_PATH}`,
      patterns: packs.flatMap((pack) => pack.protectedFiles),
    },
  ];
}

export const cursor: Adapter = {
  id: "cursor",
  title: "Cursor",
  commands: ["cursor-agent", "cursor"],
  needsCommand: false,
  installUrl: "https://cursor.com/downloads",
  instructionPaths: ["AGENTS.md"],
  markerKey: "cursor",
  importIfPresent: [],
  skillCall: (name) => name,
  notes: [
    "Cursor: start a skill with `/name`. Open this directory as the workspace: `.cursorignore` and the hooks in `.cursor/hooks.json` don't apply when only a subfolder is open, unless that folder has its own copies from `agent-workspace init --agent cursor --workspaces`.",
  ],
  warnIfPresent: [
    {
      path: ".claude/skills/onboard/SKILL.md",
      message:
        "Cursor also loads .claude/, so skills appear twice and the hooks run twice. That is harmless; to avoid it, turn off Third-Party Imports in the Cursor settings.",
    },
    {
      path: ".agents/skills/onboard/SKILL.md",
      message: "Cursor also loads .agents/skills/ (used by Codex), so skills appear twice.",
    },
  ],
  nextSteps: [
    "Open this folder in Cursor and trust the workspace. The Hooks tab under Customize should list the two agent-workspace hooks.",
    "Try: /onboard",
  ],
  nodeMissing: "The protection and format hooks can't run; only .cursorignore protects files.",
  agentsDir: ".cursor/agents",
  skillsDir: ".cursor/skills",
  hookSwitchFiles: [],

  render(packs) {
    const files: OutputFile[] = [];
    for (const pack of packs) {
      for (const agent of pack.agents) {
        const readonly = agent.access === "read-only";
        files.push({
          path: `.cursor/agents/${agent.name}.md`,
          content: renderFrontmatter(
            { name: agent.name, description: agent.description, ...(readonly ? { readonly } : {}) },
            readonly ? agent.body : withAccessRule(agent),
          ),
        });
      }
      for (const skill of pack.skills) {
        const dir = `.cursor/skills/${skill.name}`;
        const data = {
          name: skill.name,
          description: skill.description,
          ...(skill.userOnly ? { "disable-model-invocation": true } : {}),
        };
        files.push({ path: `${dir}/SKILL.md`, content: renderFrontmatter(data, skill.body) });
        files.push(...skillFiles(skill, dir));
      }
    }
    return {
      files: [...files, ...hookFiles(packs, HOOKS_DIR)],
      merges: merges(packs, "", ""),
      warnings: [
        "Cursor has no rule that only blocks edits. .cursorignore is used instead, which also stops the agent reading env files, private keys and lockfiles.",
        `Cursor can't let an agent run commands but not edit. These are only told not to edit files: ${agentNames(packs, "run")}.`,
        "Cursor has no argument hints for skills, so they are left out.",
      ],
    };
  },

  workspaces: {
    files: `${HOOKS_PATH} and ${IGNORE_PATH}`,
    merges: (packs, dir) => merges(packs, `${dir}/`, "../".repeat(dir.split("/").length)),
  },
};
