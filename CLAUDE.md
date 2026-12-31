# agent-workspace

A Node 20+ TypeScript CLI that installs AI agent setups into other people's projects. `packs/` holds the content, and `src/adapters/` writes it in each tool's format. [CONTRIBUTING.md](CONTRIBUTING.md) has the steps for adding an agent, skill, pack or adapter.

## Commands

- `npm run check`: lint, typecheck, tests and pack validator. Run it before you call a change done.
- `npm run lint:fix`: fix formatting. Biome also formats Markdown.
- `npm test`: compiles to `build-test/` and runs every `test/*.test.ts`. To run one file after that: `node --test build-test/test/merge.test.js`
- `node scripts/verify-deny-rules.mjs`: tests protection with the real Claude Code CLI. It uses the user's account, so ask first.

## Rules the code must keep

- Only `src/apply.ts` writes to the target project. Everything else computes a plan first, so an error leaves the project untouched.
- Paths in the target go through `src/safe-path.ts`, which refuses anything outside the project.
- Never replace an existing file without `--force`. Settings files are only ever added to, even with `--force`.
- A second `init` must change nothing.
- Never open files that may hold secrets. Detection opens only `package.json`; other files count by name.
- If a tool can't express something, the adapter returns a warning.
- Everything must work on macOS, Linux and Windows: no shell syntax in hooks or scripts, and forward slashes in generated paths.

## Rules for packs

- Write neutral content: no tool names, tool-specific paths or call syntax.
- Descriptions say when to use the item, in words a developer would type.
- Check commands and formats against current docs, not memory.

## Things that surprise people

- The hook scripts in `packs/core/hooks/` are copied into users' projects. They can use only Node built-ins, must handle the input of all three tools, and must let the edit continue when they fail.
- `AGENTS.md` is shared by Codex and Cursor. One marker block records each tool's packs.
- `docs/PLAN.md` is the approved plan, kept as a record. Don't edit it.
- The package is private. Don't publish it to npm.
