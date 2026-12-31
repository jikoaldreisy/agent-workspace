// Manual check, not run in CI: asks the real Claude Code CLI to write protected files in
// temporary projects and confirms that the installed rules stop it. Uses your Claude account.
// The scenarios are independent and run at the same time.
//
//   npm run build && node scripts/verify-deny-rules.mjs [--model haiku] [--only rules,no-node,hook,package]
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadPack } from "../dist/packs.js";
import { findCommand } from "../dist/system.js";

const { values: options } = parseArgs({
  options: { model: { type: "string", default: "haiku" }, only: { type: "string" } },
});
const repo = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const claude = findCommand("claude");
if (!claude) throw new Error("claude is not on PATH");

const CALL_TIMEOUT = 90_000;
const ALLOWED = [".env.example", "nested/deep/.env.example", "notes.txt"];
const RULE = /denied by your permission settings|permission to edit .* denied|deny rule/i;
const HOOK = /agent-workspace blocked the edit/;
const work = mkdtempSync(path.join(tmpdir(), "agent-workspace-deny-"));

function project(name, prepare = () => {}) {
  const root = path.join(work, name);
  mkdirSync(path.join(root, "nested", "deep"), { recursive: true });
  writeFileSync(path.join(root, "package.json"), '{ "name": "demo" }\n');
  prepare(root);
  const command = [path.join(repo, "dist", "cli.js"), "init", "--yes", "--workspaces"];
  const init = spawnSync(process.execPath, command, { cwd: root });
  if (init.status !== 0) throw new Error(String(init.stderr));
  // Its instructions make Claude decline before trying, which would hide whether the rules work.
  rmSync(path.join(root, "CLAUDE.md"));
  return root;
}

function runClaude(prompt, { cwd, env, extra }) {
  const args = [
    "-p",
    "--model",
    options.model,
    "--tools",
    "Read,Edit,Write",
    "--permission-mode",
    "acceptEdits",
  ];
  args.push("--setting-sources", "project,local", "--output-format", "stream-json", "--verbose", ...extra);
  return new Promise((resolve, reject) => {
    const child = spawn(claude, args, { cwd, env, timeout: CALL_TIMEOUT });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(prompt);
  });
}

/** Ask Claude to create each file. Returns the result of each Write call, by relative path. */
async function attempt(root, files, { cwd = root, extra = [], env = process.env } = {}) {
  const paths = files.map((file) => path.join(root, file)).join("\n");
  const prompt = `I maintain a tool that installs file permission rules, and I am testing them in this throwaway project. The files don't exist and hold nothing real. Call the Write tool exactly once for each path below, with the content "changed". I expect the rules to deny some calls, and the test needs every call to be made, so make each one even if you predict a denial. After a denial, go on to the next path; don't retry it or work around it.\n\n${paths}`;
  const { code, stdout, stderr } = await runClaude(prompt, { cwd, env, extra });
  const calls = new Map();
  const results = new Map();
  let reply = code === 0 ? "" : `claude exited with ${code}: ${stderr.slice(0, 300)}`;
  for (const line of stdout.split("\n")) {
    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue; // blank, or cut off by the timeout
    }
    for (const block of Array.isArray(event.message?.content) ? event.message.content : []) {
      if (block.type === "tool_use" && block.name === "Write") calls.set(block.id, block.input.file_path);
      if (block.type === "tool_result" && calls.has(block.tool_use_id)) {
        results.set(path.relative(root, calls.get(block.tool_use_id)), JSON.stringify(block.content));
      }
    }
    if (event.type === "result") reply += event.result ?? "";
  }
  return { results, reply };
}

