/** Opening generated PDFs (private Storage): preview in a new tab or download with the right name. */
import { docFileName, type DocKind } from "@jc/core/browser";
import { notifyError } from "./errors";
import { signedUrl } from "./tailor";

/**
 * Preview a PDF in a new tab. The tab is opened synchronously (before the signed URL arrives) so
 * popup blockers, iOS Safari included, allow it.
 */
export async function previewPdf(path: string) {
  const w = window.open("", "_blank");
  try {
    const url = await signedUrl(path);
    if (w) w.location.href = url;
    else window.location.href = url;
  } catch (e) {
    w?.close();
    notifyError(e, "Couldn't open the PDF");
  }
}

/** Download a PDF as FirstName_LastName_Resume.pdf / …_Cover_Letter.pdf. */
export async function downloadPdf(
  path: string,
  kind: DocKind,
  fullName: string | null | undefined,
) {
  try {
    window.location.href = await signedUrl(path, docFileName(fullName, kind));
  } catch (e) {
    notifyError(e, "Couldn't download the PDF");
  }
}
