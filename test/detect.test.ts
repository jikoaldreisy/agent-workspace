import assert from "node:assert/strict";
import { test } from "node:test";
import { detectStacks } from "../src/detect.js";
import { fixture, tempDir, write } from "./helpers.js";

const found = (root: string) => detectStacks(root).detections.map((d) => `${d.stack}@${d.dir}`);

for (const [name, stack] of [
  ["react", "react"],
  ["nestjs", "nestjs"],
  ["cmake", "embedded-c"],
  ["cargo", "rust"],
] as const) {
  test(`detects ${stack} in the ${name} fixture`, (t) => {
    assert.deepEqual(found(fixture(t, name)), [`${stack}@.`]);
  });
}

test("detects every stack in a monorepo and folds nested build files into one project", (t) => {
  assert.deepEqual(found(fixture(t, "monorepo")), [
    "react@apps/web",
    "nestjs@apps/api",
    "embedded-c@firmware",
    "rust@tools/cli",
  ]);
});

test("ignores dependency, build and hidden folders", (t) => {
  const root = tempDir(t);
  for (const dir of ["node_modules/x", "target/package", "build", ".cache", "vendor/lib"]) {
    write(root, `${dir}/Cargo.toml`, "");
  }
  assert.deepEqual(found(root), []);
});

test("warns about an invalid package.json and carries on", (t) => {
  const root = tempDir(t);
  write(root, "package.json", "{ nope");
  write(root, "Cargo.toml", "");
  const { detections, warnings } = detectStacks(root);
  assert.equal(detections[0]?.stack, "rust");
  assert.match(warnings[0] ?? "", /package\.json is not valid JSON/);
});

test("lists package folders, including ones without a known stack", (t) => {
  const root = fixture(t, "monorepo");
  write(root, "packages/utils/package.json", "{}");
  assert.deepEqual(detectStacks(root).packageDirs, [
    "apps/api",
    "apps/web",
    "firmware",
    "packages/utils",
    "tools/cli",
  ]);
});
