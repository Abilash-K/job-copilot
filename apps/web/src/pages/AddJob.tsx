import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2, ClipboardPaste, Gauge, Link2, MapPin, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { addJob, type AddJobResponse } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Notice } from "@/components/app/Notice";
import { TextField, TextAreaField } from "@/components/app/Field";

const STEPS = [
  {
    icon: Link2,
    title: "Paste a link or the text",
    text: "LinkedIn, company career pages, Naukri…",
  },
  {
    icon: Sparkles,
    title: "We clean and de-duplicate it",
    text: "Hidden text is stripped; repeats merge.",
  },
  { icon: Gauge, title: "It gets scored", text: "Four dimensions against your resume." },
];

export function AddJob() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [location, setLocation] = useState("");
  const [needsText, setNeedsText] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const m = useMutation({
    mutationFn: () =>
      addJob({
        url: url || undefined,
        text: text || undefined,
        title: title || undefined,
        company: company || undefined,
        location: location || undefined,
      }),
    onSuccess: (r: AddJobResponse) => {
      qc.invalidateQueries();
      if (r.outcome === "needs_text") {
        setNeedsText(r.message);
        if (r.partial.title && !title) setTitle(r.partial.title);
        if (r.partial.company && !company) setCompany(r.partial.company);
        if (r.partial.location && !location) setLocation(r.partial.location);
      } else if (r.outcome === "skipped_applied") {
        setNotice("You've already applied to this role, so it wasn't added again.");
      } else if (r.outcome === "merged" && r.locked) {
        setNotice(
          "You've already applied to (or dismissed) this job. It was recorded as another sighting and stays out of your Inbox.",
        );
      } else {
        nav(`/jobs/${r.jobId}`, { state: { added: r.outcome, score: r.score } });
      }
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setNotice(null);
    m.mutate();
  };
  const showManual = needsText !== null || (!url && text.length > 0);

  return (
    <>
      <PageHeader title="Add job" description="Score a role you found yourself." back="/" />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Card className="gap-0 py-0">
          <CardContent className="flex flex-col p-3 p-5 md:p-6">
            <form onSubmit={submit} className="flex flex-col gap-5">
              <TextField
                label="Job link"
                type="url"
                inputMode="url"
                placeholder="https://…"
                value={url}
                onValueChange={setUrl}
                startIcon={<Link2 size={16} className="text-muted-foreground" />}
                description="If the page can't be read you'll be asked to paste the text."
              />
              {needsText && <Notice role="status" tone="warning" description={needsText} />}
              <div className="flex items-center gap-3 text-xs font-medium text-muted-foreground uppercase">
                <Separator className="flex-1" />
                or
                <Separator className="flex-1" />
              </div>
              <TextAreaField
                label="Job description"
                rows={8}
                placeholder="Paste the full job description here"
                value={text}
                onValueChange={setText}
              />
              {showManual && (
                <div className="grid gap-5 sm:grid-cols-2">
                  <TextField
                    label="Job title"
                    placeholder="Business Analyst"
                    required
                    value={title}
                    onValueChange={setTitle}
                    className="sm:col-span-2"
                  />
                  <TextField
                    label="Company"
                    placeholder="Company name"
                    value={company}
                    onValueChange={setCompany}
                    startIcon={<Building2 size={16} className="text-muted-foreground" />}
                  />
                  <TextField
                    label="Location"
                    placeholder="Chennai / Remote"
                    value={location}
                    onValueChange={setLocation}
                    startIcon={<MapPin size={16} className="text-muted-foreground" />}
                  />
                </div>
              )}
              {notice && <Notice role="status" tone="info" description={notice} />}
              {m.error && <Notice tone="danger" description={(m.error as Error).message} />}
              <Button
                size="lg"
                type="submit"
                className="font-medium"
                loading={m.isPending}
                disabled={!url && !text}
              >
                {m.isPending ? null : <ClipboardPaste size={18} />}
                {m.isPending ? "Reading and scoring… (up to a minute)" : "Add and score"}
              </Button>
            </form>
          </CardContent>
        </Card>
        <Card className="gap-0 py-0 hidden border border-border bg-transparent lg:flex">
          <CardContent className="flex flex-col p-3 gap-5 p-5">
            <p className="text-sm font-semibold text-foreground">How it works</p>
            {STEPS.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-md bg-primary/10 text-primary">
                  <Icon size={18} />
                </span>
                <div>
                  <p className="text-sm font-medium text-foreground">{title}</p>
                  <p className="text-xs text-muted-foreground">{text}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
