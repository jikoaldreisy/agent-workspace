import { stringify } from "yaml";
import { renderFrontmatter } from "../frontmatter.js";
import type { PackAgent, PackHook } from "../packs.js";
import { agentNames, HOOK_TIMEOUTS, hookFiles, skillFiles, withAccessRule } from "./shared.js";
import type { Adapter, OutputFile } from "./types.js";

// Formats: https://learn.chatgpt.com/docs/agent-configuration/subagents.md, /docs/build-skills.md
// and /docs/hooks.md.

const HOOKS_DIR = ".codex/hooks/agent-workspace";
const HOOKS_PATH = ".codex/hooks.json";

const HOOK_EVENTS: Record<PackHook["event"], string> = {
  "before-edit": "PreToolUse",
  "after-edit": "PostToolUse",
};

/** A TOML basic string. JSON escapes are valid TOML; JSON just leaves DEL unescaped. */
function tomlString(text: string): string {
  return JSON.stringify(text).replaceAll("\u007f", "\\u007f");
}

/** A literal block when possible, because it needs no escaping and stays readable. */
function tomlBlock(text: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: TOML forbids these in literal strings
  return /'''|[\u0000-\u0008\u000b-\u001f\u007f]/.test(text) ? tomlString(text) : `'''\n${text.trim()}\n'''`;
}

function renderAgent(agent: PackAgent): string {
  return [
    `name = ${tomlString(agent.name)}`,
    `description = ${tomlString(agent.description)}`,
    `developer_instructions = ${tomlBlock(withAccessRule(agent))}`,
    "",
  ].join("\n");
}

/**
 * Codex runs hooks through the user's shell (cmd.exe on Windows) in the session's folder, which
 * may be below the project root. This finds the script from there without shell syntax or Git,
 * so one command works everywhere. It avoids $, ! and % because shells expand them.
 */
function hookCommand(script: string): string {
  const code = [
    "const fs=require('fs'),path=require('path')",
    "let dir=process.cwd()",
    `const file=()=>path.join(dir,'${script}')`,
    "while(fs.existsSync(file())===false&&dir.length>path.dirname(dir).length)dir=path.dirname(dir)",
    "import(require('url').pathToFileURL(file()))",
  ].join(";");
  return `node -e "${code}"`;
}

export const codex: Adapter = {
  id: "codex",
  title: "Codex",
  commands: ["codex"],
  needsCommand: true,
  installUrl: "https://learn.chatgpt.com/docs/codex/cli",
  instructionPaths: ["AGENTS.md"],
  markerKey: "codex",
  importIfPresent: [],
  skillCall: (name) => name,
  notes: [
    "Codex: start a skill with `$name`. The hooks in `.codex/hooks.json` run only after the user trusts the project and approves them in `/hooks`; until then nothing blocks edits to env files, private keys and lockfiles, so don't edit those.",
  ],
  warnIfPresent: [
    {
      path: "AGENTS.override.md",
      message: "Codex reads AGENTS.override.md instead of AGENTS.md, so it won't see the generated block.",
    },
    {
      path: "CLAUDE.md",
      message: "Codex doesn't read CLAUDE.md. Copy any project rules it needs into AGENTS.md.",
    },
  ],
  nextSteps: [
    "Start `codex` in this folder, trust the project, then open /hooks and approve the two agent-workspace hooks. They don't run until you do.",
    "Try: $onboard",
  ],
  nodeMissing: "The hooks can't run, so nothing blocks edits to env files, keys and lockfiles.",
  agentsDir: ".codex/agents",
  skillsDir: ".agents/skills",
  hookSwitchFiles: [],

  render(packs) {
    const files: OutputFile[] = [];
    for (const pack of packs) {
      for (const agent of pack.agents) {
        files.push({ path: `.codex/agents/${agent.name}.toml`, content: renderAgent(agent) });
      }
      for (const skill of pack.skills) {
        const dir = `.agents/skills/${skill.name}`;
        const data = {
          name: skill.name,
          description: skill.description,
          // Codex uses agents/openai.yaml below. Cursor also loads this folder and needs this field.
          ...(skill.userOnly ? { "disable-model-invocation": true } : {}),
        };
        files.push({ path: `${dir}/SKILL.md`, content: renderFrontmatter(data, skill.body) });
        if (skill.userOnly) {
          const policy = stringify({ policy: { allow_implicit_invocation: false } });
          files.push({ path: `${dir}/agents/openai.yaml`, content: policy });
        }
        files.push(...skillFiles(skill, dir));
      }
    }

    const hooks = packs.flatMap((pack) =>
      pack.hooks.map((hook) => {
        const script = `${HOOKS_DIR}/${hook.script}`;
        const handler = {
          type: "command",
          command: hookCommand(script),
          timeout: HOOK_TIMEOUTS[hook.event],
        };
        return {
          event: HOOK_EVENTS[hook.event],
          identity: script,
          entry: { matcher: "^apply_patch$", hooks: [handler] },
        };
      }),
    );
    return {
      files: [...files, ...hookFiles(packs, HOOKS_DIR)],
      merges: [{ kind: "settings", path: HOOKS_PATH, additions: { deny: [], hooks } }],
      warnings: [
        "Codex has no project rule that only blocks edits, so file protection relies on the hook. It needs Node.js and your approval in /hooks.",
        `Codex can't limit what a single agent may do. These are only told not to edit files: ${agentNames(packs, "read-only", "run")}. For a hard limit, start Codex with --sandbox read-only.`,
        "Codex CLI 0.176+ picks skills by name only. To let it read their descriptions, set omit_skill_descriptions = false under [features] in ~/.codex/config.toml.",
        "Codex has no argument hints for skills, so they are left out.",
      ],
    };
  },
  // No `workspaces`: Codex loads .codex/ and .agents/ from every folder between the Git root and
  // the one it starts in.
};
