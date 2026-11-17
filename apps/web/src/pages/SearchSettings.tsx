import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Input,
  Slider,
  Switch,
  Textarea,
} from "@heroui/react";
import { Save } from "lucide-react";
import { AppSettingsSchema, type AppSettings } from "@jc/core/browser";
import { PageHeader } from "@/components/PageHeader";
import { SettingsNav } from "@/components/SettingsNav";
import { ErrorNote, Loading } from "@/components/States";
import { getSettings, saveSettings, type SettingsBundle } from "@/lib/ops";

type Weights = SettingsBundle["weights"];
const lines = (s: string) =>
  s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
const csv = (s: string) =>
  s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
const num = (s: string, fallback: number) =>
  Number.isFinite(Number(s)) && s.trim() !== "" ? Number(s) : fallback;

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card shadow="sm">
      <CardHeader className="flex-col items-start gap-1 px-5 pt-5 pb-0 md:px-6">
        <h2 className="text-medium font-semibold">{title}</h2>
        {description && <p className="text-small text-default-500">{description}</p>}
      </CardHeader>
      <CardBody className="gap-4 px-5 pt-4 pb-6 md:px-6">{children}</CardBody>
    </Card>
  );
}

const APIFY_SITES = [
  ["naukri", "Naukri"],
  ["indeed", "Indeed"],
  ["wellfound", "Wellfound"],
] as const;

