import type { SettingsAdditions } from "../merge/settings.js";
import type { Pack } from "../packs.js";

export interface OutputFile {
  /** Project-relative, forward slashes. */
  path: string;
  content: string;
}

/** Entries to add to a file the user may already have. Nothing in that file is changed or removed. */
export type Merge =
  | { kind: "settings"; path: string; additions: SettingsAdditions }
  | { kind: "ignore"; path: string; patterns: string[] };

export interface AdapterOutput {
  /** Files owned by agent-workspace. */
  files: OutputFile[];
  merges: Merge[];
  /** Features the target tool cannot express. */
  warnings: string[];
}

export interface Adapter {
  id: string;
  title: string;
  /** Commands that prove the tool is installed. */
  commands: string[];
  /** False when the tool is usually a desktop app, so a missing command is only a warning. */
  needsCommand: boolean;
  installUrl: string;

  /** Candidate instruction files in order of preference; the first is created if none exists. */
  instructionPaths: string[];
  /** Key in the marker comment that records this tool's packs. Unique per instruction file. */
  markerKey: string;
  /** When creating the instruction file, import each of these that has content of its own. */
  importIfPresent: string[];
  /** How the instructions name a skill. */
  skillCall(name: string): string;
  /** Tool-specific notes for the instructions block. */
  notes: string[];
  /** Project files that change how the tool behaves, and what to tell the user about them. */
  warnIfPresent: Array<{ path: string; message: string }>;
  /** Printed after a successful init. */
  nextSteps: string[];
  /** What stops working when Node.js is missing, for doctor. */
  nodeMissing: string;
  /** Where the tool keeps its files, for doctor. */
  agentsDir: string;
  skillsDir: string;
  /** Settings files that can turn hooks off with a top-level `disableAllHooks`. */
  hookSwitchFiles: string[];

  render(packs: Pack[]): AdapterOutput;
  /**
   * Files that protect sessions started in a package folder instead of the root.
   * Absent when the tool already finds the root's configuration from there.
   */
  workspaces?: { files: string; merges(packs: Pack[], dir: string): Merge[] };
}
