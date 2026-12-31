// Installed by agent-workspace. Runs before Claude edits a file and blocks changes to
// env files, private keys and lockfiles. The deny rules in .claude/settings.json are the
// main protection; this hook adds a clear reason and catches unusual .env names.
// Neither one fully stops changes made through shell commands.
import { realpathSync } from "node:fs";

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

let input = "";
for await (const chunk of process.stdin) input += chunk;

let file;
try {
  const { tool_input: toolInput } = JSON.parse(input);
  file = toolInput?.file_path ?? toolInput?.notebook_path;
} catch {
  // A non-blocking failure: Claude Code shows a notice and the deny rules still apply.
  console.error("agent-workspace: could not read the hook input");
  process.exit(1);
}

if (typeof file === "string") {
  let reason = reasonToBlock(file);
  if (!reason) {
    try {
      reason = reasonToBlock(realpathSync(file)); // an innocent name may be a symlink
    } catch {
      // The file doesn't exist yet.
    }
  }
  if (reason) {
    const message = `agent-workspace blocked the edit to ${file}: ${reason}.`;
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: message,
        },
      }),
    );
  }
}
