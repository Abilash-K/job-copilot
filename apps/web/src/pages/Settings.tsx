import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Avatar,
  Button,
  Card,
  CardBody,
  CardHeader,
  Chip,
  Divider,
  Input,
  Switch,
  Textarea,
} from "@heroui/react";
import {
  CircleAlert,
  CircleCheck,
  FileCode2,
  LogOut,
  Moon,
  Save,
  Sun,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import { validateZones } from "@jc/core/browser";
import { PageHeader } from "@/components/PageHeader";
import { SettingsNav } from "@/components/SettingsNav";
import { ErrorNote, Loading } from "@/components/States";
import { useTheme } from "@/components/theme";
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

function Section({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card shadow="sm">
      <CardHeader className="items-start gap-3 px-5 pt-5 pb-0 md:px-6">
        <span className="grid size-9 shrink-0 place-items-center rounded-medium bg-primary/10 text-primary">
          {icon}
        </span>
        <div>
          <h2 className="text-medium font-semibold text-foreground">{title}</h2>
          <p className="text-small text-default-500">{description}</p>
        </div>
      </CardHeader>
      <CardBody className="gap-5 px-5 pt-5 pb-6 md:px-6">{children}</CardBody>
    </Card>
  );
}

export function Settings() {
  const { session } = useAuth();
  const { theme, setTheme } = useTheme();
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
  const email = session?.user.email ?? "";

  return (
    <>
      <PageHeader title="Settings" description="Your facts bank, master resume and account." />
      <SettingsNav />
      {q.isLoading ? (
        <Loading rows={2} />
      ) : q.error ? (
        <ErrorNote error={q.error} />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <form
            className="flex min-w-0 flex-col gap-6"
            onSubmit={(e) => {
              e.preventDefault();
              m.mutate();
            }}
          >
            <Section
              icon={<UserRound size={18} />}
              title="Profile"
              description="Everything the scorer and tailor may claim about you."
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
              <Textarea
                label="Facts bank (Markdown)"
                labelPlacement="outside"
                variant="bordered"
                minRows={12}
                maxRows={28}
                value={facts}
                onValueChange={setFacts}
                classNames={{ input: "font-mono text-small leading-6" }}
                description="Anything not here is reported as a gap, never invented."
              />
            </Section>

            <Section
              icon={<FileCode2 size={18} />}
              title="Master resume (.tex)"
              description="Mark editable zones; everything outside them is locked."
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
            </Section>

            <Card
              shadow="md"
              isBlurred
              className="sticky bottom-4 z-10 border-small border-divider bg-background/80"
            >
              <CardBody className="flex-row items-center gap-3 px-4 py-3">
                <Button
                  type="submit"
                  color="primary"
                  className="font-medium"
                  isLoading={m.isPending}
                  isDisabled={zones !== null && !zones.ok}
                  startContent={m.isPending ? null : <Save size={16} />}
                >
                  {m.isPending ? "Saving…" : "Save"}
                </Button>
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
                {m.error && (
                  <span role="alert" className="text-small text-danger">
                    {(m.error as Error).message}
                  </span>
                )}
              </CardBody>
            </Card>
          </form>

          <div className="flex flex-col gap-6">
            <Card shadow="sm">
              <CardBody className="gap-4 p-5">
                <div className="flex items-center gap-3">
                  <Avatar name={email.slice(0, 1).toUpperCase()} color="primary" />
                  <div className="min-w-0">
                    <p className="text-tiny text-default-500">Signed in as</p>
                    <p className="text-small font-medium break-all text-foreground">{email}</p>
                  </div>
                </div>
                <Divider />
                <Switch
                  size="sm"
                  isSelected={theme === "dark"}
                  onValueChange={(on) => setTheme(on ? "dark" : "light")}
                  thumbIcon={({ isSelected, className }) =>
                    isSelected ? (
                      <Moon size={12} className={className} />
                    ) : (
                      <Sun size={12} className={className} />
                    )
                  }
                >
                  Dark mode
                </Switch>
                <Button
                  variant="flat"
                  color="danger"
                  startContent={<LogOut size={16} />}
                  onPress={() => supabase?.auth.signOut()}
                >
                  Sign out
                </Button>
              </CardBody>
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
