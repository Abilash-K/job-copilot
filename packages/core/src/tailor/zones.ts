/**
 * Applying drafter edits to the master resume (spec 8.1 / 8.2).
 * Only text between `% <EDIT:name>` and `% </EDIT:name>` may change. Everything else (name, contact,
 * education, dates, employers, titles) is locked: an edit that would touch it is rejected, and the
 * result is re-checked so locked text is byte-identical to the master.
 */
import { validateZones } from "../resumeZones.js";

export interface ZoneEdit {
  zone: string;
  /** Exact LaTeX currently inside the zone (must occur exactly once in it). */
  old: string;
  /** Replacement LaTeX. Plain text with the same structure (\item lines etc.) as `old`. */
  new: string;
  reason: string;
  /** Verbatim quote from the master resume that supports the edit. */
  source_fact: string;
}

export interface Zone {
  name: string;
  /** Text between the marker lines (exclusive), including its line breaks. */
  content: string;
  /** Offsets of `content` inside the full .tex. */
  start: number;
  end: number;
}

const OPEN = /^[ \t]*%[ \t]*<EDIT:([a-z0-9_]+)>[ \t]*\r?$/gim;

/** Zones in document order. Throws if the markers are invalid (same rules as the Settings validator). */
export function extractZones(tex: string): Zone[] {
  const report = validateZones(tex, []);
  if (!report.ok) throw new Error(`Master resume zone markers are invalid: ${report.errors[0]}`);
  const zones: Zone[] = [];
  for (const m of tex.matchAll(OPEN)) {
    const name = m[1]!;
    const openEnd = m.index! + m[0].length + 1; // past the newline
    const close = new RegExp(`^[ \\t]*%[ \\t]*</EDIT:${name}>[ \\t]*\\r?$`, "im");
    const rest = tex.slice(openEnd);
    const c = close.exec(rest);
    if (!c) throw new Error(`zone ${name} is never closed`);
    zones.push({ name, content: rest.slice(0, c.index), start: openEnd, end: openEnd + c.index });
  }
  return zones;
}

/** The .tex with every zone's content blanked: what must never change. */
export function lockedSkeleton(tex: string): string {
  let out = "";
  let pos = 0;
  for (const z of extractZones(tex)) {
    out += tex.slice(pos, z.start) + `<<${z.name}>>`;
    pos = z.end;
  }
  return out + tex.slice(pos);
}

// Commands that could read/write files, run programs or redefine the document. Job text reaches the
// drafter, so a prompt-injected edit must never smuggle these in (we also compile without shell-escape).
const FORBIDDEN =
  /\\(?:input|include|includeonly|write|immediate|openout|openin|read|catcode|def|edef|gdef|xdef|let|newcommand|renewcommand|providecommand|DeclareRobustCommand|csname|usepackage|RequirePackage|documentclass|special|directlua|ShellEscape|loop|expandafter|makeatletter|begin\s*\{\s*document\s*\}|end\s*\{\s*document\s*\})/;

/**
 * Escape LaTeX specials the model forgot to escape. A bare special that the original text also uses
 * bare (`&` in a skills tabular, `$` in inline math, a `%` comment) is structure and is left alone.
 */
export function escapeLooseSpecials(s: string, original = ""): string {
  let out = s;
  for (const ch of ["%", "&", "#", "$", "_"]) {
    const bare = new RegExp(`(?<!\\\\)\\${ch}`, "g");
    if (!bare.test(original)) out = out.replace(bare, `\\${ch}`);
  }
  return out;
}

