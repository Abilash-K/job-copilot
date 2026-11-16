import { useState } from "react";
import { useLocation, useParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { isLocked } from "@jc/core/browser";
import { NavBar } from "@/components/NavBar";
import { Button } from "@/components/Button";
import { ScoreRing } from "@/components/ScoreRing";
import { Tag } from "@/components/Tag";
import { MarkAppliedDialog } from "@/components/MarkAppliedDialog";
import { ErrorNote, Loading } from "@/components/States";
import { rescore } from "@/lib/api";
import { useJob, useSetStatus } from "@/lib/queries";
import { ago, daysUntil, SOURCE_LABEL } from "@/lib/format";

const DIMENSIONS = [
  ["technical", "Technical skills", 30],
  ["experience", "Experience", 25],
  ["behavioral", "Behavioral fit", 15],
  ["career", "Career alignment", 30],
] as const;

export function JobDetail() {
  const { id = "" } = useParams();
  const loc = useLocation() as {
    state?: { added?: string; score?: { outcome: string; error?: string; reason?: string } };
  };
  const q = useJob(id);
  const set = useSetStatus();
  const qc = useQueryClient();
  const [applyOpen, setApplyOpen] = useState(false);
  const re = useMutation({
    mutationFn: () => rescore(id),
    onSettled: () => qc.invalidateQueries(),
  });

  if (q.isLoading)
    return (
      <>
        <NavBar title="Job" back />
        <Loading />
      </>
    );
  if (q.error || !q.data)
    return (
      <>
        <NavBar title="Job" back />
        <ErrorNote error={q.error} />
      </>
    );
  const { job, score, sightings, application } = q.data;
  const locked = isLocked(job.status);
  const due = daysUntil(job.deadline);
  const scoreNote = loc.state?.score;

  return (
    <>
      <NavBar title={job.company ?? "Job"} back />
      <div className="mx-4 flex flex-col gap-4 pb-24 md:mx-6 md:max-w-3xl md:pb-0">
        {loc.state?.added === "merged" && (
          <p className="rounded-kit bg-highlight-lightest p-3 text-xs text-ink-2">
            This job was already in your list — the new link was added as another sighting.
          </p>
        )}
        {scoreNote && scoreNote.outcome !== "scored" && scoreNote.outcome !== "cached" && (
          <p className="rounded-kit bg-[#fff4e4] p-3 text-xs leading-5 text-[#a35a00]">
            Not scored yet: {scoreNote.reason ?? scoreNote.error ?? scoreNote.outcome}. It's in
            Inbox → Waiting; use Re-score to try again.
          </p>
        )}
        <header className="flex gap-4">
          <ScoreRing score={job.overall} size={64} />
          <div className="min-w-0">
            <h2 className="text-lg leading-6 font-bold text-ink">{job.title}</h2>
            <p className="mt-1 text-sm text-ink-3">
              {[job.company, job.location ?? job.work_mode, job.employment_type]
                .filter(Boolean)
                .join(" · ")}
            </p>
            <div className="mt-2 flex flex-wrap gap-1">
              <Tag variant={locked ? "success" : "default"}>{job.status}</Tag>
              {score && (
                <Tag variant={score.verdict === "Excluded" ? "danger" : "focus"}>
                  {score.verdict}
                </Tag>
              )}
              {due !== null && due >= 0 && due <= 7 && (
                <Tag variant="danger">🔥 closes in {due}d</Tag>
              )}
              {job.guard_flag && <Tag variant="warn">⚠ guard flag</Tag>}
            </div>
          </div>
        </header>

        {job.guard_flag && (
          <p className="rounded-kit bg-[#fff4e4] p-3 text-xs leading-5 text-[#a35a00]">
            <strong>Posting guard:</strong> {job.guard_flag}. Hidden text was removed before
            scoring; read the original posting carefully.
          </p>
        )}
        {job.status === "skipped" && job.status_reason && (
          <p className="rounded-kit bg-[#ffe2e5] p-3 text-xs leading-5 text-error-dark">
            {job.status_reason}
          </p>
        )}

        {score ? (
          <section aria-labelledby="score-h" className="rounded-2xl bg-surface p-4">
            <h3 id="score-h" className="mb-3 text-sm font-bold">
              Score breakdown
            </h3>
            <table className="w-full text-sm">
              <tbody>
                {DIMENSIONS.map(([k, label, w]) => (
                  <tr key={k} className="border-b border-line-2/60 last:border-0">
                    <td className="py-2 text-ink-2">
                      {label} <span className="text-[10px] text-ink-4">{w}%</span>
                    </td>
                    <td className="w-1/3 py-2">
                      <div className="h-2 rounded-full bg-highlight-lightest">
                        <div
                          className="h-2 rounded-full bg-highlight"
                          style={{ width: `${score[k]}%` }}
                        />
                      </div>
                    </td>
                    <td className="w-10 py-2 text-right font-semibold">{score[k]}</td>
                  </tr>
                ))}
                <tr>
                  <td className="py-2 text-ink-2">Gates</td>
                  <td colSpan={2} className="py-2 text-right text-xs">
                    Eligibility {score.eligibility_gate} · Language {score.language_gate} · Location{" "}
                    {score.location_verdict}
                  </td>
                </tr>
                {score.keyword_coverage !== null && (
                  <tr>
                    <td className="py-2 text-ink-2">Keyword coverage</td>
                    <td colSpan={2} className="py-2 text-right font-semibold">
                      {Math.round(score.keyword_coverage * 100)}%
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {score.reasons && <p className="mt-3 text-sm leading-5 text-ink-2">{score.reasons}</p>}
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div>
                <h4 className="mb-1 text-xs font-bold text-ink-2">Strengths</h4>
                <ul className="list-disc pl-4 text-sm leading-6 text-ink-2">
                  {score.strengths.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h4 className="mb-1 text-xs font-bold text-error-dark">Gaps</h4>
                <ul className="list-disc pl-4 text-sm leading-6 text-ink-2">
                  {score.gaps.map((g) => (
                    <li key={g}>{g}</li>
                  ))}
                </ul>
              </div>
            </div>
            {score.keywords && score.keywords.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1">
                {score.keywords.map((k) => (
                  <Tag key={k} variant="neutral">
                    {k}
                  </Tag>
                ))}
              </div>
            )}
            <p className="mt-3 text-[10px] text-ink-4">
              Scored {ago(score.created_at)} by {score.model}
            </p>
          </section>
        ) : (
          <p className="rounded-kit bg-surface p-4 text-sm text-ink-3">Not scored yet.</p>
        )}

        {application && (
          <section className="rounded-2xl bg-surface p-4 text-sm text-ink-2">
            <h3 className="mb-1 text-sm font-bold text-ink">Application</h3>
            Applied {ago(application.applied_at)} via {application.channel ?? "—"}
            {application.follow_up_on && <> · follow up on {application.follow_up_on}</>}
            {application.notes && <p className="mt-2 whitespace-pre-wrap">{application.notes}</p>}
          </section>
        )}

        <section>
          <h3 className="mb-2 text-sm font-bold">Seen on</h3>
          <ul className="flex flex-col gap-1 text-sm">
            {sightings.map((s) => (
              <li key={s.url + s.source} className="flex min-w-0 gap-2">
                <Tag variant="neutral">{SOURCE_LABEL[s.source] ?? s.source}</Tag>
                {s.url.startsWith("https://manual.invalid/") ? (
                  <span className="text-ink-4">pasted text</span>
                ) : (
                  <a
                    className="truncate text-highlight"
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {s.url}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className="mb-2 text-sm font-bold">
            Job description <span className="font-normal text-ink-4">(cleaned)</span>
          </h3>
          <div className="rounded-2xl border border-line-2 p-4 text-sm leading-6 whitespace-pre-wrap break-words text-ink-2">
            {job.description ?? "—"}
          </div>
        </section>
      </div>

      {/* Sticky, thumb-reachable action bar (spec 9.1) */}
      <div className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-10 flex gap-2 border-t border-line-2/60 bg-white/95 px-4 py-2 backdrop-blur md:static md:mx-6 md:mt-6 md:max-w-3xl md:border-0 md:bg-transparent md:px-0">
        {!locked && (
          <>
            <Button className="flex-1 md:flex-none" onClick={() => setApplyOpen(true)}>
              Mark as applied
            </Button>
            {job.status !== "shortlisted" && (
              <Button
                variant="secondary"
                className="flex-1 md:flex-none"
                onClick={() => set.mutate({ id, status: "shortlisted" })}
              >
                Shortlist
              </Button>
            )}
          </>
        )}
        <Button variant="tertiary" disabled={re.isPending} onClick={() => re.mutate()}>
          {re.isPending ? "Scoring…" : "Re-score"}
        </Button>
        {!job.url.startsWith("https://manual.invalid/") && (
          <a
            href={job.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-highlight"
          >
            Open ↗
          </a>
        )}
      </div>
      {re.data && re.data.outcome !== "scored" && (
        <p className="mx-4 mt-2 text-xs text-[#a35a00] md:mx-6">
          {re.data.reason ?? re.data.outcome}
        </p>
      )}
      {re.error && (
        <p className="mx-4 mt-2 text-xs text-error-dark md:mx-6">{(re.error as Error).message}</p>
      )}
      <MarkAppliedDialog jobId={id} open={applyOpen} onClose={() => setApplyOpen(false)} />
    </>
  );
}
