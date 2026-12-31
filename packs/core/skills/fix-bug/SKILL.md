---

name: fix-bug
description: Fixes a bug by first writing a test that fails because of it, then making the smallest change that turns the test green. Use when asked to "fix this bug", "this is broken", or when given an issue or error report to resolve.
argument-hint: "<bug description or issue number>"
kind: implementation
---

# Fix a bug, starting with a failing test

## 1. Understand the report

Write down what happens, what should happen, and the steps or input that trigger it. If the expected behaviour is unclear, check the docs and existing tests, then ask the user.

If given an issue number, read the issue with the project's own tool, such as `gh issue view <number>`.

## 2. Find the code

1. Search for the error text, route, command or label from the report.
2. Follow the code from there until you reach the place where the behaviour goes wrong.
3. If the cause still isn't clear, use the `debugger` agent and ask it to report the cause without changing files.

## 3. Write the failing test

1. Find the existing tests for this code. Use the same framework, folder and naming.
2. Write one test that describes the correct behaviour and uses the input from the report.
3. Run only that test. It must fail **because of the bug**, not because of a typo, a missing import or bad setup. Read the failure message to confirm it.

Don't change the code before you have seen this failure.

If the bug can't be tested automatically (hardware timing, a visual glitch, or a project with no tests), tell the user why, and write down exact manual steps that show the bug. Use those steps wherever this skill mentions the test. Don't add a test framework without asking.

## 4. Fix it

1. Make the smallest change that corrects the cause.
2. Run the new test and confirm it passes.
3. Search for the same mistake elsewhere. Fix copies that are clearly the same bug, and report uncertain ones.

Don't loosen the test to make it pass. Leave unrelated clean-up for another change.

## 5. Run the project's checks

1. Find the test, type check and lint commands in the project's manifests or CI configuration.
2. Run the tests for the affected area, then the full suite if it is practical.
3. Fix every failure your change caused, and run the checks again until they pass.
4. If a check already failed before your change, show that and leave it alone.

Then report the cause, the fix, the test you added, and the commands you ran with their results.
