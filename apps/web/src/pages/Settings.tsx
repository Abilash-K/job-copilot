import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Chip, Input, Textarea } from "@heroui/react";
import { CircleAlert, CircleCheck, FileCode2, Save, TriangleAlert, UserRound } from "lucide-react";
import { validateZones } from "@jc/core/browser";
import { InstallApp } from "@/components/InstallApp";
import { PageHeader } from "@/components/PageHeader";
import { SettingsNav } from "@/components/SettingsNav";
import { SectionCard } from "@/components/SectionCard";
import { ErrorNote, Loading } from "@/components/States";
import { getProfile, saveProfile } from "@/lib/api";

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
              <Chip
                role="status"
                color="success"
                variant="flat"
                startContent={<CircleCheck size={14} className="ml-1" />}
              >
                Saved
              </Chip>
            )}
            <Button
              type="submit"
              form="profile-form"
              color="primary"
              className="font-medium"
              isLoading={m.isPending}
              isDisabled={!q.data || (zones !== null && !zones.ok)}
              startContent={m.isPending ? null : <Save size={16} />}
            >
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
            <Textarea
              label="LaTeX source"
              labelPlacement="outside"
              variant="bordered"
              minRows={12}
              maxRows={28}
              spellCheck="false"
              value={tex}
              onValueChange={setTex}
              classNames={{ input: "font-mono text-small leading-6" }}
              isInvalid={!!zones && !zones.ok}
              errorMessage={zones && !zones.ok ? zones.errors[0] : undefined}
              description="Use % <EDIT:summary> … % </EDIT:summary> (also amazon_bullets, intern_bullets, skills)."
            />
            {zones && (
              <div
                aria-live="polite"
                className={`flex flex-col gap-2 rounded-medium border-small p-3 text-small ${
                  zones.ok
                    ? "border-success-200 bg-success-50 dark:bg-success-50/40"
                    : "border-danger-200 bg-danger-50 dark:bg-danger-50/40"
                }`}
              >
                <p
                  className={`flex flex-wrap items-center gap-2 font-medium ${zones.ok ? "text-success-700" : "text-danger-600"}`}
                >
                  {zones.ok ? <CircleCheck size={16} /> : <CircleAlert size={16} />}
                  {zones.ok
                    ? `${zones.zones.length} zone${zones.zones.length === 1 ? "" : "s"}: ${zones.zones.map((z) => z.name).join(", ") || "none"}`
                    : `${zones.errors.length} error${zones.errors.length === 1 ? "" : "s"}`}
                </p>
                {[...zones.errors.slice(1), ...zones.warnings].map((w) => (
                  <p key={w} className="flex gap-2 text-default-600">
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
            <Input
              label="Full name"
              labelPlacement="outside"
              placeholder="Your name"
              variant="bordered"
              autoComplete="name"
              value={name}
              onValueChange={setName}
              className="max-w-md"
            />
          </SectionCard>

          {m.error && (
            <Alert color="danger" title="Couldn't save" description={(m.error as Error).message} />
          )}
        </form>
      )}
    </>
  );
}
