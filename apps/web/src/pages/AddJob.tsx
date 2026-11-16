import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { NavBar } from "@/components/NavBar";
import { Button } from "@/components/Button";
import { TextField } from "@/components/TextField";
import { TextArea } from "@/components/TextArea";
import { addJob, type AddJobResponse } from "@/lib/api";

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
      <NavBar title="Add job" back />
      <form onSubmit={submit} className="mx-4 mt-2 flex flex-col gap-4 md:mx-6 md:max-w-xl">
        <TextField
          label="Job link"
          type="url"
          inputMode="url"
          placeholder="https://…"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          supportText="LinkedIn, company career pages, Naukri… If the page can't be read you'll be asked to paste the text."
        />
        {needsText && (
          <p
            role="status"
            className="rounded-kit bg-[#fff4e4] p-3 text-xs leading-5 text-[#a35a00]"
          >
            {needsText}
          </p>
        )}
        <TextArea
          label="Job description"
          rows={8}
          placeholder="Or paste the full job description here"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {showManual && (
          <>
            <TextField
              label="Job title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <TextField
              label="Company"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
            />
            <TextField
              label="Location"
              placeholder="Chennai / Remote"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </>
        )}
        {notice && (
          <p
            role="status"
            className="rounded-kit bg-highlight-lightest p-3 text-xs leading-5 text-ink-2"
          >
            {notice}
          </p>
        )}
        {m.error && (
          <p role="alert" className="text-xs text-error-dark">
            {(m.error as Error).message}
          </p>
        )}
        <Button type="submit" block disabled={m.isPending || (!url && !text)}>
          {m.isPending ? "Reading and scoring… (up to a minute)" : "Add and score"}
        </Button>
      </form>
    </>
  );
}
