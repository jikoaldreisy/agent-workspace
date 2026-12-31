# agent-workspace: implementation plan

## Context

Setting up AI coding agents in a project means hand-writing subagents, skills, hooks and instructions, and each tool uses a different format. `agent-workspace` does it with one command. Content lives once in `packs/`, and an adapter writes each tool's native format. Claude Code is the default target; Codex and Cursor follow in phase 3.

Starting state: the clone is empty (no commits, no remote refs), and the GitHub repo is public.

## Decisions made

| Topic | Decision |
|---|---|
| License | MIT-0, copyright line "jikoaldreisy" |
| Node for development | nvm in `~/.nvm` with Node 24 LTS, plus Node 20 for testing the minimum version |
| Git identity | This repo only: `jikoaldreisy` with the GitHub noreply address |
| File protection | Two layers: `permissions.deny` rules first, Node hook second (see below) |

## What the docs changed

Read on 2026-12-31.

1. **`npx github:…` fails by default on npm 12**, where `allow-git` defaults to `none`. Current LTS releases (Node 22, 24, 26) ship npm 10 or 11, where it is allowed. The README will give your exact command, plus `npx --allow-git=all github:jikoaldreisy/agent-workspace init` for npm 12. Only an npm release would remove this step.
2. **Creating a `CLAUDE.md` stops Claude Code reading an existing `AGENTS.md`** by default. If only `AGENTS.md` exists, the new `CLAUDE.md` will start with `@AGENTS.md`.
3. **Codex can't enforce read-only per agent.** `sandbox_mode` in an agent file doesn't override the parent session. The adapter will state read-only in the instructions and print a warning.
4. **Codex and Cursor both support hooks now**, so phase 3 will port the hooks instead of only warning. Codex users must trust them through `/hooks` first.
5. **The Codex and Cursor doc links redirect.** Cursor's go to `docs.grok.com`, which calls the product "Grok Build" but still documents `.cursor/` paths. I'll keep `--agent cursor` and re-read these docs at the start of phase 3.

## File tree

```
package.json  tsconfig.json  biome.json  LICENSE  README.md  CONTRIBUTING.md  CLAUDE.md
docs/PLAN.md
src/
  cli.ts                 argument parsing, exit codes
  commands/              init, add, list, doctor
  detect.ts              stack detection
  packs.ts               load and validate packs
  plan.ts                compute create / update / skip / unchanged
  apply.ts               the only module that writes to the target
  safe-path.ts           keeps writes inside the project, including through symlinks
  merge/                 settings.json merge, marker-block update
  adapters/              types.ts, claude.ts (phase 3: codex.ts, cursor.ts)
  validate.ts            shared by doctor and the repo validator
packs/
  core/                  pack.json, instructions.md, agents/, skills/, hooks/
  react/  nestjs/  embedded-c/  rust/          (phase 2)
scripts/                 validate-packs, verify-deny-rules
test/                    unit and end-to-end tests, fixtures/
.github/workflows/ci.yml                       (phase 4)
```

What `init` writes to a React project:

```
CLAUDE.md                                      marker block only
.claude/settings.json                          merged
.claude/agents/{code-reviewer,test-runner,debugger,react-reviewer}.md
.claude/skills/{onboard,plan-feature,fix-bug,prepare-pr,react-component}/SKILL.md
.claude/hooks/agent-workspace/{protect-files,format-file}.mjs
```

**Tooling:** one runtime dependency, `yaml`. Built-ins cover arguments, prompts and tests (`node:test`). Biome does linting. `prepare` runs `tsc`, so installing from GitHub builds the CLI. `"private": true` blocks accidental npm publishing.

## CLI behaviour

- **`init`**: detect stacks, show evidence for each, confirm, show planned changes, write, then print next steps.
- **`add <pack>`**: install one more pack. Installed packs are recorded in the marker comment, so later runs keep them.
- **`list`**: packs, agents and skills, marking what is installed.
- **`doctor`**: checks the agent CLI and its version, file validity, hook scripts, deny rules, `node` on PATH, and tools the installed packs need. Exits 1 on errors, 0 with warnings only.
- **Flags:** as you listed. `--dry-run` writes nothing. Without a terminal, `init` needs `--yes` or `--dry-run`. Bad usage exits 2.
- **`--agent codex|cursor`** exits with "not supported yet" until phase 3.
- **In phase 1**, stacks are detected, but the CLI says their packs aren't available yet.

**Detection** walks the project to a limited depth, skips dependency and build folders, and opens only known manifest files.

| Stack | Evidence |
|---|---|
| react | `react` in `package.json` |
| nestjs | `@nestjs/core` in `package.json` |
| embedded-c | `CMakeLists.txt`, `platformio.ini`, `west.yml`, `sdkconfig`, `*.ino` |
| rust | `Cargo.toml` |

In a monorepo, everything installs at the root, and the instructions block lists which directories use which stack.

## Safety rules

- An existing file that differs is reported as skipped; `--force` replaces it. Identical files are "unchanged".
- `settings.json` is only added to, even with `--force`. If it isn't valid JSON, `init` stops before writing anything.
- Only text between the `agent-workspace` markers is updated. Damaged or duplicate markers stop the run.
- All changes are computed before the first write. A path or symlink leading outside the project is refused.

