export type Severity = "error" | "warning";

export interface Finding {
  severity: Severity;
  file: string;
  line: number;
  column: number;
  path: string;
  code: string;
  message: string;
}

export const CODES = {
  BAD_MODEL_EXT: "E_MODEL_EXT",       // 4.8
  FILE_MISSING: "E_FILE_MISSING",     // 4.6, 15.5
  VOICE_REF: "E_VOICE_REF",           // 4.6
  OUTSIDE_FOLDER: "E_PATH_ESCAPE",    // 5.9 / 61.4
  MISSING_ACTION: "E_ACTION_REF",     // 18.3
  BAD_ALIAS: "E_ALIAS_REF",           // 18.4
  MISSING_FACE: "E_FACE_REF",         // 18.5
  MISSING_PART: "E_PART_REF",         // 18.6
  BAD_GUARD: "E_GUARD",               // 18.7
  BAD_DECIDE: "E_DECIDE_REF",         // 18.7
  BAD_LITERAL: "E_GUARD_LITERAL",     // 18.7
  BAD_OP: "E_OP_TYPE",                // 18.8
  UNKNOWN_STATE: "E_STATE_REF",       // gap closure + ops
  MISSING_BARK: "E_BARK_REF",         // 9.5
  MISSING_SOUND: "E_SOUND_REF",       // 9.6
  LEAKED_KEY: "E_KEY_LEAK",           // 19.1
  TOO_BIG: "E_FILE_TOO_BIG",          // 19.2
  RESERVED_AFTER: "E_RESERVED_AFTER", // 11.15
  MANIFEST: "E_MANIFEST",             // 16.4
  SCHEMA: "E_SCHEMA",
  ENUM_LITERAL: "W_ENUM_LITERAL",     // 18.9
  NO_DEFAULT: "W_NO_DEFAULT",         // 18.10
  BIG_FILE: "W_FILE_BIG",             // 19.3
  UNLICENSED: "W_UNLICENSED",         // 19.4
  CLAIM_EVENT: "W_CLAIM_EVENT",       // 11.10
  STALE: "W_MANIFEST_STALE",          // 16.4
  JEV: "W_JEV",                       // 8.6
} as const;

/** `<severity> <file>:<line>:<column> <field path> <message>` (19.5). */
export function formatLine(f: Finding): string {
  return `${f.severity} ${f.file}:${f.line}:${f.column} ${f.path || "-"} ${f.message}`;
}

export function sortFindings(f: Finding[]): Finding[] {
  return [...f].sort((a, b) =>
    a.file.localeCompare(b.file) || a.line - b.line || a.path.localeCompare(b.path) || a.code.localeCompare(b.code));
}
