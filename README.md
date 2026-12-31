# agent-workspace

Set up AI coding agents in your project with one command: subagents, skills, hooks and project instructions. It works with Claude Code (the default), Codex and Cursor.

> **Status:** in development. See [docs/PLAN.md](docs/PLAN.md).

## Use it

You need Node.js 20+ and the agent tool you use. In your project folder:

```sh
npx github:jikoaldreisy/agent-workspace init
```

Add `--agent codex` or `--agent cursor` for those tools. You can run it once per tool in the same project.

npm 12 blocks installs from GitHub by default. There, use `npx --allow-git=all github:jikoaldreisy/agent-workspace init`.

| Command      | What it does                                              |
| ------------ | --------------------------------------------------------- |
| `init`       | Detects your stack, asks you to confirm, and installs     |
| `add <pack>` | Adds a pack later                                         |
| `list`       | Shows packs, agents and skills                            |
| `doctor`     | Checks the agent tool, installed files and required tools |

Options: `--agent`, `--stack <a,b>`, `--dry-run`, `--yes`, `--force`, `--workspaces`. Existing files are never replaced without `--force`, and your own settings and CLAUDE.md or AGENTS.md text are kept.

## What you get

| Pack          | Agents                                     | Skills                                                 |
| ------------- | ------------------------------------------ | ------------------------------------------------------ |
| core (always) | `code-reviewer`, `test-runner`, `debugger` | `/onboard`, `/plan-feature`, `/fix-bug`, `/prepare-pr` |
| react         | `react-reviewer`                           | `/react-component`                                     |
| nestjs        | `nest-reviewer`                            | `/nest-endpoint`, `/db-migration`                      |
| embedded-c    | `firmware-reviewer`                        | `/new-driver`, `/flash-device`                         |
| rust          | `rust-reviewer`                            | `/rust-module`                                         |

Only you can start `/db-migration` and `/flash-device`. Both confirm the target before touching it. In Codex, start skills with `$` instead of `/`.

## What differs between tools

|                        | Claude Code           | Codex                        | Cursor                     |
| ---------------------- | --------------------- | ---------------------------- | -------------------------- |
| Instructions           | `CLAUDE.md`           | `AGENTS.md`                  | `AGENTS.md`                |
| Agents                 | `.claude/agents/`     | `.codex/agents/`             | `.cursor/agents/`          |
| Skills                 | `.claude/skills/`     | `.agents/skills/`            | `.cursor/skills/`          |
| Reviewers read-only    | Enforced              | Only instructed              | Enforced (`readonly`)      |
| `test-runner` no edits | No edit tools         | Only instructed              | Only instructed            |
| File protection        | Deny rules and a hook | A hook, after you approve it | `.cursorignore` and a hook |

`init` prints a warning for each feature the tool lacks.

- **Codex:** open `/hooks` and approve the two hooks. Until you do, nothing blocks edits to protected files. For reviewers that can't edit, start Codex with `--sandbox read-only`.
- **Codex CLI 0.176+** chooses skills by name only. To let it read their descriptions, add this to `~/.codex/config.toml`:

  ```toml
  [features]
  omit_skill_descriptions = false
  ```

- **Cursor** also loads `.claude/` and `.agents/skills/`. If you set up several tools, skills appear more than once there.

## File protection and its limits

Agents are stopped from editing env files (except `.env.example`), private keys and lockfiles. A Node hook explains why and catches unusual `.env` names. Claude Code and Cursor have a second layer that needs no Node: deny rules in `.claude/settings.json`, and patterns in `.cursorignore`.

- **Start the tool in the folder where you ran `init`.** In Claude Code and Cursor, a session started in a subfolder has no protection. Codex loads the hook from any folder in the same Git repository.
- **In a monorepo, use `init --workspaces`** with Claude Code or Cursor to protect sessions started in a package folder too. It adds the settings to each folder that has a `package.json`, a `Cargo.toml` or a detected stack. Folders deeper inside a package are still not covered.
- None of this fully stops changes made through shell commands.
- Claude Code and Codex can still read these files. `.cursorignore` blocks reading too.
- Without Node.js on PATH the hook can't run and edits continue. Claude Code and Cursor keep their second layer; Codex has none.

## Develop

```sh
npm install
npm run check   # lint, typecheck, tests and pack validator
```

`node scripts/verify-deny-rules.mjs` tests the protection against the real Claude Code CLI, using your account.

## License

[MIT-0](LICENSE)
