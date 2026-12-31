---

name: rust-module
description: Adds a Rust module, type or trait implementation that fits the crate's structure, error types and feature flags, with tests and docs. Use when asked to "add a module", "implement this in Rust", "write a struct or trait for X", or to split up a large file.
argument-hint: "<module name and purpose>"
kind: implementation
---

# Add a Rust module

## 1. Learn the crate's conventions

1. Read `Cargo.toml`: edition, `rust-version`, features, dependencies, lints. In a workspace, find the crate this belongs in, and read the workspace root too.
2. Read the crate root for `no_std`, `forbid(unsafe_code)`, public re-exports and lint attributes.
3. Open two similar modules. Note `foo.rs` or `foo/mod.rs`, visibility, the error type, builders, logging, and where tests live.
4. Search for an existing type or function that already does this, in the crate and its dependencies.

Use only language and library features available in the crate's `rust-version`.

## 2. Settle the interface

Write the public signatures first:

- Start private. Use `pub(crate)` until something outside the crate needs it.
- Take borrowed arguments (`&str`, `&[T]`) unless the function keeps the value.
- Use types to rule out invalid states: enums instead of flags, newtypes for IDs and units.
- Return `Result` with the crate's own error type for anything that can fail because of input or the environment. Keep panics for broken invariants, and document them.
- Use a trait only when there are two implementations or a real need to replace one in tests.

If this changes a published API, tell the user whether it is a breaking change.

## 3. Write it

- Add the module declaration, and a re-export if similar modules have one.
- Pass errors on with `?`, adding context the way the crate does.
- No `unwrap()` on anything that outside input can influence. Use `expect("why this can't fail")` for real invariants.
- Use `checked_`, `saturating_` or `wrapping_` arithmetic when values come from outside, and `try_from` instead of a narrowing `as`.
- Avoid `unsafe`. If you really need it, keep the block small, write a `// SAFETY:` comment covering each requirement, and tell the user.
- In async code, don't block, and don't hold a lock across `.await`.
- In a `no_std` crate, use `core` and `alloc`, and turn off default features on new dependencies.
- Ask before adding a dependency.

## 4. Document and test it

1. Write a `///` comment for each public item. Add `# Errors`, `# Panics` and `# Safety` sections where they apply.
2. Add a doc example for the main entry point if the crate has them.
3. Write unit tests where the crate keeps them: the normal case, boundaries, empty input, and each error variant.
4. Put new optional behaviour behind a feature only if the crate already works that way, and test with it on and off.

## 5. Run the project's checks

1. Find the exact commands in the CI configuration, `justfile`, `Makefile` or `xtask`. If there are none, use `cargo fmt --check`, `cargo clippy --all-targets` and `cargo test`.
2. Run them for the changed crate, then for the workspace. Include the feature combinations and the `no_std` target that CI builds.
3. Fix every failure and new warning this change caused, and don't silence them with `#[allow]`. Repeat until they pass.
4. If a check already failed before your change, or a target isn't installed, say so.

Report the new public items, any `unsafe` or new dependency, and the check results.
