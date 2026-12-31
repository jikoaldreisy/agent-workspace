import assert from "node:assert/strict";
import { test } from "node:test";
import { ADAPTERS } from "../src/adapters/index.js";
import { availablePacks, loadPack } from "../src/packs.js";
import { brokenReferences } from "../src/validate.js";
import { REPO, read, run } from "./helpers.js";

const readme = read(REPO, "README.md");

test("the README lists every pack, agent and skill", () => {
  for (const name of availablePacks()) {
    const pack = loadPack(name);
    const row = readme.split("\n").find((line) => line.startsWith(`| ${name} `)) ?? "";
    for (const agent of pack.agents) assert.ok(row.includes(`\`${agent.name}\``), agent.name);
    for (const skill of pack.skills) assert.ok(row.includes(`\`/${skill.name}\``), skill.name);
  }
});

test("the README and --help cover every tool and option", () => {
  const help = run(REPO, ["--help"]).out;
  for (const { id, title } of ADAPTERS) {
    assert.ok(help.includes(id) && readme.includes(title), id);
  }
  for (const [option] of help.matchAll(/--[a-z-]+/g)) {
    if (!["--help", "--version"].includes(option)) assert.ok(readme.includes(`\`${option}`), option);
  }
});

test("links between the documents work", () => {
  for (const file of ["README.md", "CONTRIBUTING.md", "CLAUDE.md"]) {
    assert.deepEqual(brokenReferences(read(REPO, file), REPO), [], file);
  }
});
