import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { validateZones } from "@jc/core/browser";
import { NavBar } from "@/components/NavBar";
import { Button } from "@/components/Button";
import { TextArea } from "@/components/TextArea";
import { TextField } from "@/components/TextField";
import { ErrorNote, Loading } from "@/components/States";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { getProfile, saveProfile } from "@/lib/api";

const FACTS_TEMPLATE = `# Candidate facts (the only source of truth for scoring and tailoring)

## Identity
- Name:
- Location: Chennai, Tamil Nadu, India
- Languages: English (fluent), Tamil (native)

## Education
- MBA, Business Analytics — <institution> (<years>)

## Experience
- <Title> — Amazon (<dates>)
  - <fact with real numbers>
- Business Analyst Intern — <company> (<dates>)
  - <fact>

## Skills
- Primary:
- Secondary:
- Tools:

## Certifications

## Deal-breakers
- Relocation outside Chennai
`;

export function Settings() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["profile"], queryFn: getProfile });
  const [name, setName] = useState("");
  const [facts, setFacts] = useState("");
  const [tex, setTex] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (q.data) {
      setName(q.data.full_name ?? "");
      setFacts(q.data.profile_md || FACTS_TEMPLATE);
      setTex(q.data.master_resume_tex ?? "");
    }
  }, [q.data]);

  const zones = useMemo(() => (tex.trim() ? validateZones(tex) : null), [tex]);
  const m = useMutation({
    mutationFn: () =>
      saveProfile(q.data!.user_id, { full_name: name, profile_md: facts, master_resume_tex: tex }),
    onSuccess: () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
  });

  return (
    <>
      <NavBar title="Settings" />
      {q.isLoading ? (
        <Loading />
      ) : q.error ? (
        <ErrorNote error={q.error} />
      ) : (
        <form
          className="mx-4 flex flex-col gap-6 pb-8 md:mx-6 md:max-w-3xl"
          onSubmit={(e) => {
            e.preventDefault();
            m.mutate();
          }}
        >
          <section className="flex flex-col gap-4">
            <h2 className="text-sm font-bold">Profile</h2>
            <TextField
              label="Full name"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <TextArea
              label="Facts bank (Markdown)"
              rows={14}
              className="font-mono"
              value={facts}
              onChange={(e) => setFacts(e.target.value)}
              supportText="Everything the scorer and tailor may claim about you. Anything not here is reported as a gap, never invented."
            />
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-sm font-bold">Master resume (.tex)</h2>
            <TextArea
              label="LaTeX source"
              rows={14}
              spellCheck={false}
              value={tex}
              onChange={(e) => setTex(e.target.value)}
              error={zones && !zones.ok ? zones.errors[0] : undefined}
              supportText="Mark editable zones with % <EDIT:summary> … % </EDIT:summary> (also amazon_bullets, intern_bullets, skills). Everything outside the zones is locked."
            />
            {zones && (
              <div className="rounded-kit bg-surface p-3 text-xs leading-5" aria-live="polite">
                <p className={zones.ok ? "text-[#298267]" : "text-error-dark"}>
                  {zones.ok
                    ? `✓ ${zones.zones.length} zone${zones.zones.length === 1 ? "" : "s"}: ${zones.zones.map((z) => z.name).join(", ") || "none"}`
                    : `✗ ${zones.errors.length} error(s)`}
                </p>
                {[...zones.errors.slice(1), ...zones.warnings].map((w) => (
                  <p key={w} className="text-ink-3">
                    • {w}
                  </p>
                ))}
              </div>
            )}
          </section>

          <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] flex items-center gap-3 bg-white py-2 md:bottom-0">
            <Button type="submit" disabled={m.isPending || (zones !== null && !zones.ok)}>
              {m.isPending ? "Saving…" : "Save"}
            </Button>
            {saved && (
              <span role="status" className="text-xs text-[#298267]">
                Saved
              </span>
            )}
            {m.error && (
              <span role="alert" className="text-xs text-error-dark">
                {(m.error as Error).message}
              </span>
            )}
          </div>

          <section className="flex flex-col gap-3 rounded-kit border border-line-2 p-4">
            <p className="text-xs font-bold text-ink-2">Signed in as</p>
            <p className="break-all text-sm text-ink">{session?.user.email}</p>
            <Button type="button" variant="secondary" onClick={() => supabase?.auth.signOut()}>
              Sign out
            </Button>
          </section>
        </form>
      )}
    </>
  );
}
