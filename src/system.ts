import { spawnSync } from "node:child_process";
import { accessSync, constants, statSync } from "node:fs";
import path from "node:path";

/** Locate a command on PATH without running anything. */
export function findCommand(command: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const windows = process.platform === "win32";
  const pathValue = env.PATH ?? env.Path ?? "";
  const extensions = windows ? (env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";").filter(Boolean) : [""];
  for (const dir of pathValue.split(path.delimiter).filter(Boolean)) {
    for (const extension of extensions) {
      const file = path.join(dir, command + extension);
      try {
        accessSync(file, windows ? constants.F_OK : constants.X_OK);
        if (statSync(file).isFile()) return file;
      } catch {
        // Not here; keep looking.
      }
    }
  }
  return undefined;
}

/** First line of `<command> --version`, or undefined when it can't be run. */
export function commandVersion(file: string): string | undefined {
  // .cmd and .bat shims only run through a shell; the path is quoted and takes no user input.
  const shim = process.platform === "win32" && /\.(cmd|bat)$/i.test(file);
  const result = shim
    ? spawnSync(`"${file}" --version`, { shell: true, encoding: "utf8", timeout: 15_000 })
    : spawnSync(file, ["--version"], { encoding: "utf8", timeout: 15_000 });
  if (result.status !== 0) return undefined;
  return result.stdout.trim().split("\n")[0];
}
