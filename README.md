# agent-workspace

Set up AI coding agents in your project with one command: subagents, skills, hooks and project instructions. It works with Claude Code (the default), Codex and Cursor.

## Quick start

You need [Node.js 20+](https://nodejs.org) and one of these tools, installed and signed in: [Claude Code](https://code.claude.com/docs/en/setup), [Codex](https://learn.chatgpt.com/docs/codex/cli) or [Cursor](https://cursor.com/downloads).

**1. Preview.** In your project folder, see what would be added. This writes nothing:

```sh
npx github:jikoaldreisy/agent-workspace init --dry-run
```

For Codex or Cursor, add `--agent codex` or `--agent cursor` to every command here.

**2. Install.** It shows the stacks it found and asks before writing:

```sh
npx github:jikoaldreisy/agent-workspace init
```

**3. Check.** This reports missing tools and files:

```sh
npx github:jikoaldreisy/agent-workspace doctor
```

**4. Start your agent in the same folder** and accept its trust prompt. In Codex, also open `/hooks` and approve the two hooks.

**5. Try a prompt** from the list below. When you're happy with the result, commit the new files so your team gets them too.

> **npm 12** blocks installs from GitHub by default. There, use `npx --allow-git=all github:jikoaldreisy/agent-workspace init`.

## Prompts to try first

| Type this                                                    | What happens                                                  |
| ------------------------------------------------------------ | ------------------------------------------------------------- |
| `/onboard`                                                   | Explains what the project does, how to run it, where to start |
| `/plan-feature let users export their data as CSV`           | Writes a plan based on your code, before any code is written  |
| `/fix-bug the total is wrong when the cart is empty`         | Writes a failing test first, then makes the smallest fix      |
| `Run the tests with the test-runner agent`                   | Runs your project's own test command and reports what matters |
| `Review my uncommitted changes with the code-reviewer agent` | Lists bugs and missing tests, without editing                 |
| `/prepare-pr`                                                | Runs the checks, gets a review and drafts the description     |

In Codex, type `$` instead of `/`, as in `$onboard`.

## Commands

| Command      | What it does                                              |
| ------------ | --------------------------------------------------------- |
| `init`       | Detects your stack, asks you to confirm, and installs     |
| `add <pack>` | Adds a pack later                                         |
| `list`       | Shows packs, agents and skills                            |
| `doctor`     | Checks the agent tool, installed files and required tools |

| Option                          | Effect                                                             |
| ------------------------------- | ------------------------------------------------------------------ |
| `--agent claude\|codex\|cursor` | Tool to set up. Run it once per tool to use several in one project |
| `--stack react,rust`            | Packs to install instead of the detected ones                      |
| `--dry-run`                     | Shows the changes without writing anything                         |
| `--yes`                         | Doesn't ask for confirmation                                       |
| `--force`                       | Replaces existing files that differ from the packaged ones         |
| `--workspaces`                  | Also protects sessions started in package folders (monorepos)      |

**Your files are safe.** An existing file is skipped unless you pass `--force`. Your own settings are kept, and in CLAUDE.md or AGENTS.md only the block between the `agent-workspace` markers changes. Running `init` twice changes nothing.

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

## Contribute

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to add an agent, skill, pack or tool.

## License

[MIT-0](LICENSE)
