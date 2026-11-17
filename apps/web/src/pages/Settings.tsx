import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, Save } from "lucide-react";
import { validateZones } from "@jc/core/browser";
import { InstallApp } from "@/components/InstallApp";
import { PageHeader } from "@/components/PageHeader";
import { SettingsNav } from "@/components/SettingsNav";
import { SectionCard } from "@/components/SectionCard";
import { ErrorNote, Loading } from "@/components/States";
import { getProfile, saveProfile } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { TextField, TextAreaField } from "@/components/app/Field";

export function Settings() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["profile"], queryFn: getProfile });
  const [name, setName] = useState("");
  const [tex, setTex] = useState("");

  useEffect(() => {
    if (q.data) {
      setName(q.data.full_name ?? "");
      setTex(q.data.master_resume_tex ?? "");
    }
  }, [q.data]);

  const zones = useMemo(() => (tex.trim() ? validateZones(tex) : null), [tex]);
  const m = useMutation({
    meta: { errorTitle: "Couldn't save your profile", success: "Profile saved" },
    mutationFn: () => saveProfile(q.data!.user_id, { full_name: name, master_resume_tex: tex }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["profile"] });
    },
  });

  return (
    <>
      <PageHeader
        title="Settings"
        description="Your name and résumé."
        sticky
        actions={
          <>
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
            title="Your name"
            description="Goes on your cover letters and in file names, like Aishwarya_Ramakrishnan_Resume.pdf."
          >
            <TextField
              label="Full name"
              placeholder="First and last name"
              autoComplete="name"
              value={name}
              onValueChange={setName}
              className="max-w-md"
            />
          </SectionCard>

          <SectionCard
            title="Your résumé"
            description="Tailoring only rewords, reorders or trims the sections you mark as editable. Nothing is ever added."
          >
            <TextAreaField
              label="Résumé (LaTeX)"
              rows={12}
              spellCheck="false"
              value={tex}
              onValueChange={setTex}
              error={zones && !zones.ok ? zones.errors[0] : undefined}
              textareaClassName="font-mono text-sm leading-6"
              description="Mark an editable section with % <EDIT:summary> … % </EDIT:summary>."
            />
            {zones && (
              <div aria-live="polite" className="grid gap-1 text-sm">
                <p
                  className={`flex items-center gap-2 font-medium ${zones.ok ? "text-success" : "text-destructive"}`}
                >
                  {zones.ok ? (
                    <CircleCheck className="size-4" />
                  ) : (
                    <CircleAlert className="size-4" />
                  )}
                  {zones.ok
                    ? `${zones.zones.length} editable section${zones.zones.length === 1 ? "" : "s"}: ${zones.zones.map((z) => z.name).join(", ") || "none"}`
                    : `${zones.errors.length} problem${zones.errors.length === 1 ? "" : "s"} to fix before saving`}
                </p>
                {[...zones.errors.slice(1), ...zones.warnings].map((w) => (
                  <p key={w} className="text-muted-foreground">
                    {w}
                  </p>
                ))}
              </div>
            )}
          </SectionCard>
        </form>
      )}
    </>
  );
}
