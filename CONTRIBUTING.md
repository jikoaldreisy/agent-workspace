# Contributing

## Set up

You need Node.js 20 or newer.

```sh
npm install
npm run check
```

`npm run check` runs lint, typecheck, tests and the pack validator. CI runs the same on macOS, Linux and Windows with Node 20 and 24. `npm run lint:fix` fixes formatting.

To try your change in another project, build it and run it there. `--dry-run` writes nothing:

```sh
npm run build
cd /path/to/some/project
node /path/to/agent-workspace/dist/cli.js init --dry-run
```

## How it fits together

`packs/` is the only place content lives. An adapter in `src/adapters/` turns it into one tool's files. Pack files therefore use neutral fields, and must not name a tool's own commands, paths or settings.

## Add an agent

Create `packs/<pack>/agents/<name>.md`:

```markdown
---

name: query-reviewer
description: Reviews SQL for missing indexes and unsafe input, without editing. Use after changing a query, or when asked "why is this query slow?".
access: read-only
---

Review the queries named in the prompt.
```

- `name` matches the file name, in lowercase with hyphens, and is unique across all packs.
- `description` says when to use the agent, in words a developer would type. The tool uses it to choose the agent.
- `access` is `read-only`, `run` (also runs commands) or `edit` (also changes files). Agents whose name ends in `-reviewer` must be `read-only`. They can't run `git diff`, so tell the caller to pass the diff or file names.

## Add a skill

Create `packs/<pack>/skills/<name>/SKILL.md`:

```markdown
---

name: add-query
description: Adds a database query with tests, in the style of the existing ones. Use when asked to "add a query" or "fetch X from the database".
argument-hint: "<what to fetch>"
kind: implementation
---

# Add a query

## 1. Learn the project's conventions

## 2. Run the project's checks
```

- `kind: implementation` is for skills that change code. The last section must be headed "Run the project's checks", and must run them and fix failures.
- `user-only: true` stops the agent starting the skill itself. Use it for anything that touches a device, a database or another hard-to-undo target, and make the skill confirm the target first.
- `argument-hint` is optional.
- Keep SKILL.md under 150 lines. Put longer material in `references/` next to it and link to it.

## Write good content

- Give steps and checks someone could follow. Leave out role-play such as "you are a senior engineer".
- Find build and test commands in the project. Don't assume npm, a framework or a board.
- Check commands against current documentation before you write them down.

## Add a pack

1. Create `packs/<name>/pack.json` with a `title` and `description`. Optional fields:
   - `tools`: commands that `doctor` looks for, each with `command`, `why` and an optional `whenFile`
   - `protectedFiles`: file-name patterns that agents must not edit. Also teach `packs/core/hooks/protect-files.mjs` about them
2. Add at least one agent or skill. `instructions.md` is optional, and is loaded in every session, so keep it to a few lines.
3. For automatic detection, edit `src/detect.ts`: add the pack's name to `STACKS`, and its evidence to `PACKAGE_STACKS` (an npm dependency) or `FILE_STACKS` (a file name).
4. Add a small project to `test/fixtures/` and list it in `test/detect.test.ts` and `test/stacks.test.ts`.
5. Add the pack to the table in the README. A test checks this.

## Add a tool adapter

1. Read the tool's current docs for agents, skills, hooks and instruction files, and link them at the top of the adapter.
2. Create `src/adapters/<tool>.ts` that exports an `Adapter`. `src/adapters/types.ts` describes every field, and `src/adapters/cursor.ts` is a good example.
3. Add it to `ADAPTERS` in `src/adapters/index.ts`, and to the help text in `src/cli.ts`.
4. If the tool lacks a feature, return a warning from `render`. Never drop it silently.
5. If hooks get a different input or expect a different answer, extend `editedFiles` in both scripts in `packs/core/hooks/`, and `denial` in `protect-files.mjs`.
6. Extend `test/adapters.test.ts`. Run the registered hook command through a shell, the way the tool does.
7. Add a column to the comparison table in the README.

## Test against the real tools

Unit tests can't show that a tool accepts the files. For Claude Code, this script tries to edit protected files in temporary projects. It uses your account and doesn't run in CI:

```sh
npm run build && node scripts/verify-deny-rules.mjs
```

For Codex and Cursor, run `init` in a scratch project and check that the tool lists the agents, skills and hooks, and refuses to create `.env.weird`.

## Pull requests

Keep each one to a single topic. Say what you tested, and what you couldn't.
