/**
 * Phase 3: the "Tailored" tab on Job detail (spec 8.4 step 4, section 9).
 * Before → after scores, the tailored CV (view / download), every edit with its source_fact,
 * "Gaps (not added)", the ATS check, and the cover letter (editable, copy, regenerate).
 */
import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Chip,
  Divider,
  Spinner,
  Textarea,
} from "@heroui/react";
import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Quote,
  RefreshCw,
  Save,
  ShieldCheck,
  Wand2,
} from "lucide-react";
import { latexToText } from "@jc/core/browser";
import { ErrorNote, Loading } from "@/components/States";
import { ago } from "@/lib/format";
import {
  signedUrl,
  saveCoverText,
  startTailor,
  useTailor,
  type AuditedEdit,
  type DocumentRow,
  type TailorRun,
} from "@/lib/tailor";

const pct = (v: number | null | undefined) => (v == null ? "–" : `${Math.round(v * 100)}%`);

function Panel({
  title,
  icon,
  actions,
  children,
}: {
  title: string;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card shadow="sm">
      <CardHeader className="flex-wrap gap-2 px-5 pt-5 pb-0">
        {icon}
        <h2 className="text-medium font-semibold text-foreground">{title}</h2>
        {actions && <div className="ml-auto flex flex-wrap gap-2">{actions}</div>}
      </CardHeader>
      <CardBody className="px-5 pt-4 pb-5">{children}</CardBody>
    </Card>
  );
}

/** Open a private Storage file. The tab is opened synchronously so popup blockers allow it (iOS too). */
async function openFile(path: string, download?: string) {
  const w = download ? null : window.open("", "_blank");
  try {
    const url = await signedUrl(path, download);
    if (w) w.location.href = url;
    else window.location.href = url;
  } catch (e) {
    w?.close();
    alert((e as Error).message);
  }
}

const STEP_LABEL: Record<string, string> = {
  queued: "Waiting for the runner",
  drafting: "Drafting edits",
  "drafting edits": "Drafting edits",
  "drafting cover letter": "Writing the cover letter",
  "grounding audit": "Checking every claim against your resume",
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
      <Alert
        color="secondary"
        variant="faded"
        icon={<Spinner size="sm" color="secondary" />}
        title="Tailoring in progress"
        description={`${stepLabel(step)}. This usually takes 3–5 minutes; the page updates by itself.`}
      />
    );
  if (step === "failed" || run.status === "failed")
    return (
      <Alert
        color="danger"
        variant="faded"
        title="The last tailoring run failed"
        description={p?.error ?? run.log?.split("\n").slice(-1)[0] ?? "Unknown error"}
      />
    );
  return null;
}

function BeforeAfter({ cv }: { cv: DocumentRow }) {
  const r = cv.report;
  if (!r) return null;
  const rows: [string, string, string, boolean][] = [];
  if (r.before?.coverage != null || r.after?.coverage != null)
    rows.push([
      "Keyword coverage",
      pct(r.before?.coverage),
      pct(r.after?.coverage),
      (r.after?.coverage ?? 0) >= (r.before?.coverage ?? 0),
    ]);
  if (r.before?.overall != null || r.after?.overall != null)
    rows.push([
      "Overall score",
      String(r.before?.overall ?? "–"),
      String(r.after?.overall ?? "–"),
      (r.after?.overall ?? 0) >= (r.before?.overall ?? 0),
    ]);
  if (!rows.length) return null;
  return (
    <div className="grid gap-3 sm:grid-cols-2" aria-label="Before and after">
      {rows.map(([label, b, a, up]) => (
        <div key={label} className="rounded-medium bg-default-100 px-4 py-3">
          <p className="text-tiny text-default-500">{label}</p>
          <p className="mt-1 flex items-center gap-2 text-large font-semibold text-foreground">
            <span className="text-default-500">{b}</span>
            <ArrowRight size={16} className="text-default-400" aria-label="to" />
            <span className={up ? "text-success" : "text-danger"}>{a}</span>
          </p>
        </div>
      ))}
    </div>
  );
}

