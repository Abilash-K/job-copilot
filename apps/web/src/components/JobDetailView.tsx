import type { ReactNode } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { CalendarCheck, CircleAlert, CircleCheck, Eye, Tag } from "lucide-react";
import { isLocked } from "@jc/core/browser";
import type { JobDetail } from "@/lib/api";
import { ago, sourceLabel } from "@/lib/format";
import { JobActionBar, type JobActions } from "./JobActionBar";
import { PageTabs } from "./app/PageTabs";
import { Meter } from "./app/Meter";
import { scoreTone } from "./Score";
import { SectionCard } from "./SectionCard";
import { TailoredPanel } from "./TailoredPanel";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { badgeVariant } from "@/components/app/tone";

const DIMENSIONS = [
  ["technical", "Technical skills", 30],
  ["experience", "Experience", 25],
  ["behavioral", "Behavioral fit", 15],
  ["career", "Career alignment", 30],
] as const;

export const JOB_TABS = ["overview", "tailored", "description", "activity"] as const;
export type JobTab = (typeof JOB_TABS)[number];

const gateColor = (v: string) =>
  v === "PASS" ? "success" : v === "FAIL" ? "danger" : ("warning" as const);

function Bullets({ items, dot }: { items: string[]; dot: string }) {
  return (
    <ul className="flex flex-col gap-2 text-sm leading-5 text-foreground/85">
      {items.map((s) => (
        <li key={s} className="flex gap-2">
          <span className={`mt-2 size-1.5 shrink-0 rounded-full ${dot}`} />
          {s}
        </li>
      ))}
    </ul>
  );
}

function Overview({ data }: { data: JobDetail }) {
  const { score } = data;
  if (!score)
    return (
      <SectionCard title="Not scored yet">
        <p className="text-sm text-muted-foreground">
          It's waiting for a free-model scoring slot. Use Re-score to try again now.
        </p>
      </SectionCard>
    );
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <SectionCard title="Score breakdown">
        <div className="flex flex-col gap-4">
          {DIMENSIONS.map(([k, label, w]) => (
            <Meter
              key={k}
              value={score[k]}
              tone={scoreTone(score[k])}
              valueLabel={score[k]}
              aria-label={`${label} ${score[k]} of 100`}
              label={
                <span>
                  {label}
                  <span className="ml-1.5 text-xs text-muted-foreground">{w}%</span>
                </span>
              }
            />
          ))}
          {score.keyword_coverage !== null && (
            <Meter
              tone="secondary"
              value={Math.round(score.keyword_coverage * 100)}
              valueLabel={`${Math.round(score.keyword_coverage * 100)}%`}
              label="Keyword coverage"
            />
          )}
        </div>
        <Separator />
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-sm text-muted-foreground">Gates</span>
          {(
            [
              ["Eligibility", score.eligibility_gate],
              ["Language", score.language_gate],
              ["Location", score.location_verdict],
            ] as const
          ).map(([name, v]) => (
            <Badge variant={badgeVariant(gateColor(v))} key={name}>
              {name} {v}
            </Badge>
          ))}
        </div>
        {score.reasons && <p className="text-sm leading-6 text-foreground/85">{score.reasons}</p>}
      </SectionCard>
      <div className="flex min-w-0 flex-col gap-4">
        <SectionCard title="Gaps" icon={<CircleAlert size={18} className="text-destructive" />}>
          <Bullets items={score.gaps} dot="bg-destructive" />
        </SectionCard>
        <SectionCard title="Strengths" icon={<CircleCheck size={18} className="text-success" />}>
          <Bullets items={score.strengths} dot="bg-success" />
        </SectionCard>
        {score.keywords && score.keywords.length > 0 && (
          <SectionCard title="Keywords" icon={<Tag size={18} />}>
            <div className="flex flex-wrap gap-1.5">
              {score.keywords.map((k) => (
                <Badge variant="secondary" key={k}>
                  {k}
                </Badge>
              ))}
            </div>
          </SectionCard>
        )}
      </div>
    </div>
  );
}