export function SearchSettings() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["settings"], queryFn: getSettings });
  const [s, setS] = useState<AppSettings | null>(null);
  const [w, setW] = useState<Weights | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (q.data) {
      setS(q.data.settings);
      setW(q.data.weights);
      setInputs(
        Object.fromEntries(
          APIFY_SITES.map(([k]) => [
            k,
            JSON.stringify(q.data!.settings.sources.apify[k].input, null, 2),
          ]),
        ),
      );
    }
  }, [q.data]);

  const weightSum = w ? w.technical + w.experience + w.behavioral + w.career : 100;
  const inputErrors = useMemo(() => {
    const e: Record<string, string> = {};
    for (const [k] of APIFY_SITES) {
      try {
        const v = JSON.parse(inputs[k] || "{}");
        if (!v || typeof v !== "object" || Array.isArray(v)) e[k] = "Must be a JSON object";
      } catch {
        e[k] = "Invalid JSON";
      }
    }
    return e;
  }, [inputs]);

  const m = useMutation({
    mutationFn: async () => {
      const next = structuredClone(s!);
      for (const [k] of APIFY_SITES) next.sources.apify[k].input = JSON.parse(inputs[k] || "{}");
      const parsed = AppSettingsSchema.parse(next);
      await saveSettings(q.data!.userId, parsed, w!);
    },
    onSuccess: () => {
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
      qc.invalidateQueries({ queryKey: ["settings"] });
    },
  });

  if (q.isLoading || (q.data && !s))
    return (
      <>
        <PageHeader title="Settings" />
        <SettingsNav />
        <Loading />
      </>
    );
  if (q.error || !q.data || !s || !w)
    return (
      <>
        <PageHeader title="Settings" />
        <SettingsNav />
        <ErrorNote error={q.error} />
      </>
    );

  const set = (fn: (d: AppSettings) => void) =>
    setS((prev) => {
      const d = structuredClone(prev!);
      fn(d);
      return d;
    });
  const canSave = weightSum === 100 && Object.keys(inputErrors).length === 0;

  return (
    <>
      <PageHeader
        title="Settings"
        description="What to search for, where, and how jobs are filtered and scored."
      />
      <SettingsNav />
      <form
        className="flex flex-col gap-5 pb-24"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) m.mutate();
        }}
      >
        <Section
          title="Search"
          description="Every enabled source runs these queries. LinkedIn uses the first 4 for Chennai only."
        >
          <Textarea
            label="Queries (one per line)"
            minRows={4}
            value={s.queries.join("\n")}
            onValueChange={(v) =>
              set((d) => {
                d.queries = lines(v);
              })
            }
          />
          <Textarea
            label="Search locations (one per line; add “(remote)” for remote searches)"
            minRows={2}
            value={s.searchLocations
              .map((l) => `${l.location}${l.remote ? " (remote)" : ""}`)
              .join("\n")}
            onValueChange={(v) =>
              set((d) => {
                d.searchLocations = lines(v).map((x) => ({
                  location: x.replace(/\s*\(remote\)\s*$/i, ""),
                  remote: /\(remote\)\s*$/i.test(x),
                }));
              })
            }
          />
          <Input
            type="number"
            label="Max job age (days)"
            min={1}
            value={String(s.maxJobAgeDays)}
            onValueChange={(v) =>
              set((d) => {
                d.maxJobAgeDays = num(v, 14);
              })
            }
          />
        </Section>

        <Section
          title="Filters"
          description="Applied before any AI scoring. Filtered jobs stay visible in Inbox → Filtered out with the rule that caught them."
        >
          <Input
            label="Title must include one of (comma-separated)"
            value={s.titleRequired.join(", ")}
            onValueChange={(v) =>
              set((d) => {
                d.titleRequired = csv(v);
              })
            }
          />
          <Input
            label="Exclude titles containing (comma-separated)"
            value={s.titleExclude.join(", ")}
            onValueChange={(v) =>
              set((d) => {
                d.titleExclude = csv(v);
              })
            }
          />
          <Input
            label="Allowed locations (comma-separated)"
            value={s.locations.join(", ")}
            onValueChange={(v) =>
              set((d) => {
                d.locations = csv(v);
              })
            }
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              type="number"
              label="Max years of experience required"
              min={0}
              value={String(s.maxYearsRequired)}
              onValueChange={(v) =>
                set((d) => {
                  d.maxYearsRequired = num(v, 4);
                })
              }
            />
            <Input
              type="number"
              label="Minimum score shown in Inbox"
              min={0}
              max={100}
              value={String(s.minScoreInInbox)}
              onValueChange={(v) =>
                set((d) => {
                  d.minScoreInInbox = num(v, 0);
                })
              }
            />
          </div>
          <Textarea
            label="Company blocklist (one per line: Name = alias, alias)"
            placeholder={"Tata Consultancy Services = TCS\nInfosys"}
            minRows={3}
            value={s.companyBlocklist
              .map((b) => [b.name, b.aliases.join(", ")].filter(Boolean).join(" = "))
              .join("\n")}
            onValueChange={(v) =>
              set((d) => {
                d.companyBlocklist = lines(v).map((x) => {
                  const [name = "", al = ""] = x.split("=");
                  return { name: name.trim(), aliases: csv(al) };
                });
              })
            }
          />
          <Input
            label="Your skills (comma-separated; jobs mentioning fewer than the minimum share are filtered)"
            value={s.skills.join(", ")}
            onValueChange={(v) =>
              set((d) => {
                d.skills = csv(v);
              })
            }
            description={`Minimum overlap ${Math.round(s.minKeywordOverlap * 100)}% · leave empty to skip this filter`}
          />
        </Section>

        <Section title="Sources">
          <div className="grid gap-3 sm:grid-cols-2">
            <Switch
              isSelected={s.sources.watchlist.enabled}
              onValueChange={(v) =>
                set((d) => {
                  d.sources.watchlist.enabled = v;
                })
              }
            >
              Company career pages (every 30 min)
            </Switch>
            <Switch
              isSelected={s.sources.linkedin.enabled}
              onValueChange={(v) =>
                set((d) => {
                  d.sources.linkedin.enabled = v;
                })
              }
            >
              LinkedIn (≤ {s.sources.linkedin.maxRunsPerDay} runs/day)
            </Switch>
            <Switch
              isSelected={s.sources.adzuna.enabled}
              onValueChange={(v) =>
                set((d) => {
                  d.sources.adzuna.enabled = v;
                })
              }
            >
              Adzuna
            </Switch>
            <Switch
              isSelected={s.sources.freehire.enabled}
              onValueChange={(v) =>
                set((d) => {
                  d.sources.freehire.enabled = v;
                })
              }
            >
              freehire
            </Switch>
          </div>
        </Section>

        <Section
          title="Apify (Naukri, Indeed, Wellfound)"
          description="Paid from Apify's free $5/month credit. A run is skipped whenever it could push this month's spend over the cap."
        >
          <Input
            type="number"
            label="Monthly budget cap (USD)"
            step="0.1"
            min={0}
            max={5}
            value={String(s.sources.apify.monthlyBudgetUsd)}
            onValueChange={(v) =>
              set((d) => {
                d.sources.apify.monthlyBudgetUsd = Math.min(5, num(v, 4.5));
              })
            }
          />
          {APIFY_SITES.map(([k, label]) => {
            const c = s.sources.apify[k];
            return (
              <div key={k} className="flex flex-col gap-3 rounded-large border border-divider p-4">
                <Switch
                  isSelected={c.enabled}
                  onValueChange={(v) =>
                    set((d) => {
                      d.sources.apify[k].enabled = v;
                    })
                  }
                >
                  {label}
                </Switch>
                <Input
                  label="Actor ID"
                  placeholder="username/actor-name"
                  value={c.actorId}
                  onValueChange={(v) =>
                    set((d) => {
                      d.sources.apify[k].actorId = v.trim();
                    })
                  }
                />
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input
                    type="number"
                    label="Max items / run"
                    value={String(c.maxItems)}
                    onValueChange={(v) =>
                      set((d) => {
                        d.sources.apify[k].maxItems = num(v, 25);
                      })
                    }
                  />
                  <Input
                    type="number"
                    step="0.01"
                    label="USD per 1,000 items"
                    value={String(c.pricePer1000)}
                    onValueChange={(v) =>
                      set((d) => {
                        d.sources.apify[k].pricePer1000 = num(v, 1);
                      })
                    }
                  />
                  <Input
                    type="number"
                    step="0.001"
                    label="USD start fee"
                    value={String(c.startFeeUsd)}
                    onValueChange={(v) =>
                      set((d) => {
                        d.sources.apify[k].startFeeUsd = num(v, 0.005);
                      })
                    }
                  />
                </div>
                <Textarea
                  label="Actor input (JSON; placeholders {{query}}, {{location}}, {{maxItems}}, {{days}})"
                  minRows={3}
                  classNames={{ input: "font-mono text-tiny" }}
                  value={inputs[k] ?? "{}"}
                  onValueChange={(v) => setInputs((x) => ({ ...x, [k]: v }))}
                  isInvalid={!!inputErrors[k]}
                  errorMessage={inputErrors[k]}
                />
              </div>
            );
          })}
        </Section>

        <Section
          title="Scoring"
          description="Weights must add up to 100. Free models have daily limits, so scoring is batched and budgeted."
        >
          {(["technical", "experience", "behavioral", "career"] as const).map((k) => (
            <Slider
              key={k}
              label={k[0]!.toUpperCase() + k.slice(1)}
              step={5}
              minValue={0}
              maxValue={100}
              value={w[k]}
              onChange={(v) => setW((x) => ({ ...x!, [k]: v as number }))}
              getValue={(v) => `${v}%`}
            />
          ))}
          <p className={`text-small ${weightSum === 100 ? "text-success" : "text-danger"}`}>
            Total: {weightSum}%{weightSum !== 100 && " — must be 100"}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              type="number"
              label="Daily AI request budget"
              min={1}
              value={String(s.dailyLlmRequests)}
              onValueChange={(v) =>
                set((d) => {
                  d.dailyLlmRequests = num(v, 45);
                })
              }
            />
            <Input
              type="number"
              label="Jobs per AI request"
              min={1}
              max={10}
              value={String(s.llmBatchSize)}
              onValueChange={(v) =>
                set((d) => {
                  d.llmBatchSize = num(v, 5);
                })
              }
            />
          </div>
        </Section>

        {m.error && (
          <Alert color="danger" title="Couldn't save" description={(m.error as Error).message} />
        )}
        <div className="sticky bottom-4 z-10 flex items-center gap-3 self-start rounded-large bg-content1/90 p-2 shadow-medium backdrop-blur">
          <Button
            type="submit"
            color="primary"
            startContent={!m.isPending && <Save size={16} />}
            isLoading={m.isPending}
            isDisabled={!canSave}
          >
            Save
          </Button>
          {saved && (
            <span role="status" className="pr-2 text-small text-success">
              Saved
            </span>
          )}
        </div>
      </form>
    </>
  );
}