function EditItem({ e }: { e: AuditedEdit }) {
  const oldText = latexToText(e.old);
  const newText = latexToText(e.new);
  return (
    <li className="flex flex-col gap-2 rounded-medium border-small border-default-200 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Chip size="sm" variant="flat">
          {e.zone.replace(/_/g, " ")}
        </Chip>
        {e.reason && <span className="text-tiny text-default-500">{e.reason}</span>}
      </div>
      {oldText && (
        <p className="text-small break-words text-danger-600 line-through decoration-danger/60">
          {oldText}
        </p>
      )}
      {newText ? (
        <p className="text-small break-words text-success-700 dark:text-success-500">{newText}</p>
      ) : (
        <p className="text-small text-default-500 italic">Removed</p>
      )}
      <blockquote className="flex gap-2 rounded-small bg-default-100 px-3 py-2 text-tiny text-default-600">
        <Quote size={12} className="mt-0.5 shrink-0" aria-hidden />
        <span>
          <span className="font-medium">From your resume: </span>
          {e.source_fact}
        </span>
      </blockquote>
    </li>
  );
}

function CvSection({ cv, title }: { cv: DocumentRow; title: string }) {
  const edits = cv.edits ?? [];
  const gaps = cv.report?.gaps ?? cv.grounding_report?.gaps ?? [];
  const ats = cv.ats_report;
  return (
    <>
      <Panel
        title="Tailored resume"
        icon={<FileText size={18} className="text-secondary" />}
        actions={
          cv.pdf_path && (
            <>
              <Button
                size="sm"
                color="primary"
                startContent={<ExternalLink size={14} />}
                onPress={() => openFile(cv.pdf_path!)}
              >
                View PDF
              </Button>
              <Button
                size="sm"
                variant="flat"
                startContent={<Download size={14} />}
                onPress={() => openFile(cv.pdf_path!, `${title} - CV.pdf`)}
              >
                Download PDF
              </Button>
              {cv.tex_path && (
                <Button
                  size="sm"
                  variant="light"
                  onPress={() => openFile(cv.tex_path!, `${title} - CV.tex`)}
                >
                  .tex
                </Button>
              )}
            </>
          )
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-tiny text-default-400">
            Version {cv.version} · {ago(cv.created_at)} · {cv.layout_report?.pages ?? 1} page
            {cv.layout_report?.trims ? ` · trimmed ${cv.layout_report.trims}×` : ""}
          </p>
          <BeforeAfter cv={cv} />
          {ats && (
            <div className="flex flex-col gap-1.5">
              <Chip
                size="sm"
                variant="flat"
                color={ats.ok ? "success" : "danger"}
                startContent={<ShieldCheck size={14} className="ml-1" />}
              >
                ATS text check {ats.ok ? "passed" : "found problems"}
              </Chip>
              {[...ats.problems, ...ats.warnings].map((p) => (
                <p
                  key={p}
                  className={`text-tiny ${ats.problems.includes(p) ? "text-danger" : "text-default-500"}`}
                >
                  {p}
                </p>
              ))}
            </div>
          )}
          {(cv.report?.warnings ?? []).map((w) => (
            <Alert key={w} color="warning" variant="faded" description={w} />
          ))}
        </div>
      </Panel>

      <Panel title={`Edits (${edits.length})`}>
        {edits.length ? (
          <ul className="flex flex-col gap-3">
            {edits.map((e) => (
              <EditItem key={e.id} e={e} />
            ))}
          </ul>
        ) : (
          <p className="text-small text-default-500">
            No grounded edits: the resume is your master resume unchanged.
          </p>
        )}
      </Panel>

      <Panel title="Gaps (not added)" icon={<CircleAlert size={18} className="text-danger" />}>
        {gaps.length ? (
          <ul className="flex flex-col gap-2 text-small">
            {gaps.map((g) => (
              <li key={g.text} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-danger" />
                <span className="min-w-0 break-words">
                  <span className="font-medium text-foreground">{g.text}</span>
                  <span className="block text-tiny text-default-500">{g.why}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="flex items-center gap-2 text-small text-default-500">
            <CircleCheck size={16} className="text-success" /> Nothing was left out.
          </p>
        )}
      </Panel>
    </>
  );
}

function CoverSection({ doc, jobId, title }: { doc: DocumentRow; jobId: string; title: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState(doc.body_text ?? "");
  const [copied, setCopied] = useState(false);
  useEffect(() => setText(doc.body_text ?? ""), [doc.id, doc.body_text]);
  const save = useMutation({
    mutationFn: () => saveCoverText(doc.id, text),
    onSettled: () => qc.invalidateQueries({ queryKey: ["docs", jobId] }),
  });
  const regen = useMutation({
    mutationFn: () => startTailor([jobId], "cover"),
    onSettled: () => qc.invalidateQueries({ queryKey: ["tailor-run", jobId] }),
  });
  const dirty = text !== (doc.body_text ?? "");
  const words = text.split(/\s+/).filter(Boolean).length;
  const removed = doc.grounding_report?.removed ?? [];
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <Panel
      title="Cover letter"
      icon={<FileText size={18} className="text-secondary" />}
      actions={
        doc.pdf_path && (
          <>
            <Button
              size="sm"
              variant="flat"
              startContent={<ExternalLink size={14} />}
              onPress={() => openFile(doc.pdf_path!)}
            >
              View PDF
            </Button>
            <Button
              size="sm"
              variant="flat"
              startContent={<Download size={14} />}
              onPress={() => openFile(doc.pdf_path!, `${title} - Cover letter.pdf`)}
            >
              Download PDF
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-3">
        <Textarea
          aria-label="Cover letter text"
          value={text}
          onValueChange={setText}
          minRows={10}
          maxRows={30}
          variant="bordered"
          description={`${words} words · edits here are for copy-paste; Regenerate rebuilds the PDF.`}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            color="primary"
            startContent={<Copy size={14} />}
            onPress={() => void copy()}
          >
            {copied ? "Copied" : "Copy cover letter"}
          </Button>
          <Button
            size="sm"
            variant="flat"
            isDisabled={!dirty}
            isLoading={save.isPending}
            startContent={save.isPending ? null : <Save size={14} />}
            onPress={() => save.mutate()}
          >
            Save text
          </Button>
          <Button
            size="sm"
            variant="light"
            isLoading={regen.isPending}
            startContent={regen.isPending ? null : <RefreshCw size={14} />}
            onPress={() => regen.mutate()}
          >
            Regenerate
          </Button>
        </div>
        {save.error && <Alert color="danger" description={(save.error as Error).message} />}
        {regen.error && <Alert color="danger" description={(regen.error as Error).message} />}
        {removed.length > 0 && (
          <>
            <Divider />
            <p className="text-tiny font-medium text-default-500">
              Removed because your resume doesn't support them:
            </p>
            <ul className="flex flex-col gap-1 text-tiny text-default-500">
              {removed.map((r) => (
                <li key={r.text}>
                  “{r.text}” <span className="text-default-400">({r.why})</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Panel>
  );
}

export function TailoredPanel({
  jobId,
  title = "Job",
}: {
  jobId: string;
  locked?: boolean;
  title?: string;
}) {
  const { docs, run, active } = useTailor(jobId);
  const start = useMutation({ mutationFn: () => startTailor([jobId]) });
  if (docs.isLoading) return <Loading rows={2} />;
  if (docs.error) return <ErrorNote error={docs.error} onRetry={() => void docs.refetch()} />;
  const { cv, cover } = docs.data ?? { cv: null, cover: null };
  const fileTitle = title.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 80);

  return (
    <div className="flex flex-col gap-4">
      {run.data && <RunStatus run={run.data} jobId={jobId} />}
      {start.error && <Alert color="danger" description={(start.error as Error).message} />}
      {!cv && !cover ? (
        !active && (
          <Card shadow="sm">
            <CardBody className="items-start gap-3 p-5">
              <h2 className="text-medium font-semibold text-foreground">
                No tailored documents yet
              </h2>
              <p className="text-small text-default-600">
                Tailoring rewords, reorders and trims the editable zones of your master resume for
                this posting, checks every change against the resume itself, compiles a one-page PDF
                and writes a cover letter. Anything the posting asks for that your resume doesn't
                show is listed as a gap, never added.
              </p>
              <Button
                color="secondary"
                isLoading={start.isPending}
                startContent={start.isPending ? null : <Wand2 size={16} />}
                onPress={() => start.mutate(undefined, { onSuccess: () => void run.refetch() })}
              >
                Tailor resume and cover letter
              </Button>
            </CardBody>
          </Card>
        )
      ) : (
        <>
          {cv && <CvSection cv={cv} title={fileTitle} />}
          {cover && <CoverSection doc={cover} jobId={jobId} title={fileTitle} />}
        </>
      )}
    </div>
  );
}
