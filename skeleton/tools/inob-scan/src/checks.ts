// Shared, pure check module (Requirements 4, 9, 18, 19, 96.5). Used by the Node CLI and @inob/scan/browser.
// No Node built-ins here.
import {
  parseGuard, handlersFor, type Ast, type Manifest, type ObjectConfig, isPersonaPath, EVENT_REF_RE, STATE_REF_RE,
} from "@inob/core";
import { CODES, type Finding, type Severity } from "./findings.js";

export interface FileEntry { path: string; size: number }

export const MB = 1024 * 1024;
export const ERROR_BYTES = 95 * MB;
export const WARN_BYTES = 25 * MB;

const SECRET_RE = /(sk-ant-[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9_-]{16,}|AIza[0-9A-Za-z_-]{20,}|nvapi-[A-Za-z0-9_-]{8,}|gsk_[A-Za-z0-9]{8,}|xi-[A-Za-z0-9]{16,}|hf_[A-Za-z0-9]{16,})/;
const RANDOM_KEY_RE = /^[A-Za-z0-9+/=_-]{32,}$/;

type Ctx = { cfg: ObjectConfig; man: Manifest; f: Finding[] };

const push = (c: Ctx, severity: Severity, path: string, code: string, message: string) =>
  c.f.push({ severity, file: "object.yaml", line: 0, column: 0, path, code, message });

export function runChecks(cfg: ObjectConfig, man: Manifest, files: FileEntry[]): Finding[] {
  const c: Ctx = { cfg, man, f: [] };
  checkModelAndFiles(c, files);
  checkBarksSounds(c);
  checkActionRefs(c);
  checkFaceAndPartRefs(c);
  checkGuardsAndOps(c);
  checkDefaultReply(c);
  checkSecrets(c);
  checkSizes(c, files);
  checkGapClosure(c);
  return c.f.sort((a, b) => a.path.localeCompare(b.path) || a.code.localeCompare(b.code));
}

// ---- entries ----
interface Entry { path: string; event?: string; e: Record<string, unknown> }

export function entriesOf(cfg: ObjectConfig): Entry[] {
  const out: Entry[] = [];
  for (const ev of Object.keys(cfg.on ?? {})) {
    const raw = cfg.on![ev];
    const list = handlersFor(cfg, ev);
    list.forEach((e, i) => out.push({ path: Array.isArray(raw) ? `on.${ev}.${i}` : `on.${ev}`, event: ev, e: e as Record<string, unknown> }));
  }
  (cfg.when ?? []).forEach((g, i) => out.push({ path: `when.${i}`, e: g as unknown as Record<string, unknown> }));
  return out;
}

