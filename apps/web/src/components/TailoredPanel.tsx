/**
 * The "Tailored" tab on Job detail (spec 8.4 step 4, section 9): résumé (preview / download, before →
 * after, every edit with its source fact, gaps not added, ATS check) and the cover letter (editable,
 * copy, regenerate). PDFs only, named FirstName_LastName_Resume.pdf / …_Cover_Letter.pdf.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowRight,
  Check,
  CircleAlert,
  Copy,
  Download,
  Eye,
  Loader2,
  RefreshCw,
  Wand2,
} from "lucide-react";
import { latexToText } from "@jc/core/browser";
import { ErrorNote, Loading } from "@/components/States";
import { EmptyState } from "@/components/EmptyState";
import { getProfile } from "@/lib/api";
import { notifyError } from "@/lib/errors";
import { downloadPdf, previewPdf } from "@/lib/files";
import { ago } from "@/lib/format";
import {
  saveCoverText,
  startTailor,
  useTailor,
  type AuditedEdit,
  type DocumentRow,
  type TailorRun,
} from "@/lib/tailor";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";

const pct = (v: number | null | undefined) => (v == null ? "–" : `${Math.round(v * 100)}%`);

const STEP_LABEL: Record<string, string> = {
  queued: "Waiting for the runner",
  drafting: "Drafting edits",
  "drafting edits": "Drafting edits",
  "drafting cover letter": "Writing the cover letter",
  "grounding audit": "Checking every claim against your résumé",
  "post-tailor score": "Re-scoring",
  saving: "Saving PDFs",
  done: "Done",
  failed: "Failed",
};
const stepLabel = (s: string) =>
  STEP_LABEL[s] ??
  (s.startsWith("CV is") ? `Fitting to one page (${s.replace(/^CV is /, "")})` : s);

function RunStatus({ run, jobId }: { run: TailorRun; jobId: string }) {
  const p = run.progress?.[jobId];
  const step = p?.step ?? run.status;
  if (run.status === "queued" || run.status === "running")
    return (
      <Alert>
        <Loader2 className="animate-spin" />
        <AlertTitle>Tailoring · {stepLabel(step)}</AlertTitle>
        <AlertDescription>Usually 3–5 minutes. This page updates by itself.</AlertDescription>
      </Alert>
    );
  if (step === "failed" || run.status === "failed")
    return (
      <Alert variant="destructive">
        <CircleAlert />
        <AlertTitle>The last tailoring run failed</AlertTitle>
        <AlertDescription>
          {p?.error ?? run.log?.split("\n").slice(-1)[0] ?? "Unknown error"}
        </AlertDescription>
      </Alert>
    );
  return null;
}

function Delta({ label, before, after }: { label: string; before: string; after: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="flex items-center gap-1.5 font-medium tabular-nums">
        <span className="text-muted-foreground">{before}</span>
        <ArrowRight className="size-3.5 text-muted-foreground" aria-label="to" />
        {after}
      </span>
    </div>
  );
}

function EditItem({ e }: { e: AuditedEdit }) {
  const oldText = latexToText(e.old);
  const newText = latexToText(e.new);
  return (
    <li className="grid gap-1.5 border-b py-3 last:border-0">
      <span className="text-xs text-muted-foreground capitalize">
        {e.zone.replace(/_/g, " ")}
        {e.reason && ` · ${e.reason}`}
      </span>
      {oldText && (
        <p className="text-sm break-words text-muted-foreground line-through">{oldText}</p>
      )}
      <p className="text-sm break-words">
        {newText || <em className="text-muted-foreground">Removed</em>}
      </p>
      <p className="text-xs text-muted-foreground">From your résumé: {e.source_fact}</p>
    </li>
  );
}

function CvCard({ cv, fullName }: { cv: DocumentRow; fullName?: string | null }) {
  const edits = cv.edits ?? [];
  const gaps = cv.report?.gaps ?? cv.grounding_report?.gaps ?? [];
  const ats = cv.ats_report;
  const r = cv.report;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Résumé</h2>
        </CardTitle>
        <CardDescription>
          Version {cv.version} · {ago(cv.created_at)} · {cv.layout_report?.pages ?? 1} page
        </CardDescription>
        {cv.pdf_path && (
          <CardAction className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => void previewPdf(cv.pdf_path!)}>
              <Eye /> Preview
            </Button>
            <Button
              size="sm"
              aria-label="Download résumé PDF"
              onClick={() => void downloadPdf(cv.pdf_path!, "cv", fullName)}
            >
              <Download /> <span className="hidden sm:inline">Download</span>
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {(r?.before || r?.after) && (
          <div className="grid gap-2 rounded-lg border p-3" aria-label="Before and after">
            {(r.before?.coverage != null || r.after?.coverage != null) && (
              <Delta
                label="Keyword coverage"
                before={pct(r.before?.coverage)}
                after={pct(r.after?.coverage)}
              />
            )}
            {(r.before?.overall != null || r.after?.overall != null) && (
              <Delta
                label="Overall score"
                before={String(r.before?.overall ?? "–")}
                after={String(r.after?.overall ?? "–")}
              />
            )}
          </div>
        )}
        {ats && (
          <p className="flex items-center gap-2 text-sm">
            <Badge variant={ats.ok ? "success" : "danger"}>
              {ats.ok ? <Check /> : <CircleAlert />}
              {ats.ok ? "Readable by hiring software" : "Hiring software may misread it"}
            </Badge>
            {ats.problems[0] && <span className="text-muted-foreground">{ats.problems[0]}</span>}
          </p>
        )}
        <Accordion type="multiple" defaultValue={gaps.length ? ["gaps"] : []}>
          <AccordionItem value="gaps">
            <AccordionTrigger>
              <span>Gaps (not added)</span>
              <span className="ml-auto pr-2 text-muted-foreground tabular-nums">{gaps.length}</span>
            </AccordionTrigger>
            <AccordionContent>
              {gaps.length ? (
                <ul className="grid gap-2">
                  {gaps.map((g) => (
                    <li key={g.text} className="text-sm">
                      <span className="font-medium">{g.text}</span>
                      <span className="block text-xs text-muted-foreground">{g.why}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Nothing was left out.</p>
              )}
            </AccordionContent>
          </AccordionItem>
          <AccordionItem value="edits">
            <AccordionTrigger>
              <span>Edits</span>
              <span className="ml-auto pr-2 text-muted-foreground tabular-nums">
                {edits.length}
              </span>
            </AccordionTrigger>
            <AccordionContent>
              {edits.length ? (
                <ul>
                  {edits.map((e) => (
                    <EditItem key={e.id} e={e} />
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No grounded edits: this is your master résumé unchanged.
                </p>
              )}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
        {(r?.warnings ?? []).map((w) => (
          <p key={w} className="text-xs text-muted-foreground">
            {w}
          </p>
        ))}
      </CardContent>
    </Card>
  );
}

function CoverCard({
  doc,
  jobId,
  fullName,
}: {
  doc: DocumentRow;
  jobId: string;
  fullName?: string | null;
}) {
  const qc = useQueryClient();
  const [text, setText] = useState(doc.body_text ?? "");
  useEffect(() => setText(doc.body_text ?? ""), [doc.id, doc.body_text]);
  const save = useMutation({
    meta: { errorTitle: "Couldn't save the cover letter", success: "Cover letter saved" },
    mutationFn: () => saveCoverText(doc.id, text),
    onSettled: () => qc.invalidateQueries({ queryKey: ["docs", jobId] }),
  });
  const regen = useMutation({
    meta: {
      errorTitle: "Couldn't regenerate the cover letter",
      success: "Regenerating the cover letter. This takes a few minutes.",
    },
    mutationFn: () => startTailor([jobId], "cover"),
    onSettled: () => qc.invalidateQueries({ queryKey: ["tailor-run", jobId] }),
  });
  const dirty = text !== (doc.body_text ?? "");
  const words = text.split(/\s+/).filter(Boolean).length;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Cover letter copied");
    } catch (e) {
      notifyError(e, "Couldn't copy");
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Cover letter</h2>
        </CardTitle>
        <CardDescription>{words} words · edit here for copy-paste forms</CardDescription>
        {doc.pdf_path && (
          <CardAction className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => void previewPdf(doc.pdf_path!)}>
              <Eye /> Preview
            </Button>
            <Button
              variant="outline"
              size="sm"
              aria-label="Download cover letter PDF"
              onClick={() => void downloadPdf(doc.pdf_path!, "cover_letter", fullName)}
            >
              <Download /> <span className="hidden sm:inline">Download</span>
            </Button>
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Textarea
          aria-label="Cover letter text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={10}
        />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void copy()}>
            <Copy /> Copy
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!dirty}
            loading={save.isPending}
            onClick={() => save.mutate()}
          >
            Save text
          </Button>
          <Button
            variant="ghost"
            size="sm"
            loading={regen.isPending}
            onClick={() => regen.mutate()}
            className="ml-auto"
          >
            {!regen.isPending && <RefreshCw />} Regenerate
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function TailoredPanel({ jobId }: { jobId: string; locked?: boolean; title?: string }) {
  const { docs, run, active } = useTailor(jobId);
  const profile = useQuery({ queryKey: ["profile"], queryFn: getProfile });
  const start = useMutation({
    mutationFn: () => startTailor([jobId]),
    meta: {
      errorTitle: "Couldn't start tailoring",
      success: "Tailoring started. This takes 3–5 minutes.",
    },
  });
  if (docs.isLoading) return <Loading rows={2} />;
  if (docs.error) return <ErrorNote error={docs.error} onRetry={() => void docs.refetch()} />;
  const { cv, cover } = docs.data ?? { cv: null, cover: null };
  const fullName = profile.data?.full_name;

  return (
    <div className="flex flex-col gap-4">
      {run.data && <RunStatus run={run.data} jobId={jobId} />}
      {!cv && !cover ? (
        !active && (
          <EmptyState
            icon={Wand2}
            title="No tailored documents yet"
            action={
              <Button
                loading={start.isPending}
                onClick={() => start.mutate(undefined, { onSuccess: () => void run.refetch() })}
              >
                {!start.isPending && <Wand2 />}
                Tailor résumé and cover letter
              </Button>
            }
          >
            A one-page résumé reworded for this role (every change traced to your résumé, gaps never
            added) and a cover letter.
          </EmptyState>
        )
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {cv && <CvCard cv={cv} fullName={fullName} />}
          {cover && <CoverCard doc={cover} jobId={jobId} fullName={fullName} />}
        </div>
      )}
    </div>
  );
}
