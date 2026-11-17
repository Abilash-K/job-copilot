import { Check } from "lucide-react";
import { cn } from "cn";
import type { JobCardRow } from "@/lib/api";

const STEPS = [
  { title: "Review", next: "Looks right? Shortlist it, or dismiss it to move on." },
  { title: "Tailor", next: "Tailor your résumé and cover letter for this job." },
  { title: "Apply", next: "Apply on their site, then mark it as applied here." },
  { title: "Follow up", next: "A week after applying, send the recruiter a short check-in." },
] as const;

const AFTER_APPLY = ["screening", "interview", "offer", "rejected", "withdrawn"];
const APPLIED = ["applied", ...AFTER_APPLY];

/** Where this job is in the flow (Review → Tailor → Apply → Follow up) and what to do next. */
export function JobSteps({ job }: { job: JobCardRow }) {
  if (["dismissed", "skipped", "expired", "unreachable"].includes(job.status)) return null;
  const done = [
    job.status !== "ranked" && job.status !== "new",
    !!job.cv_pdf_path || job.status === "tailored" || APPLIED.includes(job.status),
    APPLIED.includes(job.status),
    !!job.followed_up_at || AFTER_APPLY.includes(job.status),
  ];
  const current = done.findIndex((d) => !d);
  return (
    <nav aria-label="Next step" className="mb-6 flex flex-col gap-2">
      <ol className="flex items-center gap-2 text-sm">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden className="h-px w-4 bg-border sm:w-8" />}
            <span
              aria-current={i === current ? "step" : undefined}
              className={cn(
                "flex items-center gap-1.5",
                i === current ? "font-medium text-foreground" : "text-muted-foreground",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "grid size-5 place-items-center rounded-full border text-[10px]",
                  done[i] && "border-primary bg-primary text-primary-foreground",
                  i === current && "border-foreground",
                )}
              >
                {done[i] ? <Check className="size-3" /> : i + 1}
              </span>
              <span className={i === current ? undefined : "hidden sm:inline"}>{s.title}</span>
              <span className="sr-only">{done[i] ? " (done)" : ""}</span>
            </span>
          </li>
        ))}
      </ol>
      {current >= 0 && (
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Next:</span> {STEPS[current]!.next}
        </p>
      )}
    </nav>
  );
}