// ---- 4.6 / 4.8 / 5.9 / 7.7: files ----
export function escapesFolder(rel: string): boolean {
  const p = rel.replace(/\\/g, "/");
  if (p.startsWith("/") || /^[A-Za-z]:/.test(p)) return true;
  let depth = 0;
  for (const seg of p.split("/")) {
    if (seg === "..") { if (--depth < 0) return true; } else if (seg && seg !== ".") depth++;
  }
  return false;
}
const norm = (p: string) => p.replace(/\\/g, "/").replace(/^\.\//, "");

function checkModelAndFiles(c: Ctx, files: FileEntry[]): void {
  const have = new Set(files.map((x) => norm(x.path)));
  const fileRef = (path: string, rel: string) => {
    if (escapesFolder(rel)) { push(c, "error", path, CODES.OUTSIDE_FOLDER, `${rel} resolves outside the object folder`); return; }
    if (!have.has(norm(rel))) push(c, "error", path, CODES.FILE_MISSING, `file ${rel} not found in the object folder`);
  };
  if (!/\.(glb|vrm|json)$/i.test(c.cfg.model)) {
    push(c, "error", "model", CODES.BAD_MODEL_EXT, `model must end in .glb, .vrm, or .json (got ${c.cfg.model})`);
  } else fileRef("model", c.cfg.model);
  if (isPersonaPath(c.cfg.persona)) fileRef("persona", c.cfg.persona.trim());
  for (const [name, rel] of Object.entries(c.cfg.sounds ?? {})) fileRef(`sounds.${name}`, rel);
  const wav = have.has("voice/ref.wav");
  const txt = have.has("voice/ref.txt");
  if (wav !== txt) push(c, "error", "voice", CODES.VOICE_REF, "voice/ref.wav and voice/ref.txt must be present together");
}

// ---- 9.5 / 9.6 ----
function checkBarksSounds(c: Ctx): void {
  const barks = c.cfg.barks ?? {};
  const sounds = c.cfg.sounds ?? {};
  const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
  for (const { path, e } of entriesOf(c.cfg)) {
    const play = e["play"] as { bark?: string; sound?: string } | undefined;
    if (play?.bark && !has(barks, play.bark)) push(c, "error", `${path}.play.bark`, CODES.MISSING_BARK, `bark "${play.bark}" is not defined in barks`);
    if (play?.sound && !has(sounds, play.sound)) push(c, "error", `${path}.play.sound`, CODES.MISSING_SOUND, `sound "${play.sound}" is not defined in sounds`);
  }
  (c.cfg.replies ?? []).forEach((r, i) => {
    if (r.sound && !has(sounds, r.sound)) push(c, "error", `replies.${i}.sound`, CODES.MISSING_SOUND, `sound "${r.sound}" is not defined in sounds`);
  });
}

// ---- 18.3 / 18.4 ----
function checkActionRefs(c: Ctx): void {
  const actions = new Set(c.man.actions.map((a) => a.name));
  const alias = c.cfg.alias ?? {};
  const ok = (n: string) => actions.has(n) || Object.prototype.hasOwnProperty.call(alias, n);
  const check = (path: string, n: string | undefined) => {
    if (n !== undefined && !ok(n)) {
      push(c, "error", path, CODES.MISSING_ACTION, `action "${n}" is not in the manifest (have: ${[...actions].sort().join(", ")}) or alias`);
    }
  };
  (c.cfg.ai?.actions ?? []).forEach((a, i) => check(`ai.actions.${i}`, a));
  check("ai.default_action", c.cfg.ai?.default_action);
  check("idle_action", c.cfg.idle_action);
  for (const { path, e } of entriesOf(c.cfg)) check(`${path}.play.action`, (e["play"] as { action?: string } | undefined)?.action);
  (c.cfg.replies ?? []).forEach((r, i) => check(`replies.${i}.action`, r.action));
  for (const [k, v] of Object.entries(alias)) {
    if (!actions.has(v)) push(c, "error", `alias.${k}`, CODES.BAD_ALIAS, `alias target "${v}" is not a manifest action`);
  }
}

// ---- 18.5 / 18.6 ----
function checkFaceAndPartRefs(c: Ctx): void {
  const faces = new Set(c.man.expressions);
  const parts = new Set(c.man.parts.map((p) => p.name));
  const face = (path: string, n: string | undefined) => {
    if (n !== undefined && !faces.has(n)) push(c, "error", path, CODES.MISSING_FACE, `expression "${n}" is not in the manifest`);
  };
  const part = (path: string, n: string | undefined) => {
    if (n !== undefined && !parts.has(n)) push(c, "error", path, CODES.MISSING_PART, `part "${n}" is not in the manifest`);
  };
  (c.cfg.ai?.expressions ?? []).forEach((x, i) => face(`ai.expressions.${i}`, x));
  (c.cfg.ai?.parts ?? []).forEach((x, i) => part(`ai.parts.${i}`, x));
  for (const { path, e } of entriesOf(c.cfg)) {
    const play = e["play"] as { face?: string; part?: string } | undefined;
    face(`${path}.play.face`, play?.face);
    part(`${path}.play.part`, play?.part);
  }
  (c.cfg.replies ?? []).forEach((r, i) => face(`replies.${i}.face`, r.face));
}

// ---- 18.7 / 18.8 / 18.9 ----
function checkGuardsAndOps(c: Ctx): void {
  for (const { path, e } of entriesOf(c.cfg)) {
    if (typeof e["if"] === "string") checkGuard(c, `${path}.if`, e["if"]);
    if (typeof e["cancel_if"] === "string") checkGuard(c, `${path}.cancel_if`, e["cancel_if"]);
    ((e["do"] as Record<string, unknown>[] | undefined) ?? []).forEach((op, i) => checkOp(c, `${path}.do.${i}`, op));
  }
}

function varName(id: string, cfg: ObjectConfig): string | undefined {
  const st = cfg.state ?? {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(st, k);
  if (has(id)) return id;
  if (id.startsWith("state.") && has(id.slice(6))) return id.slice(6);
  return undefined;
}
const isBareWord = (a: Ast, cfg: ObjectConfig) =>
  a.k === "ident" && !varName(a.v, cfg) && !/^(decide|event|state|others)\./.test(a.v);

export function checkGuard(c: Ctx, path: string, src: string): void {
  const p = parseGuard(src);
  if (!p.ok) {
    push(c, "error", path, CODES.BAD_GUARD, `guard "${src}": ${p.error.message} at position ${p.error.pos}${p.error.expected ? ` (expected ${p.error.expected})` : ""}`);
    return;
  }
  const decide = c.cfg.decide ?? {};
  const visit = (a: Ast): void => {
    switch (a.k) {
      case "ident":
        if (a.v.startsWith("decide.") && !Object.prototype.hasOwnProperty.call(decide, a.v.slice(7))) {
          push(c, "error", path, CODES.BAD_DECIDE, `${a.v}: question "${a.v.slice(7)}" is not in decide`);
        }
        if (STATE_REF_RE.test(a.v) && !varName(a.v, c.cfg)) push(c, "error", path, CODES.UNKNOWN_STATE, `${a.v} is not a declared state var`);
        return;
      case "list": a.items.forEach(visit); return;
      case "not": visit(a.e); return;
      case "and": case "or": case "in": visit(a.l); visit(a.r); return;
      case "cmp": {
        visit(a.l); visit(a.r);
        for (const [side, other] of [[a.l, a.r], [a.r, a.l]] as const) {
          if (side.k !== "ident") continue;
          const v = varName(side.v, c.cfg);
          if (!v) continue;
          const def = c.cfg.state![v]!;
          const lit = isBareWord(other, c.cfg) ? (other as { v: string }).v : other.k === "str" ? other.v : undefined;
          if (lit === undefined) continue;
          if ((def.type === "number" || def.type === "boolean") && isBareWord(other, c.cfg)) {
            push(c, "error", path, CODES.BAD_LITERAL, `bare word "${lit}" compared to ${def.type} state var ${v}`);
          } else if (def.type === "enum" && !def.values.includes(lit)) {
            push(c, "warning", path, CODES.ENUM_LITERAL, `"${lit}" is not a value of ${v} (${def.values.join(", ")})`);
          }
        }
        return;
      }
      default: return;
    }
  };
  visit(p.ast);
}

function checkOp(c: Ctx, path: string, op: Record<string, unknown>): void {
  const kind = ["set", "inc", "dec", "add", "remove", "toggle"].find((k) => k in op);
  if (!kind) return;
  const name = String(op[kind]);
  const def = Object.prototype.hasOwnProperty.call(c.cfg.state ?? {}, name) ? c.cfg.state![name] : undefined;
  if (!def) { push(c, "error", `${path}.${kind}`, CODES.UNKNOWN_STATE, `state var "${name}" is not declared`); return; }
  const bad = (msg: string) => push(c, "error", `${path}.${kind}`, CODES.BAD_OP, msg);
  if ((kind === "inc" || kind === "dec") && def.type !== "number") bad(`${kind} needs a number state var; ${name} is ${def.type}`);
  if ((kind === "add" || kind === "remove") && def.type !== "set") bad(`${kind} needs a set state var; ${name} is ${def.type}`);
  if (kind === "toggle" && def.type !== "boolean") bad(`toggle needs a boolean state var; ${name} is ${def.type}`);
  if (kind === "set") {
    const to = op["to"];
    const ref = typeof to === "string" && EVENT_REF_RE.test(to);
    if (def.type === "set") bad(`set cannot write a set var (${name}); use add/remove`);
    if (!ref && def.type === "enum" && !def.values.includes(String(to))) bad(`set ${name} to "${String(to)}" which is not one of ${def.values.join(", ")}`);
    if (!ref && def.type === "number" && typeof to !== "number") bad(`set ${name} needs a number, got "${String(to)}"`);
    if (!ref && def.type === "boolean" && typeof to !== "boolean") bad(`set ${name} needs true or false, got "${String(to)}"`);
  }
}

// ---- 18.10 ----
function checkDefaultReply(c: Ctx): void {
  const hasDefault = (c.cfg.replies ?? []).some((r) => "default" in r.when);
  const hasIdle = !!c.cfg.barks?.["idle"]?.length;
  if (!hasDefault && !hasIdle) {
    push(c, "warning", "replies", CODES.NO_DEFAULT, "no { default: true } reply and no barks.idle: the built-in line \"Hmm.\" is the last fallback");
  }
}

// ---- 19.1 ----
function checkSecrets(c: Ctx): void {
  const walk = (v: unknown, path: string, key: string): void => {
    if (typeof v === "string") {
      if (SECRET_RE.test(v) || (/(^|_)(key|url_env|base_url_env)$/.test(key) && RANDOM_KEY_RE.test(v) && !/^[A-Z][A-Z0-9_]+$/.test(v))) {
        push(c, "error", path, CODES.LEAKED_KEY, "looks like a secret value: object.yaml must hold Key_Names only (env var names)");
      }
      return;
    }
    if (Array.isArray(v)) { v.forEach((x, i) => walk(x, path ? `${path}.${i}` : String(i), key)); return; }
    if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k, k);
  };
  walk(c.cfg, "", "");
}

/** Secret scan over raw YAML text (used when the schema rejects the file, so leaks are still caught). */
export function scanSecretsText(text: string): Finding[] {
  const out: Finding[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const m = SECRET_RE.exec(line);
    if (m) out.push({ severity: "error", file: "object.yaml", line: i + 1, column: m.index + 1, path: "", code: CODES.LEAKED_KEY, message: "looks like a secret value: object.yaml must hold Key_Names only (env var names)" });
  });
  return out;
}

