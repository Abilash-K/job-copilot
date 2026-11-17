import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  ClipboardPaste,
  FileText,
  Gauge,
  Info,
  Link2,
  MapPin,
  TriangleAlert,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { addJob, type AddJobResponse } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FieldGroup, FieldSeparator } from "@/components/ui/field";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { TextField, TextAreaField } from "@/components/app/Field";

const STEPS = [
  {
    icon: Link2,
    title: "Paste a link or the text",
    text: "LinkedIn, company career pages, Naukri…",
  },
  {
    icon: FileText,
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
    meta: { errorTitle: "Couldn't add the job" },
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
      <PageHeader
        title="Add job"
        description="Found a job yourself? See how well it matches."
        back="/"
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <Card>
          <CardHeader>
            <CardTitle>Job details</CardTitle>
            <CardDescription>Paste a link, or the description itself.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit}>
              <FieldGroup>
                <TextField
                  label="Job link"
                  type="url"
                  inputMode="url"
                  placeholder="https://…"
                  value={url}
                  onValueChange={setUrl}
                  startIcon={<Link2 />}
                  description="If the page can't be read you'll be asked to paste the text."
                />
                {needsText && (
                  <Alert role="status">
                    <TriangleAlert />
                    <AlertDescription>{needsText}</AlertDescription>
                  </Alert>
                )}
                <FieldSeparator>Or</FieldSeparator>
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
                      startIcon={<Building2 />}
                    />
                    <TextField
                      label="Location"
                      placeholder="Chennai / Remote"
                      value={location}
                      onValueChange={setLocation}
                      startIcon={<MapPin />}
                    />
                  </div>
                )}
                {notice && (
                  <Alert role="status">
                    <Info />
                    <AlertDescription>{notice}</AlertDescription>
                  </Alert>
                )}
                <Button
                  type="submit"
                  className="w-full sm:w-auto sm:self-start"
                  loading={m.isPending}
                  disabled={!url && !text}
                >
                  {m.isPending ? null : <ClipboardPaste />}
                  {m.isPending ? "Reading and scoring… (up to a minute)" : "Add and score"}
                </Button>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
        <Card className="hidden lg:flex">
          <CardHeader>
            <CardTitle>How it works</CardTitle>
          </CardHeader>
          <CardContent>
            <ItemGroup className="gap-1">
              {STEPS.map(({ icon: Icon, title, text }) => (
                <Item key={title} size="sm" className="px-0">
                  <ItemMedia variant="icon">
                    <Icon />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle>{title}</ItemTitle>
                    <ItemDescription>{text}</ItemDescription>
                  </ItemContent>
                </Item>
              ))}
            </ItemGroup>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