function Description({ data }: { data: JobDetail }) {
  return (
    <SectionCard title="Job description" description="Cleaned text used for scoring">
      <div className="max-w-[75ch] text-sm leading-6 break-words whitespace-pre-wrap text-foreground/85">
        {data.job.description ?? "—"}
      </div>
    </SectionCard>
  );
}

function Activity({ data }: { data: JobDetail }) {
  const { application, sightings, score, job } = data;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {application && (
        <SectionCard
          title="Application"
          icon={<CalendarCheck size={18} className="text-success" />}
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Applied</dt>
            <dd className="text-foreground">{ago(application.applied_at)}</dd>
            <dt className="text-muted-foreground">Channel</dt>
            <dd className="text-foreground">{application.channel ?? "—"}</dd>
            {application.follow_up_on && (
              <>
                <dt className="text-muted-foreground">Follow up</dt>
                <dd className="text-foreground">{application.follow_up_on}</dd>
              </>
            )}
          </dl>
          {application.notes && (
            <p className="rounded-md bg-muted p-3 text-sm whitespace-pre-wrap text-foreground/85">
              {application.notes}
            </p>
          )}
        </SectionCard>
      )}
      <SectionCard title="Seen on" icon={<Eye size={18} />}>
        {sightings.length === 0 ? (
          <p className="text-sm text-muted-foreground">No sightings recorded.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {sightings.map((s) => (
              <li key={s.url + s.source} className="flex min-w-0 items-start gap-3">
                <Badge variant="outline" className="shrink-0 border">
                  {sourceLabel(s.source)}
                </Badge>
                <div className="min-w-0 flex-1">
                  {s.url.startsWith("https://manual.invalid/") ? (
                    <span className="text-sm text-muted-foreground">Pasted text</span>
                  ) : (
                    <a
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block truncate text-sm text-primary underline-offset-4 hover:underline"
                      title={s.url}
                    >
                      {s.url.replace(/^https?:\/\/(www\.)?/, "")}
                    </a>
                  )}
                  <span className="block text-xs text-muted-foreground">{ago(s.seen_at)}</span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      <SectionCard title="History">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">First seen</dt>
          <dd className="text-foreground">{ago(job.first_seen) || "—"}</dd>
          {job.posted_at && (
            <>
              <dt className="text-muted-foreground">Posted</dt>
              <dd className="text-foreground">{ago(job.posted_at)}</dd>
            </>
          )}
          <dt className="text-muted-foreground">Scored</dt>
          <dd className="text-foreground">
            {score ? `${ago(score.created_at)} by ${score.model}` : "Not yet"}
          </dd>
        </dl>
      </SectionCard>
    </div>
  );
}

/**
 * Job detail body: sticky action bar + tabs (Overview | Tailored | Description | Activity).
 * The tab is in the URL (`?tab=tailored`) so other screens can deep-link to it.
 */
export function JobDetailView({
  data,
  actions,
  notices,
}: {
  data: JobDetail;
  actions: Omit<JobActions, "locked">;
  notices?: ReactNode;
}) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const { job } = data;
  const locked = isLocked(job.status);
  const raw = params.get("tab");
  const tab: JobTab = JOB_TABS.includes(raw as JobTab) ? (raw as JobTab) : "overview";
  const select = (k: string) => {
    const next = new URLSearchParams(params);
    if (k === "overview") next.delete("tab");
    else next.set("tab", String(k));
    setParams(next, { replace: true, state: location.state });
  };
  const title = [job.title, job.company].filter(Boolean).join(" - ");

  return (
    <>
      <JobActionBar data={data} a={{ ...actions, locked }} />
      {notices && <div className="mb-4 flex flex-col gap-3">{notices}</div>}
      <PageTabs
        label="Job sections"
        value={tab}
        onValueChange={select}
        items={[
          { value: "overview", title: "Overview", content: <Overview data={data} /> },
          {
            value: "tailored",
            title: "Tailored",
            content: <TailoredPanel jobId={job.id} locked={locked} title={title} />,
          },
          { value: "description", title: "Description", content: <Description data={data} /> },
          { value: "activity", title: "Activity", content: <Activity data={data} /> },
        ]}
      />
      {/* Room for the pinned mobile action bar. */}
      <div aria-hidden className="h-16 md:hidden" />
    </>
  );
}
