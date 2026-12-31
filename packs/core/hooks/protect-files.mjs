// Installed by agent-workspace. Runs before the agent edits a file and blocks changes to
// env files, private keys and lockfiles, with a clear reason. In Claude Code the deny rules in
// .claude/settings.json are the main protection, and in Cursor it is .cursorignore; this hook
// also catches unusual .env names. Codex has no such rules, so there this is the only layer.
// None of this fully stops changes made through shell commands.
import { realpathSync } from "node:fs";
import path from "node:path";

const LOCKFILES = new Set([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "pnpm-lock.yaml",
  "bun.lock",
  "bun.lockb",
  "deno.lock",
  "cargo.lock",
  "poetry.lock",
  "uv.lock",
  "gemfile.lock",
  "composer.lock",
  "conan.lock",
]);

function baseName(file) {
  const name = file.replaceAll("\\", "/").split("/").pop().toLowerCase();
  // Windows ignores trailing dots and spaces, and "name::$DATA" opens the same file.
  return process.platform === "win32" ? name.replace(/:.*$/, "").replace(/[. ]+$/, "") : name;
}

function reasonToBlock(file) {
  const name = baseName(file);
  if (name.startsWith(".env") && name !== ".env.example") {
    return "it can hold secrets. Document the variable in .env.example and ask the user to set the real value";
  }
  if (/\.(pem|key|p12|pfx|jks|keystore|ppk)$/.test(name) || /^id_(rsa|dsa|ecdsa|ed25519)(_sk)?$/.test(name)) {
    return "it looks like a private key. Ask the user to manage keys themselves";
  }
  if (LOCKFILES.has(name)) {
    return "it is a generated lockfile. Change the manifest and run the project's package manager to update it";
  }
  return undefined;
}

/**
 * The files an edit touches. Claude Code sends tool_input.file_path or notebook_path, Codex sends
 * patch text in tool_input.command, and Cursor's afterFileEdit sends file_path at the top level.
 */
function editedFiles({ cwd, file_path: topLevel, tool_name: tool, tool_input: raw }) {
  const input = (typeof raw === "string" ? JSON.parse(raw) : raw) ?? {};
  const files = [topLevel, input.file_path, input.notebook_path, input.path];
  if (tool === "apply_patch") {
    const headers = /^\s*\*\*\* (?:(?:Add|Update|Delete) File|Move to): (.+?)\s*$/gm;
    for (const [, file] of String(input.command).matchAll(headers)) files.push(file);
  }
  const base = typeof cwd === "string" ? cwd : process.cwd();
  return files.filter((file) => typeof file === "string" && file).map((file) => ({ file, base }));
}

function reasonFor({ file, base }) {
  const reason = reasonToBlock(file);
  if (reason) return reason;
  try {
    return reasonToBlock(realpathSync(path.resolve(base, file))); // an innocent name may be a symlink
  } catch {
    return undefined; // The file doesn't exist yet.
  }
}

/** Cursor names its events in camelCase and has its own response format. */
function denial(event, message) {
  if (event === "preToolUse") return { permission: "deny", user_message: message, agent_message: message };
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: message,
    },
  };
}

let text = "";
for await (const chunk of process.stdin) text += chunk;

let input;
let files = [];
try {
  input = JSON.parse(text);
  files = editedFiles(input);
} catch {
  // Reported below.
}
if (files.length === 0) {
  // Exit code 1 lets the edit continue but shows a notice, so a gap in protection is visible.
  console.error("agent-workspace: could not tell which file this edit changes, so it was not checked");
  process.exit(1);
}

const blocked = files.flatMap((entry) => {
  const reason = reasonFor(entry);
  return reason ? [`${entry.file}: ${reason}`] : [];
});
if (blocked.length > 0) {
  const message = `agent-workspace blocked the edit to ${blocked.join(". Also ")}.`;
  console.log(JSON.stringify(denial(input.hook_event_name, message)));
}
