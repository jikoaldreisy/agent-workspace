import { renderFrontmatter } from "../frontmatter.js";
import { renderInstructions } from "../instructions.js";
import type { SettingsAdditions } from "../merge/settings.js";
import type { Access, Pack, PackHook } from "../packs.js";
import type { Adapter, OutputFile } from "./types.js";

// Formats: https://code.claude.com/docs/en/sub-agents.md, /skills, /hooks and /permissions.

/** PowerShell is listed next to Bash because Windows without Git Bash has no Bash tool. */
const TOOLS: Record<Access, string> = {
  "read-only": "Read, Grep, Glob",
  run: "Read, Grep, Glob, Bash, PowerShell",
  edit: "Read, Grep, Glob, Bash, PowerShell, Edit, Write",
};

export const HOOKS_DIR = ".claude/hooks/agent-workspace";
export const SETTINGS_PATH = ".claude/settings.json";

const HOOK_EVENTS: Record<PackHook["event"], { event: string; matcher: string; timeout: number }> = {
  "before-edit": { event: "PreToolUse", matcher: "Edit|Write|NotebookEdit", timeout: 10 },
  "after-edit": { event: "PostToolUse", matcher: "Edit|Write", timeout: 30 },
};

/** `up` leads from the folder Claude starts in to the project root, where the scripts live. */
function settingsAdditions(packs: Pack[], up: string): SettingsAdditions {
  return {
    // A bare file name matches at any depth. Edit() covers every file-editing tool.
    deny: packs.flatMap((pack) => pack.protectedFiles.map((pattern) => `Edit(${pattern})`)),
    hooks: packs.flatMap((pack) =>
      pack.hooks.map((hook) => {
        const script = `${HOOKS_DIR}/${hook.script}`;
        const { event, matcher, timeout } = HOOK_EVENTS[hook.event];
        return {
          event,
          matcher,
          identity: script,
          // Exec form: no shell, so quoting and paths behave the same on every system.
          handler: {
            type: "command" as const,
            command: "node",
            args: [`\${CLAUDE_PROJECT_DIR}/${up}${script}`],
            timeout,
          },
        };
      }),
    ),
  };
}

export const claude: Adapter = {
  id: "claude",
  title: "Claude Code",
  command: "claude",
  installUrl: "https://code.claude.com/docs/en/setup",
  instructionPaths: ["CLAUDE.md", ".claude/CLAUDE.md"],

  render(packs, detections) {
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
        files.push({
          path: `${dir}/SKILL.md`,
          content: renderFrontmatter(
            {
              name: skill.name,
              description: skill.description,
              ...(skill.argumentHint ? { "argument-hint": skill.argumentHint } : {}),
              ...(skill.userOnly ? { "disable-model-invocation": true } : {}),
            },
            skill.body,
          ),
        });
        for (const file of skill.files) files.push({ path: `${dir}/${file.path}`, content: file.content });
      }
      for (const hook of pack.hooks) {
        const script = `${HOOKS_DIR}/${hook.script}`;
        files.push({ path: script, content: hook.content });
      }
    }

    return {
      files,
      settings: {
        path: SETTINGS_PATH,
        additions: settingsAdditions(packs, ""),
      },
      instructions: {
        paths: this.instructionPaths,
        // Claude Code stops reading AGENTS.md once a CLAUDE.md exists, so import it.
        importIfPresent: ["AGENTS.md", ".claude/AGENTS.md"],
        content: renderInstructions(packs, detections, {
          skillCall: (name) => `/${name}`,
          notes: [
            "Start Claude Code in this directory. The file protection rules and hooks in `.claude/settings.json` don't apply to a session started in a subfolder, unless that folder has its own `.claude/settings.json` from `agent-workspace init --workspaces`.",
            "A `hook failed` notice usually means Node.js 20+ is missing from PATH. Deny rules still protect files, but formatting and the clearer messages are off.",
          ],
        }),
      },
      warnings: [],
    };
  },

  packageSettings(packs, dir) {
    const up = "../".repeat(dir.split("/").length);
    return { path: `${dir}/${SETTINGS_PATH}`, additions: settingsAdditions(packs, up) };
  },
};
