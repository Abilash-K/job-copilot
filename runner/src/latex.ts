/**
 * LaTeX compile + PDF inspection for tailoring (spec 8.4): `latexmk -pdf` with a 60 s timeout and no
 * shell-escape, `pdfinfo` for the page count, `pdftotext` for the ATS text layer.
 * LATEX_ENGINE=tectonic is a local fallback when TeX Live isn't installed (same class file, same checks).
 */
import { execFile } from "node:child_process";
import { copyFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { TailorError, type CompiledPdf, type Compiler } from "@jc/core";

export const TEMPLATES_DIR = fileURLToPath(new URL("../../templates/", import.meta.url));
const TIMEOUT_MS = 60_000;

function run(
  cmd: string,
  args: string[],
  cwd: string,
  timeout = TIMEOUT_MS,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { cwd, timeout, killSignal: "SIGKILL", maxBuffer: 20 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err) {
          const killed = (err as { killed?: boolean }).killed;
          const missing = (err as { code?: string }).code === "ENOENT";
          reject(
            Object.assign(
              new Error(
                missing
                  ? `${cmd} is not installed`
                  : killed
                    ? `${cmd} timed out after ${timeout / 1000}s`
                    : `${cmd} failed`,
              ),
              { stdout: String(stdout), stderr: String(stderr), missing },
            ),
          );
        } else resolve({ stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

/** First LaTeX error lines from a log, for a readable failure message. */
export function latexErrorSummary(log: string): string {
  const lines = log.split("\n");
  const i = lines.findIndex((l) => l.startsWith("!") || /^error:/i.test(l));
  return i >= 0 ? lines.slice(i, i + 4).join("\n") : lines.slice(-8).join("\n");
}

export function parsePageCount(pdfinfo: string): number {
  const m = pdfinfo.match(/^Pages:\s+(\d+)/m);
  if (!m) throw new Error("pdfinfo printed no page count");
  return Number(m[1]);
}

export function createLatexCompiler(
  opts: { engine?: string; keepDir?: (dir: string) => void } = {},
): Compiler {
  const engine = opts.engine ?? process.env.LATEX_ENGINE ?? "latexmk";
  return {
    async compile(tex: string, name: "cv" | "cover"): Promise<CompiledPdf> {
      const dir = await mkdtemp(join(tmpdir(), `jc-${name}-`));
      try {
        await writeFile(join(dir, `${name}.tex`), tex, "utf8");
        await copyFile(join(TEMPLATES_DIR, "resume/resume.cls"), join(dir, "resume.cls"));
        try {
          if (engine === "tectonic")
            await run("tectonic", ["-X", "compile", "--untrusted", `${name}.tex`], dir, 180_000);
          else
            await run(
              "latexmk",
              [
                "-pdf",
                "-interaction=nonstopmode",
                "-halt-on-error",
                "-no-shell-escape",
                `${name}.tex`,
              ],
              dir,
            );
        } catch (e) {
          const err = e as Error & { stdout?: string; stderr?: string; missing?: boolean };
          if (err.missing) throw new TailorError(`${err.message}; install TeX Live (latexmk).`);
          const log = await readFile(join(dir, `${name}.log`), "utf8").catch(
            () => `${err.stdout ?? ""}\n${err.stderr ?? ""}`,
          );
          throw new TailorError(
            `LaTeX compile of the ${name === "cv" ? "resume" : "cover letter"} failed: ${err.message}`,
            latexErrorSummary(log),
          );
        }
        const pdfPath = join(dir, `${name}.pdf`);
        const [info, text, pdf] = await Promise.all([
          run("pdfinfo", [pdfPath], dir),
          run("pdftotext", ["-enc", "UTF-8", pdfPath, "-"], dir),
          readFile(pdfPath),
        ]);
        return { pdf: new Uint8Array(pdf), pages: parsePageCount(info.stdout), text: text.stdout };
      } finally {
        if (opts.keepDir) opts.keepDir(dir);
        else await rm(dir, { recursive: true, force: true });
      }
    },
  };
}

export async function readTemplate(rel: string): Promise<string> {
  return readFile(join(TEMPLATES_DIR, rel), "utf8");
}