## File protection

**Layer 1: deny rules** in `.claude/settings.json`. They need no Node. Under the current permissions docs, a bare name uses gitignore matching and applies at any depth, and `Edit(...)` covers every built-in file-editing tool.

- Env: `.env`, `.env.local`, `.env.*.local`, `.env.development`, `.env.staging`, `.env.production`, `.env.test`
- Keys: `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`, `*.ppk`, `id_rsa`, `id_dsa`, `id_ecdsa`, `id_ed25519`
- Lockfiles: npm, Yarn, pnpm, Bun, Deno, Cargo, Poetry, uv, Bundler, Composer, Conan

There is no `.env.*` rule, because it would block `.env.example` and no allow rule could undo that. I also won't use `!` exceptions, since they could weaken a user's own deny rules.

**Layer 2: Node hook** on `Edit|Write|NotebookEdit`. It gives a clear reason and catches any other `.env*` name except `.env.example`. It uses exec form (`node` plus arguments), which works on all three systems. If Node is missing, Claude Code shows a hook-failure notice and the edit continues to the deny rules.

**Limits to document**
- Neither layer fully stops changes made through shell commands. Package managers can still update lockfiles that way, which is intended.
- Deny rules cover the directory Claude was started in and below.
- These rules block editing, not reading. Blocking reads of `.env` is not in this plan.
- `doctor` is itself a Node program. It can report `node` missing from PATH or too old, but it can't run on a machine with no Node at all. The README and instructions block will therefore explain the hook-failure notice.

**Format hook** runs after edits, only when the project has a config for Prettier, Biome, rustfmt (`rustfmt.toml`) or clang-format (`.clang-format`). It formats only the changed file, uses the project's own install where there is one, and never blocks work if formatting fails.

## Content

Pack files use neutral fields that adapters translate:

| Neutral field | Claude Code | Codex | Cursor |
|---|---|---|---|
| read-only agent | `tools: Read, Grep, Glob` | instructions + warning | `readonly: true` |
| user-only skill | `disable-model-invocation: true` | `allow_implicit_invocation: false` | `disable-model-invocation: true` |
| instructions | `CLAUDE.md` | `AGENTS.md` | `AGENTS.md` |
| agents | `.claude/agents/*.md` | `.codex/agents/*.toml` | `.cursor/agents/*.md` |
| skills | `.claude/skills/` | `.agents/skills/` | `.cursor/skills/` |
| hooks | `.claude/settings.json` | `.codex/hooks.json` | `.cursor/hooks.json` |
| deny rules | `permissions.deny` | warning, unless the docs show an equivalent | same as Codex |

- Reviewers get no shell, so they can't run `git diff`. The main session passes them the diff or the changed file list, and their descriptions say so.
- `test-runner` can run commands but has no edit tools. `debugger` can do both.
- Agents, skills and writing rules are as in your brief. The validator enforces the 150-line limit.

## Phases

After you approve this plan:

1. **Setup:** install nvm and Node, set the git identity, and rename the unborn `master` branch to `main`.
2. **First commit on `main`:** short `README.md`, `.gitignore`, `docs/PLAN.md`. **I ask before pushing.**
3. **`phase-1-core`:** CLI, core pack, Claude adapter, tests, pack validator, LICENSE.
4. **`phase-2-stacks`:** the four stack packs and their fixtures.
5. **`phase-3-adapters`:** Codex and Cursor.
6. **`phase-4-docs-ci`:** full docs, and CI on macOS, Linux and Windows with Node 20 and 24.

Each phase ends with test results and a stop for your review. I push and open the PR only after you approve, and start the next phase only after you say it's merged. No merging, force-pushing or npm publishing.

## Verification

- **Automated:** detection, adapter output, dry run writing nothing, settings merge, second run changing nothing, existing-file protection, symlink escape, damaged markers. Hook scripts are tested with real JSON input, including Windows paths.
- **Validator:** frontmatter, duplicate names, broken file references, line limits, and reviewer tools staying read-only.
- **Deny rules, for real:** `scripts/verify-deny-rules` runs `claude -p` in a temporary project with hooks disabled. It checks that protected files at the root and in subfolders stay unchanged, and that `.env.example` can be edited. A second run keeps hooks on but hides Node. This uses a small amount of your Claude usage and won't run in CI.
- **End to end:** `init` on fresh React, NestJS, CMake and Cargo fixtures, showing you the resulting file tree.
- **After phase 1 is merged:** the `npx github:` command from a clean folder, on npm 11 and npm 12.

**Likely to remain unverified:** Codex and Cursor loading the generated files, since neither is installed here; flashing real hardware; and interactive Claude Code sessions on macOS and Windows, where CI covers only the CLI and hook scripts.

## Open questions

None block the start. Tell me if you want either default changed:

- Lockfile and key lists: add or remove names above.
- `.env.sample` and `.env.template` are blocked by the hook, because you named only `.env.example` as allowed.
