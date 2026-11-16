import { SourceError } from "../index.js";

export type Json = Record<string, unknown>;

export function isRecord(v: unknown): v is Json {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function str(v: unknown): string | undefined {
  if (typeof v === "string") {
    const t = v.trim();
    return t ? t : undefined;
  }
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return undefined;
}

export function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

export function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

export function expectArray(v: unknown, what: string): unknown[] {
  if (!Array.isArray(v)) throw new SourceError("bad_response", `Unexpected ${what} shape`);
  return v;
}

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Single-pass HTML entity decode (Greenhouse double-escapes its `content` HTML). */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n =
        code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1));
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return NAMED[code.toLowerCase()] ?? m;
  });
}

/** Any date-ish value (ISO string, epoch ms) → YYYY-MM-DD, or undefined. */
export function isoDate(v: unknown): string | undefined {
  if (typeof v === "number" && Number.isFinite(v)) {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
  }
  const s = str(v);
  if (!s) return undefined;
  // Keep the calendar date as published (don't shift through UTC).
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
}

let regionNames: Intl.DisplayNames | null | undefined;
/** ISO 3166 alpha-2 → English country name ("in" → "India"); falls back to the input. */
export function countryName(code: string | undefined): string | undefined {
  if (!code) return undefined;
  if (!/^[a-z]{2}$/i.test(code)) return code;
  if (regionNames === undefined) {
    try {
      regionNames = new Intl.DisplayNames(["en"], { type: "region" });
    } catch {
      regionNames = null;
    }
  }
  try {
    return regionNames?.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** Lower-cased, de-duplicated join used as the location filter's haystack. */
export function locationHaystack(parts: Array<string | undefined | null>): string {
  const seen = new Set<string>();
  for (const p of parts) {
    const t = p?.trim().toLowerCase();
    if (t) seen.add(t);
  }
  return [...seen].join(" | ");
}

/** Remote/hybrid hints in free-text location strings (Greenhouse has no structured field). */
export function workModeFromText(text: string): "remote" | "hybrid" | undefined {
  if (/\bremote\b|work from home|\bwfh\b/i.test(text)) return "remote";
  if (/\bhybrid\b/i.test(text)) return "hybrid";
  return undefined;
}

export function joinLocations(parts: Array<string | undefined>): string | undefined {
  const uniq = [...new Set(parts.filter((p): p is string => !!p))];
  return uniq.length ? uniq.join("; ") : undefined;
}
