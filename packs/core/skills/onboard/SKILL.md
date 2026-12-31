---

name: onboard
description: Explains this codebase to someone new, covering what it does, how it is laid out, how to run it and where to start. Use when asked to "explain this project", "give me a tour", "how does this repo work?" or "where do I start?".
argument-hint: "[area to focus on]"
---

# Explain this codebase to a new developer

Give a short, accurate tour based on the code as it is now. Don't create or change files.

If the user named an area, cover only the big picture in two sentences and spend the rest on that area.

## 1. Look around

1. Read the README, contributing guide, and CLAUDE.md or AGENTS.md.
2. List the top-level folders and read the build manifests: `package.json`, `Cargo.toml`, `CMakeLists.txt`, `platformio.ini` and similar.
3. Read the CI configuration. It shows the commands that really work.
4. Find the entry points: `main`, the server start-up, the route table, the CLI definition, the firmware main loop or tasks.
5. Follow one typical request, command or event from its entry point to its result, reading each file on the way.
6. Read one or two tests to see how the project tests itself.

Don't open `.env` files or keys. Use `.env.example` to learn which settings exist.

## 2. Write the tour

Use these sections and keep the whole answer to about one page:

- **What it is:** the purpose, and who or what uses it, in two or three sentences
- **How it fits together:** the main parts and how they talk to each other; add a small diagram only if there are more than three parts
- **Where things live:** a table of the five to ten folders that matter
- **Follow one path:** the flow you traced, step by step, with `path:line` links
- **Run it:** the commands to install, start and test, with the file each one came from
- **Conventions:** patterns a newcomer would otherwise get wrong, with an example of each
- **Good first files:** three files to read first, and why

## 3. Be honest about gaps

- Mark anything you inferred but didn't confirm.
- Say where the documentation and the code disagree.
- If you didn't run the setup commands, say so.

Finish by offering two or three specific areas to go deeper on.
