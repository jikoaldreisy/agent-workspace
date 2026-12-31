import type { Detection } from "../detect.js";
import type { SettingsAdditions } from "../merge/settings.js";
import type { Pack } from "../packs.js";

export interface OutputFile {
  /** Project-relative, forward slashes. */
  path: string;
  content: string;
}

export interface AdapterOutput {
  /** Files owned by agent-workspace. */
  files: OutputFile[];
  /** Entries to merge into a settings file the user may already have. */
  settings?: { path: string; additions: SettingsAdditions };
  instructions: {
    /** Candidate files in order of preference; the first is created if none exists. */
    paths: string[];
    /** When creating the file, import each of these that exists. */
    importIfPresent: string[];
    content: string;
  };
  /** Features the target tool cannot express. */
  warnings: string[];
}

export interface Adapter {
  id: string;
  title: string;
  command: string;
  installUrl: string;
  instructionPaths: string[];
  render(packs: Pack[], detections: Detection[]): AdapterOutput;
  /** Settings that protect sessions started in a package folder instead of the root. */
  packageSettings(packs: Pack[], dir: string): { path: string; additions: SettingsAdditions };
}
