import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, FileCode2, Save, TriangleAlert, UserRound } from "lucide-react";
import { validateZones } from "@jc/core/browser";
import { InstallApp } from "@/components/InstallApp";
import { PageHeader } from "@/components/PageHeader";
import { SettingsNav } from "@/components/SettingsNav";
import { SectionCard } from "@/components/SectionCard";
import { ErrorNote, Loading } from "@/components/States";
import { getProfile, saveProfile } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Notice } from "@/components/app/Notice";
import { TextField, TextAreaField } from "@/components/app/Field";

export function Settings() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["profile"], queryFn: getProfile });
  const [name, setName] = useState("");
  const [tex, setTex] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (q.data) {
      setName(q.data.full_name ?? "");
      setTex(q.data.master_resume_tex ?? "");
    }
  }, [q.data]);

  const zones = useMemo(() => (tex.trim() ? validateZones(tex) : null), [tex]);
  const m = useMutation({
    mutationFn: () => saveProfile(q.data!.user_id, { full_name: name, master_resume_tex: tex }),
    onSuccess: () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
  });

  return (
    <>
      <PageHeader
        title="Settings"
        description="Your master resume and profile."
        sticky
        actions={
          <>
            {saved && (
              <Badge variant="success" role="status">
                <CircleCheck size={14} className="ml-1" />
                Saved
              </Badge>
            )}
            <Button
              type="submit"
              form="profile-form"
              className="font-medium"
              loading={m.isPending}
              disabled={!q.data || (zones !== null && !zones.ok)}
            >
              {m.isPending ? null : <Save size={16} />}
              {m.isPending ? "Saving…" : "Save"}
            </Button>
          </>
        }
      />
      <SettingsNav />
      <div className="mb-5 max-w-4xl empty:hidden">
        <InstallApp />
      </div>
      {q.isLoading ? (
        <Loading rows={2} />
      ) : q.error ? (
        <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <form
          id="profile-form"
          className="flex max-w-4xl min-w-0 flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            m.mutate();
          }}
        >
          <SectionCard
            icon={<FileCode2 size={18} />}
            title="Master resume (.tex)"
            description="Your resume is the source of truth: tailoring only rewords, reorders or trims what's in it, inside the % <EDIT:…> zones."
          >
            <TextAreaField
              label="LaTeX source"
              rows={12}
              spellCheck="false"
              value={tex}
              onValueChange={setTex}
              error={zones && !zones.ok ? zones.errors[0] : undefined}
              textareaClassName="font-mono text-sm leading-6"
              description="Use % <EDIT:summary> … % </EDIT:summary> (also amazon_bullets, intern_bullets, skills)."
            />
            {zones && (
              <div
                aria-live="polite"
                className={`flex flex-col gap-2 rounded-md border p-3 text-sm ${
                  zones.ok
                    ? "border-success/30 bg-success/5 dark:bg-success/5"
                    : "border-destructive/40 bg-destructive/5 dark:bg-destructive/5"
                }`}
              >
                <p
                  className={`flex flex-wrap items-center gap-2 font-medium ${zones.ok ? "text-success" : "text-destructive"}`}
                >
                  {zones.ok ? <CircleCheck size={16} /> : <CircleAlert size={16} />}
                  {zones.ok
                    ? `${zones.zones.length} zone${zones.zones.length === 1 ? "" : "s"}: ${zones.zones.map((z) => z.name).join(", ") || "none"}`
                    : `${zones.errors.length} error${zones.errors.length === 1 ? "" : "s"}`}
                </p>
                {[...zones.errors.slice(1), ...zones.warnings].map((w) => (
                  <p key={w} className="flex gap-2 text-foreground/75">
                    <TriangleAlert size={14} className="mt-0.5 shrink-0 text-warning" />
                    {w}
                  </p>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard
            icon={<UserRound size={18} />}
            title="Profile"
            description="Used in the cover letter header."
          >
            <TextField
              label="Full name"
              placeholder="Your name"
              autoComplete="name"
              value={name}
              onValueChange={setName}
              className="max-w-md"
            />
          </SectionCard>

          {m.error && (
            <Notice tone="danger" title="Couldn't save" description={(m.error as Error).message} />
          )}
        </form>
      )}
    </>
  );
}