// ---- 19.2 / 19.3 ----
function checkSizes(c: Ctx, files: FileEntry[]): void {
  for (const file of files) {
    const mb = (file.size / MB).toFixed(1);
    if (file.size > ERROR_BYTES) push(c, "error", "", CODES.TOO_BIG, `${file.path} is ${mb} MB: over 95 MB (GitHub rejects files over 100 MB)`);
    else if (file.size > WARN_BYTES) push(c, "warning", "", CODES.BIG_FILE, `${file.path} is ${mb} MB (over 25 MB)`);
  }
}

// ---- gap closure: 11.10, 11.15, state refs in emits ----
function checkGapClosure(c: Ctx): void {
  if (c.cfg.on && Object.prototype.hasOwnProperty.call(c.cfg.on, "after")) {
    push(c, "error", "on.after", CODES.RESERVED_AFTER, "`after` is reserved for Delayed_Entries and cannot have a handler");
  }
  for (const { path, event, e } of entriesOf(c.cfg)) {
    if (event && e["claim"] === true && event !== "text" && event !== "voice") {
      push(c, "warning", `${path}.claim`, CODES.CLAIM_EVENT, "claim only applies to on.text and on.voice handlers");
    }
    for (const em of (e["emit"] as unknown[] | undefined) ?? []) {
      if (!em || typeof em !== "object") continue;
      const { name, payload } = em as { name: string; payload?: Record<string, unknown> };
      for (const [k, v] of Object.entries(payload ?? {})) {
        if (typeof v === "string" && STATE_REF_RE.test(v) && !varName(v, c.cfg)) {
          push(c, "error", `${path}.emit`, CODES.UNKNOWN_STATE, `${name}.${k}: ${v} is not a declared state var`);
        }
      }
    }
  }
  if (c.cfg.decider === "jev") {
    push(c, "warning", "decider", CODES.JEV, "the Jev decider needs the proxy /decide route; this build falls back to the keyword decider");
  }
}
