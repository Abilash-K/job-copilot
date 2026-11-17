import { FileText, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { previewPdf } from "@/lib/files";

/** Preview buttons for the résumé / cover letter attached to a job (only those that exist). */
export function DocLinks({
  cv,
  cover,
  size = "sm",
}: {
  cv?: string | null;
  cover?: string | null;
  size?: "sm" | "xs";
}) {
  if (!cv && !cover) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {cv && (
        <Button variant="outline" size={size} onClick={() => void previewPdf(cv)}>
          <FileText />
          Résumé
        </Button>
      )}
      {cover && (
        <Button variant="outline" size={size} onClick={() => void previewPdf(cover)}>
          <Mail />
          Cover letter
        </Button>
      )}
    </div>
  );
}