/** Escape arbitrary plain text for LaTeX (cover letter body, header values). */
export function escapeLatex(s: string): string {
  return s
    .replace(/\\/g, "\u0000")
    .replace(/([{}%&#$_])/g, "\\$1")
    .replace(/~/g, "\u0001")
    .replace(/\^/g, "\u0002")
    .split("\u0000")
    .join("\\textbackslash{}")
    .split("\u0001")
    .join("\\textasciitilde{}")
    .split("\u0002")
    .join("\\textasciicircum{}")
    .replace(/\u2013/g, "--")
    .replace(/\u2014/g, "---")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"');
}

function bracesBalanced(s: string): boolean {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\") {
      i++;
      continue;
    }
    if (s[i] === "{") depth++;
    else if (s[i] === "}" && --depth < 0) return false;
  }
  return depth === 0;
}

/** Validate + normalise the `new` text of an edit. Returns the cleaned LaTeX or why it was refused. */
export function sanitizeNew(
  raw: string,
  old = "",
): { ok: true; value: string } | { ok: false; why: string } {
  const value = escapeLooseSpecials(
    raw
      .replace(/\r\n/g, "\n")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/\u2014/g, "---")
      .replace(/\u2013/g, "--"),
    old,
  );
  if (FORBIDDEN.test(value)) return { ok: false, why: "uses a LaTeX command that is not allowed" };
  if (/<\/?EDIT:/i.test(value)) return { ok: false, why: "contains a zone marker" };
  if (!bracesBalanced(value)) return { ok: false, why: "has unbalanced braces" };
  return { ok: true, value };
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/** Find `needle` in `hay` exactly once; falls back to whitespace-insensitive matching. */
function locateOnce(hay: string, needle: string): { at: number; len: number } | "none" | "many" {
  if (!needle.trim()) return "none";
  const first = hay.indexOf(needle);
  if (first >= 0) {
    if (hay.indexOf(needle, first + 1) >= 0) return "many";
    return { at: first, len: needle.length };
  }
  const parts = squash(needle)
    .split(" ")
    .map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(parts.join("\\s+"), "g");
  const hits = [...hay.matchAll(re)];
  if (hits.length === 0) return "none";
  if (hits.length > 1) return "many";
  return { at: hits[0]!.index!, len: hits[0]![0].length };
}

export interface ApplyResult {
  tex: string;
  applied: ZoneEdit[];
  rejected: { edit: ZoneEdit; why: string }[];
}

/**
 * Apply edits in order. Each edit's `old` must be found exactly once inside its zone's *current* text.
 * Edits that can't be placed, target an unknown zone or carry forbidden LaTeX are rejected, not forced.
 */
export function applyZoneEdits(master: string, edits: ZoneEdit[]): ApplyResult {
  const zones = new Map(extractZones(master).map((z) => [z.name, z.content]));
  const applied: ZoneEdit[] = [];
  const rejected: ApplyResult["rejected"] = [];
  for (const e of edits) {
    const content = zones.get(e.zone);
    if (content === undefined) {
      rejected.push({
        edit: e,
        why: `zone "${e.zone}" does not exist (locked text can't be edited)`,
      });
      continue;
    }
    const clean = sanitizeNew(e.new, e.old);
    if (!clean.ok) {
      rejected.push({ edit: e, why: clean.why });
      continue;
    }
    const hit = locateOnce(content, e.old);
    if (hit === "none") {
      rejected.push({ edit: e, why: `"old" text not found in zone ${e.zone}` });
      continue;
    }
    if (hit === "many") {
      rejected.push({ edit: e, why: `"old" text is ambiguous in zone ${e.zone}` });
      continue;
    }
    zones.set(e.zone, content.slice(0, hit.at) + clean.value + content.slice(hit.at + hit.len));
    applied.push({ ...e, new: clean.value });
  }
  let out = "";
  let pos = 0;
  for (const z of extractZones(master)) {
    let body = zones.get(z.name)!;
    if (body && !body.endsWith("\n")) body += "\n";
    out += master.slice(pos, z.start) + body;
    pos = z.end;
  }
  out += master.slice(pos);
  if (lockedSkeleton(out) !== lockedSkeleton(master))
    throw new Error("internal: an edit changed locked text"); // defence in depth; unreachable by construction
  return { tex: out, applied, rejected };
}

/** Zone contents as a readable block for prompts. */
export function zonesForPrompt(tex: string): string {
  return extractZones(tex)
    .map((z) => `<zone name="${z.name}">\n${z.content.replace(/\n$/, "")}\n</zone>`)
    .join("\n\n");
}

/** Header values (`\name{}`, `\address{}`) from the master resume, for the cover letter. */
export function resumeHeader(tex: string): { name: string; addresses: string[] } {
  const body = tex.split(/\\begin\{document\}/)[0] ?? tex;
  const arg = (m: RegExpMatchArray) => m[1]!.trim();
  const name = body.match(/\\name\{((?:[^{}]|\{[^{}]*\})*)\}/);
  const addresses = [...body.matchAll(/\\address\{((?:[^{}]|\{[^{}]*\})*)\}/g)].map(arg);
  return { name: name ? arg(name) : "", addresses };
}
