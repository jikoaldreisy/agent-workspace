---

name: plan-feature
description: Turns a feature idea into a concrete implementation plan based on the existing code, before any code is written. Use when asked to "plan this feature", "how should we build X?" or "break this down", or before a change that touches several files.
argument-hint: "<what you want to build>"
---

# Plan a feature

Produce a plan another developer could follow. Don't edit source files while this skill runs.

## 1. Pin down the goal

Restate the feature in one or two sentences: who needs it, and what they can do afterwards.

Ask the user only about things that change the plan and that the code can't answer. Ask them together, at most three, each with a suggested answer. For anything smaller, choose a sensible default and list it under assumptions.

## 2. Study the existing code

1. Find the closest existing feature and read it from entry point to tests. The new one should follow the same structure unless there is a reason not to.
2. List what can be reused: helpers, components, types, validation, error handling.
3. Search for everything that depends on the code you would change.
4. Note limits that apply: supported versions, public APIs, stored data, performance or memory budgets.
5. Find the commands that build, test and lint this part of the project.

## 3. Write the plan

- **Goal:** the restated feature, and what is out of scope
- **Approach:** the design in a short paragraph, naming the existing feature it follows; if you rejected a serious alternative, say why in one sentence
- **Changes:** a table of files to add or change, with the purpose of each
- **Steps:** ordered so the project builds and its tests pass after every step
- **Edge cases:** empty, invalid, repeated, simultaneous and unauthorised use, where they apply
- **Tests:** what to test and at which level, naming the test files
- **Risks:** migrations, breaking changes and how to undo them
- **Assumptions:** defaults you chose

Name real files and functions you have read. Mark new ones as new.

## 4. Check it

Before showing the plan, confirm that:

- Every step says what to do, not only what to consider
- Each requirement maps to a step and a test
- Nothing was added that the user didn't ask for

Then ask whether to start with step 1.
