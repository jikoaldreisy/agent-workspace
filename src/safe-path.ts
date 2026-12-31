import { lstatSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { UserError } from "./errors.js";

function isMissing(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "ENOTDIR";
}

export function isInside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return (
    relative === "" ||
    (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  );
}

/**
 * Resolve a project-relative path to the real location it would be written to.
 * Throws when the path, or any symlink along it, leads outside the project.
 */
export function resolveInside(root: string, relativePath: string): string {
  const refuse = (why: string) =>
    new UserError(`Refusing to touch "${relativePath}": ${why}. Nothing was written.`);

  if (path.isAbsolute(relativePath) || path.win32.isAbsolute(relativePath)) {
    throw refuse("it is an absolute path");
  }
  const realRoot = realpathSync(root);
  const segments = relativePath.split(/[\\/]/).filter((part) => part !== "" && part !== ".");
  if (segments.length === 0 || segments.includes("..")) {
    throw refuse("it does not name a file inside the project");
  }

  let current = realRoot;
  for (const [index, segment] of segments.entries()) {
    const next = path.join(current, segment);
    let isLink: boolean;
    try {
      isLink = lstatSync(next).isSymbolicLink();
    } catch (error) {
      if (isMissing(error)) return path.join(current, ...segments.slice(index));
      throw error;
    }
    if (isLink) {
      try {
        current = realpathSync(next);
      } catch {
        throw refuse("it goes through a broken symlink");
      }
      if (!isInside(realRoot, current)) {
        throw refuse("it goes through a symlink that leads outside the project");
      }
    } else {
      current = next;
    }
  }
  return current;
}

/** Read a project file, or return undefined when it does not exist. */
export function readInside(root: string, relativePath: string): string | undefined {
  const target = resolveInside(root, relativePath);
  try {
    return readFileSync(target, "utf8");
  } catch (error) {
    if (isMissing(error)) return undefined;
    if ((error as NodeJS.ErrnoException).code === "EISDIR") {
      throw new UserError(`"${relativePath}" is a directory, but a file is needed there.`);
    }
    throw error;
  }
}
