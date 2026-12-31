import { renderFrontmatter } from "../frontmatter.js";
import type { SettingsAdditions } from "../merge/settings.js";
import type { Access, Pack, PackHook } from "../packs.js";
import { HOOK_TIMEOUTS, hookFiles, skillFiles } from "./shared.js";
import type { Adapter, OutputFile } from "./types.js";

// Formats: https://code.claude.com/docs/en/sub-agents.md, /skills, /hooks and /permissions.

/** PowerShell is listed next to Bash because Windows without Git Bash has no Bash tool. */
const TOOLS: Record<Access, string> = {
  "read-only": "Read, Grep, Glob",
  run: "Read, Grep, Glob, Bash, PowerShell",
  edit: "Read, Grep, Glob, Bash, PowerShell, Edit, Write",
};

const HOOKS_DIR = ".claude/hooks/agent-workspace";
const SETTINGS_PATH = ".claude/settings.json";

const HOOK_EVENTS: Record<PackHook["event"], { event: string; matcher: string }> = {
  "before-edit": { event: "PreToolUse", matcher: "Edit|Write|NotebookEdit" },
  "after-edit": { event: "PostToolUse", matcher: "Edit|Write" },
};

/** `up` leads from the folder Claude starts in to the project root, where the scripts live. */
function settingsAdditions(packs: Pack[], up: string): SettingsAdditions {
  return {
    // A bare file name matches at any depth. Edit() covers every file-editing tool.
    deny: packs.flatMap((pack) => pack.protectedFiles.map((pattern) => `Edit(${pattern})`)),
    hooks: packs.flatMap((pack) =>
      pack.hooks.map((hook) => {
        const script = `${HOOKS_DIR}/${hook.script}`;
        const { event, matcher } = HOOK_EVENTS[hook.event];
        // Exec form: no shell, so quoting and paths behave the same on every system.
        const handler = {
          type: "command",
          command: "node",
          args: [`\${CLAUDE_PROJECT_DIR}/${up}${script}`],
          timeout: HOOK_TIMEOUTS[hook.event],
        };
        return { event, identity: script, entry: { matcher, hooks: [handler] } };
      }),
    ),
  };
}

export const claude: Adapter = {
  id: "claude",
  title: "Claude Code",
  commands: ["claude"],
  needsCommand: true,
  installUrl: "https://code.claude.com/docs/en/setup",
  instructionPaths: ["CLAUDE.md", ".claude/CLAUDE.md"],
  markerKey: "packs",
  // Claude Code stops reading AGENTS.md once a CLAUDE.md exists, so import it.
  importIfPresent: ["AGENTS.md", ".claude/AGENTS.md"],
  skillCall: (name) => `/${name}`,
  notes: [
    "Start Claude Code in this directory. The file protection rules and hooks in `.claude/settings.json` don't apply to a session started in a subfolder, unless that folder has its own `.claude/settings.json` from `agent-workspace init --workspaces`.",
    "A `hook failed` notice usually means Node.js 20+ is missing from PATH. Deny rules still protect files, but formatting and the clearer messages are off.",
  ],
  warnIfPresent: [],
  nextSteps: [
    "Start `claude` in this folder and accept the trust prompt. The file protection only applies in folders with a .claude/settings.json.",
    "Try: /onboard",
  ],
  nodeMissing: "The protection and format hooks can't run; only the deny rules protect files.",
  agentsDir: ".claude/agents",
  skillsDir: ".claude/skills",
  hookSwitchFiles: [SETTINGS_PATH, ".claude/settings.local.json"],

  render(packs) {
    const files: OutputFile[] = [];
    for (const pack of packs) {
      for (const agent of pack.agents) {
        files.push({
          path: `.claude/agents/${agent.name}.md`,
          content: renderFrontmatter(
            { name: agent.name, description: agent.description, tools: TOOLS[agent.access] },
            agent.body,
          ),
        });
      }
      for (const skill of pack.skills) {
        const dir = `.claude/skills/${skill.name}`;
        const data = {
          name: skill.name,
          description: skill.description,
          ...(skill.argumentHint ? { "argument-hint": skill.argumentHint } : {}),
          ...(skill.userOnly ? { "disable-model-invocation": true } : {}),
        };
        files.push({ path: `${dir}/SKILL.md`, content: renderFrontmatter(data, skill.body) });
        files.push(...skillFiles(skill, dir));
      }
    }
    return {
      files: [...files, ...hookFiles(packs, HOOKS_DIR)],
      merges: [{ kind: "settings", path: SETTINGS_PATH, additions: settingsAdditions(packs, "") }],
      warnings: [],
    };
  },

  workspaces: {
    files: SETTINGS_PATH,
    merges(packs, dir) {
      const up = "../".repeat(dir.split("/").length);
      return [{ kind: "settings", path: `${dir}/${SETTINGS_PATH}`, additions: settingsAdditions(packs, up) }];
    },
  },
};
