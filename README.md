# agent-workspace

Set up AI coding agents in your project with one command: subagents, skills, hooks and project instructions. Claude Code is the default target.

> **Status:** in development. The core pack works with Claude Code. Packs for React, NestJS, C/C++ and Rust, and support for Codex and Cursor, come next. See [docs/PLAN.md](docs/PLAN.md).

## Use it

You need Node.js 20+ and [Claude Code](https://code.claude.com/docs/en/setup). In your project folder:

```sh
npx github:jikoaldreisy/agent-workspace init
```

npm 12 blocks installs from GitHub by default. There, use `npx --allow-git=all github:jikoaldreisy/agent-workspace init`.

| Command      | What it does                                               |
| ------------ | ---------------------------------------------------------- |
| `init`       | Detects your stack, asks you to confirm, and installs      |
| `add <pack>` | Adds a pack later                                          |
| `list`       | Shows packs, agents and skills                             |
| `doctor`     | Checks Claude Code, the installed files and required tools |

Options: `--agent`, `--stack <a,b>`, `--dry-run`, `--yes`, `--force`. Existing files are never replaced without `--force`, and your own settings and CLAUDE.md text are kept.

## File protection and its limits

Two layers stop Claude from editing env files (except `.env.example`), private keys and lockfiles: deny rules in `.claude/settings.json`, and a Node hook that explains why and catches unusual `.env` names.

- **Start Claude Code in the folder where you ran `init`.** In a session started in a subfolder, neither layer applies.
- Neither layer fully stops changes made through shell commands.
- They block editing, not reading.
- Without Node.js on PATH the hook can't run. Claude Code shows a `hook failed` notice, and only the deny rules protect files.

## Develop

```sh
npm install
npm run check   # lint, typecheck, tests and pack validator
```

`node scripts/verify-deny-rules.mjs` tests the protection against the real Claude Code CLI, using your account.

## License

[MIT-0](LICENSE)
