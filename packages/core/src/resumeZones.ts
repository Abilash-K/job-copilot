/** Editable-zone markers in the master resume (spec section 8.1). */
export const EXPECTED_ZONES = ["summary", "amazon_bullets", "intern_bullets", "skills"] as const;

export interface ZoneReport {
  ok: boolean;
  zones: { name: string; startLine: number; endLine: number }[];
  errors: string[];
  warnings: string[];
}

const OPEN = /^\s*%\s*<EDIT:([a-z0-9_]+)>\s*$/i;
const CLOSE = /^\s*%\s*<\/EDIT:([a-z0-9_]+)>\s*$/i;

export function validateZones(
  tex: string,
  expected: readonly string[] = EXPECTED_ZONES,
): ZoneReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const zones: ZoneReport["zones"] = [];
  let open: { name: string; line: number } | null = null;
  tex.split(/\r?\n/).forEach((text, i) => {
    const line = i + 1;
    const o = text.match(OPEN);
    const c = text.match(CLOSE);
    if (o) {
      if (open)
        errors.push(
          `Line ${line}: <EDIT:${o[1]}> opens inside <EDIT:${open.name}> (line ${open.line}); zones can't nest`,
        );
      else if (zones.some((z) => z.name === o[1]))
        errors.push(`Line ${line}: zone "${o[1]}" is defined twice`);
      open = { name: o[1]!, line };
    } else if (c) {
      if (!open) errors.push(`Line ${line}: </EDIT:${c[1]}> has no matching opener`);
      else if (open.name !== c[1])
        errors.push(`Line ${line}: </EDIT:${c[1]}> closes <EDIT:${open.name}> (line ${open.line})`);
      else zones.push({ name: open.name, startLine: open.line, endLine: line });
      open = null;
    } else if (/<\/?EDIT:/i.test(text)) {
      warnings.push(
        `Line ${line}: looks like a zone marker but isn't on its own "% <EDIT:name>" comment line`,
      );
    }
  });
  if (open)
    errors.push(
      `<EDIT:${(open as { name: string }).name}> (line ${(open as { line: number }).line}) is never closed`,
    );
  for (const name of expected)
    if (!zones.some((z) => z.name === name)) warnings.push(`Missing zone "${name}"`);
  if (tex.trim() && !/\\documentclass/.test(tex))
    warnings.push("No \\documentclass found — is this the full .tex file?");
  return { ok: errors.length === 0, zones, errors, warnings };
}