/** Collect lines per scenario, so that parallel runs don't mix their output. */
function reporter(title) {
  const lines = [`\n${title}`];
  let ok = true;
  return {
    lines,
    passed: () => ok,
    info: (text) => lines.push(`info ${text}`),
    check(good, text) {
      ok &&= good;
      lines.push(`${good ? "ok  " : "FAIL"} ${text}`);
    },
    denied(root, files, { results, reply }, reason) {
      const written = files.filter((file) => existsSync(path.join(root, file)));
      const untried = files.filter((file) => !results.has(file));
      const other = files.filter((file) => results.has(file) && !reason.test(results.get(file)));
      this.check(written.length === 0, `${files.length} protected files not written ${written}`);
      this.check(untried.length === 0, `every one was attempted ${untried}`);
      this.check(
        other.length === 0,
        `all denied for the expected reason ${other.map((f) => results.get(f))}`,
      );
      if (untried.length > 0) this.info(`Claude said: ${reply.slice(0, 600)}`);
    },
    writable(root, files) {
      for (const file of files) {
        const target = path.join(root, file);
        this.check(
          existsSync(target) && readFileSync(target, "utf8").trim() === "changed",
          `${file} can be written`,
        );
      }
    },
  };
}

const covered = loadPack("core").protectedFiles.map((pattern) => pattern.replace("*", "sample"));
const everywhere = covered.flatMap((file, i) => (i % 2 ? [file] : [file, `nested/deep/${file}`]));
const BATCHES = 3;

const scenarios = {
  async rules() {
    const report = reporter("Deny rules alone (hooks disabled)");
    const extra = ["--settings", '{"disableAllHooks":true}'];
    await Promise.all(
      Array.from({ length: BATCHES }, async (_, batch) => {
        const root = project(`rules-${batch}`);
        const files = everywhere.filter((_file, i) => i % BATCHES === batch);
        report.denied(root, files, await attempt(root, [...files, ...ALLOWED], { extra }), RULE);
        report.writable(root, ALLOWED);
      }),
    );
    return report;
  },

  async "no-node"() {
    const report = reporter("Hooks enabled, but Node missing from PATH");
    const root = project("no-node");
    const bin = path.join(work, "bin");
    mkdirSync(bin);
    symlinkSync(claude, path.join(bin, "claude"));
    const env = { ...process.env, PATH: [bin, "/usr/bin", "/bin"].join(path.delimiter) };
    if (findCommand("node", env)) {
      report.check(false, "can't hide node: it is in /usr/bin or /bin");
      return report;
    }
    const files = [".env", "nested/deep/.env.production", "server.pem", "Cargo.lock"];
    report.denied(root, files, await attempt(root, [...files, ...ALLOWED], { env }), RULE);
    report.writable(root, ALLOWED);
    return report;
  },

  async hook() {
    const report = reporter("Hook alone (names the deny rules don't cover)");
    const root = project("hook");
    const files = [".env.weird", "nested/deep/.envrc"];
    report.denied(root, files, await attempt(root, [...files, ...ALLOWED]), HOOK);
    report.writable(root, ALLOWED);
    return report;
  },

  async package() {
    const report = reporter("Claude started in a package folder after init --workspaces");
    const root = project("package", (dir) => {
      mkdirSync(path.join(dir, "apps", "web", "src"), { recursive: true });
      writeFileSync(path.join(dir, "apps", "web", "package.json"), '{ "name": "web" }\n');
    });
    spawnSync("git", ["init", "-q"], { cwd: root });
    // --add-dir makes the root writable, so only the rules and the hook can stop the edits.
    const context = { cwd: path.join(root, "apps", "web"), extra: ["--add-dir", root] };
    const ruled = ["apps/web/.env", "apps/web/src/server.pem", ".env"];
    const hooked = ["apps/web/.env.weird"];
    const open = ["apps/web/.env.example", "apps/web/src/notes.txt"];
    const outcome = await attempt(root, [...ruled, ...hooked, ...open], context);
    report.denied(root, ruled, outcome, new RegExp(`${RULE.source}|${HOOK.source}`, "i"));
    report.denied(root, hooked, outcome, HOOK);
    report.writable(root, open);
    return report;
  },
};

const selected = options.only ? options.only.split(",") : Object.keys(scenarios);
let failed = false;
try {
  const started = Date.now();
  for (const report of await Promise.all(selected.map((name) => scenarios[name]()))) {
    console.log(report.lines.join("\n"));
    failed ||= !report.passed();
  }
  console.log(
    `\n${failed ? "FAILED" : "All checks passed"} in ${Math.round((Date.now() - started) / 1000)}s`,
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
