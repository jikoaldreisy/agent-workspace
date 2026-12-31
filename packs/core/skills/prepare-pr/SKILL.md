---

name: prepare-pr
description: Gets the current branch ready for a pull request by checking the diff, running the project's checks, getting a review and drafting the title and description. Use when asked to "prepare a PR", "open a pull request", "write the PR description" or "is this ready to merge?".
argument-hint: "[base branch]"
---

# Prepare a pull request

## 1. See what will be in it

1. Run `git status`. If there are uncommitted changes, ask whether they belong in this pull request.
2. Find the base branch: the one the user named, or else the remote's default branch (`git remote show origin`).
3. Read the commits and the full diff against the point where the branch split off: `git log <base>..HEAD` and `git diff <base>...HEAD`.

If the current branch is the base branch, stop and suggest a branch name.

## 2. Clean up

Look through the diff for:

- Debug output, commented-out code, and TODOs that should be done now
- Files that don't belong: build output, editor settings, large binaries
- Secrets, tokens or private URLs. If you find one, stop and tell the user. Removing it in a new commit doesn't remove it from the history.
- Unrelated changes that should be a separate pull request

Fix the small things. Ask before removing anything that might be intended.

## 3. Run the checks

1. Read the CI configuration to see what must pass, and run the same commands locally.
2. Fix failures this branch caused, then run the checks again.
3. Check that new behaviour has tests, and that docs or the changelog are updated if the project keeps them.

## 4. Get a review

Give the diff and the list of changed files to the `code-reviewer` agent. If the project has a reviewer for the stack you changed, such as one ending in `-reviewer`, run that too. Check each finding against the code, fix the real ones, and repeat step 3 if you changed anything.

## 5. Write the description

Use the repository's pull request template if there is one (look in `.github/`). Otherwise:

- **Title:** what the change does, in the style of the recent commit history
- **Why:** the problem or need, with a link to the issue
- **What changed:** the main points, not a list of files
- **How it was tested:** the commands you ran and their results, and anything not tested
- **Notes for reviewers:** risky parts, migrations, follow-up work

Describe only what is in the diff.

## 6. Hand over

Show the user the title, the description, the check results and any open concerns. Commit, push or open the pull request only when they ask for it, and don't force-push.
