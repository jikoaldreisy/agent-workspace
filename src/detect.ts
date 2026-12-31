import { type Dirent, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

export const STACKS = ["react", "nestjs", "embedded-c", "rust"] as const;
export type Stack = (typeof STACKS)[number];

export interface Detection {
  stack: Stack;
  /** Project-relative directory with forward slashes; "." is the project root. */
  dir: string;
  evidence: string;
}

export interface DetectionResult {
  detections: Detection[];
  /** Folders below the root that hold a package or stack of their own. */
  packageDirs: string[];
  warnings: string[];
}

/** Manifests that mark a folder as a package someone may start an agent in. */
const PACKAGE_FILES = new Set(["package.json", "Cargo.toml"]);
const MAX_DEPTH = 4;
const MAX_DIRS = 5000;
const SKIP_DIRS = new Set([
  "node_modules",
  "bower_components",
  "dist",
  "build",
  "out",
  "target",
  "coverage",
  "vendor",
  "third_party",
  "managed_components",
  "Pods",
  "venv",
  "__pycache__",
  "fixtures",
  "__fixtures__",
  "testdata",
]);

const PACKAGE_STACKS: ReadonlyArray<readonly [dependency: string, stack: Stack]> = [
  ["react", "react"],
  ["@nestjs/core", "nestjs"],
];
const FILE_STACKS: ReadonlyMap<string, Stack> = new Map([
  ["Cargo.toml", "rust"],
  ["CMakeLists.txt", "embedded-c"],
  ["platformio.ini", "embedded-c"],
  ["west.yml", "embedded-c"],
  ["sdkconfig", "embedded-c"],
  ["idf_component.yml", "embedded-c"],
]);
/** Stacks whose build files nest: a subdirectory is part of the project above it. */
const NESTED_STACKS: ReadonlySet<Stack> = new Set<Stack>(["embedded-c", "rust"]);

function skipDir(name: string): boolean {
  return name.startsWith(".") || name.startsWith("cmake-build-") || SKIP_DIRS.has(name);
}

function packageStacks(file: string): Array<readonly [string, Stack]> {
  const json: unknown = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  if (typeof json !== "object" || json === null) return [];
  const names = new Set<string>();
  for (const field of ["dependencies", "devDependencies", "peerDependencies"]) {
    const deps = (json as Record<string, unknown>)[field];
    if (typeof deps === "object" && deps !== null) {
      for (const name of Object.keys(deps)) names.add(name);
    }
  }
  return PACKAGE_STACKS.filter(([dependency]) => names.has(dependency));
}

/**
 * Find stacks by looking for known manifest files. Only package.json is opened;
 * every other file counts by name alone. Symlinks are not followed.
 */
export function detectStacks(root: string): DetectionResult {
  const detections: Detection[] = [];
  const warnings: string[] = [];
  const packageDirs = new Set<string>();
  const queue: Array<{ dir: string; depth: number }> = [{ dir: ".", depth: 0 }];

  for (let visited = 0; queue.length > 0; visited++) {
    if (visited >= MAX_DIRS) {
      warnings.push(`Stopped looking for stacks after ${MAX_DIRS} directories; use --stack.`);
      break;
    }
    const { dir, depth } = queue.shift() as { dir: string; depth: number };
    let entries: Dirent[];
    try {
      entries = readdirSync(path.join(root, dir), { withFileTypes: true });
    } catch {
      warnings.push(`Could not read ${dir}; skipped it.`);
      continue;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : 1));

    const found = new Map<Stack, string>();
    const add = (stack: Stack, evidence: string) => {
      if (!found.has(stack)) found.set(stack, evidence);
    };
    for (const entry of entries) {
      const relative = dir === "." ? entry.name : `${dir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (depth < MAX_DEPTH && !skipDir(entry.name)) queue.push({ dir: relative, depth: depth + 1 });
        continue;
      }
      if (!entry.isFile()) continue;
      if (PACKAGE_FILES.has(entry.name)) packageDirs.add(dir);
      const stack = FILE_STACKS.get(entry.name);
      if (stack) add(stack, relative);
      if (entry.name.endsWith(".ino")) add("embedded-c", relative);
      if (entry.name === "package.json") {
        try {
          for (const [dependency, match] of packageStacks(path.join(root, relative))) {
            add(match, `${relative} depends on ${dependency}`);
          }
        } catch {
          warnings.push(`${relative} is not valid JSON; ignored it.`);
        }
      }
    }

    for (const [stack, evidence] of found) {
      const covered =
        NESTED_STACKS.has(stack) &&
        detections.some(
          (seen) => seen.stack === stack && (seen.dir === "." || dir.startsWith(`${seen.dir}/`)),
        );
      if (!covered) detections.push({ stack, dir, evidence });
    }
  }

  detections.sort(
    (a, b) =>
      STACKS.indexOf(a.stack) - STACKS.indexOf(b.stack) || (a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : 0),
  );
  for (const { dir } of detections) packageDirs.add(dir);
  packageDirs.delete(".");
  return { detections, packageDirs: [...packageDirs].sort(), warnings };
}
