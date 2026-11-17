import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Card, CardBody, Divider, Input, Textarea } from "@heroui/react";
import { Building2, ClipboardPaste, Gauge, Link2, MapPin, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { addJob, type AddJobResponse } from "@/lib/api";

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
        <Card shadow="sm">
          <CardBody className="p-5 md:p-6">
            <form onSubmit={submit} className="flex flex-col gap-5">
              <Input
                label="Job link"
                labelPlacement="outside"
                variant="bordered"
                type="url"
                inputMode="url"
                placeholder="https://…"
                value={url}
                onValueChange={setUrl}
                startContent={<Link2 size={16} className="text-default-400" />}
                description="If the page can't be read you'll be asked to paste the text."
              />
              {needsText && (
                <Alert role="status" color="warning" variant="faded" description={needsText} />
              )}
              <div className="flex items-center gap-3 text-tiny font-medium text-default-400 uppercase">
                <Divider className="flex-1" />
                or
                <Divider className="flex-1" />
              </div>
              <Textarea
                label="Job description"
                labelPlacement="outside"
                variant="bordered"
                minRows={8}
                maxRows={20}
                placeholder="Paste the full job description here"
                value={text}
                onValueChange={setText}
              />
              {showManual && (
                <div className="grid gap-5 sm:grid-cols-2">
                  <Input
                    label="Job title"
                    labelPlacement="outside"
                    variant="bordered"
                    placeholder="Business Analyst"
                    isRequired
                    value={title}
                    onValueChange={setTitle}
                    className="sm:col-span-2"
                  />
                  <Input
                    label="Company"
                    labelPlacement="outside"
                    variant="bordered"
                    placeholder="Company name"
                    value={company}
                    onValueChange={setCompany}
                    startContent={<Building2 size={16} className="text-default-400" />}
                  />
                  <Input
                    label="Location"
                    labelPlacement="outside"
                    variant="bordered"
                    placeholder="Chennai / Remote"
                    value={location}
                    onValueChange={setLocation}
                    startContent={<MapPin size={16} className="text-default-400" />}
                  />
                </div>
              )}
              {notice && (
                <Alert role="status" color="primary" variant="faded" description={notice} />
              )}
              {m.error && <Alert color="danger" description={(m.error as Error).message} />}
              <Button
                type="submit"
                color="primary"
                size="lg"
                className="font-medium"
                isLoading={m.isPending}
                isDisabled={!url && !text}
                startContent={m.isPending ? null : <ClipboardPaste size={18} />}
              >
                {m.isPending ? "Reading and scoring… (up to a minute)" : "Add and score"}
              </Button>
            </form>
          </CardBody>
        </Card>
        <Card shadow="none" className="hidden border border-divider bg-transparent lg:flex">
          <CardBody className="gap-5 p-5">
            <p className="text-small font-semibold text-foreground">How it works</p>
            {STEPS.map(({ icon: Icon, title, text }) => (
              <div key={title} className="flex gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-medium bg-primary/10 text-primary">
                  <Icon size={18} />
                </span>
                <div>
                  <p className="text-small font-medium text-foreground">{title}</p>
                  <p className="text-tiny text-default-500">{text}</p>
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>
    </>
  );
}
