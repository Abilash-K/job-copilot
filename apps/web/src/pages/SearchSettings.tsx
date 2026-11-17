import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { APIFY_LINKEDIN_RECOMMENDED, AppSettingsSchema, type AppSettings } from "@jc/core/browser";
import { LabeledSwitch } from "@/components/app/Toggles";
import { PageHeader } from "@/components/PageHeader";
import { SettingsNav } from "@/components/SettingsNav";
import { SectionCard as Section } from "@/components/SectionCard";
import { ErrorNote, Loading } from "@/components/States";
import { getSettings, saveSettings, type SettingsBundle } from "@/lib/ops";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/app/Notice";
import { TextField, TextAreaField } from "@/components/app/Field";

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

const APIFY_SITES = [
  ["naukri", "Naukri"],
  ["indeed", "Indeed"],
  ["wellfound", "Wellfound"],
  ["linkedin", "LinkedIn backup (runs only while the free LinkedIn connector is blocked)"],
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
        <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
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
        sticky
        actions={
          <>
            {saved && (
              <span role="status" className="text-sm text-success">
                Saved
              </span>
            )}
            <Button
              type="submit"
              form="search-settings-form"
              loading={m.isPending}
              disabled={!canSave}
            >
              {!m.isPending && <Save size={16} />}
              Save
            </Button>
          </>
        }
      />
      <SettingsNav />
      <form
        id="search-settings-form"
        className="flex max-w-4xl flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) m.mutate();
        }}
      >
        <Section
          title="Search"
          description="Every enabled source runs these queries. LinkedIn uses the first 4 for Chennai only."
        >
          <TextAreaField
            label="Queries (one per line)"
            rows={4}
            value={s.queries.join("\n")}
            onValueChange={(v) =>
              set((d) => {
                d.queries = lines(v);
              })
            }
          />
          <TextAreaField
            label="Search locations (one per line; add “(remote)” for remote searches)"
            rows={2}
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
          <TextField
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
          <TextField
            label="Title must include one of (comma-separated)"
            value={s.titleRequired.join(", ")}
            onValueChange={(v) =>
              set((d) => {
                d.titleRequired = csv(v);
              })
            }
          />
          <TextField
            label="Exclude titles containing (comma-separated)"
            value={s.titleExclude.join(", ")}
            onValueChange={(v) =>
              set((d) => {
                d.titleExclude = csv(v);
              })
            }
          />
          <TextField
            label="Allowed locations (comma-separated)"
            value={s.locations.join(", ")}
            onValueChange={(v) =>
              set((d) => {
                d.locations = csv(v);
              })
            }
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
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
            <TextField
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
          <TextAreaField
            label="Company blocklist (one per line: Name = alias, alias)"
            placeholder={"Tata Consultancy Services = TCS\nInfosys"}
            rows={3}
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
          <TextField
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
            <LabeledSwitch
              checked={s.sources.watchlist.enabled}
              onCheckedChange={(v) =>
                set((d) => {
                  d.sources.watchlist.enabled = v;
                })
              }
            >
              Company career pages (every 30 min)
            </LabeledSwitch>
            <LabeledSwitch
              checked={s.sources.linkedin.enabled}
              onCheckedChange={(v) =>
                set((d) => {
                  d.sources.linkedin.enabled = v;
                })
              }
            >
              LinkedIn (≤ {s.sources.linkedin.maxRunsPerDay} runs/day)
            </LabeledSwitch>
            <LabeledSwitch
              checked={s.sources.adzuna.enabled}
              onCheckedChange={(v) =>
                set((d) => {
                  d.sources.adzuna.enabled = v;
                })
              }
            >
              Adzuna
            </LabeledSwitch>
            <LabeledSwitch
              checked={s.sources.freehire.enabled}
              onCheckedChange={(v) =>
                set((d) => {
                  d.sources.freehire.enabled = v;
                })
              }
            >
              freehire
            </LabeledSwitch>
          </div>
        </Section>

        <Section
          title="Apify (Naukri, Indeed, Wellfound, LinkedIn backup)"
          description="Paid from Apify's free $5/month credit. A run is skipped whenever it could push this month's spend over the cap. If an actor's output stops validating, the Sources page flags it: swap the actor ID here."
        >
          <TextField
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
              <div key={k} className="flex flex-col gap-3 rounded-lg border border-border p-4">
                <LabeledSwitch
                  checked={c.enabled}
                  onCheckedChange={(v) =>
                    set((d) => {
                      d.sources.apify[k].enabled = v;
                    })
                  }
                >
                  {label}
                </LabeledSwitch>
                {k === "linkedin" && c.actorId !== APIFY_LINKEDIN_RECOMMENDED.actorId && (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="self-start"
                    onClick={() => {
                      set((d) => {
                        Object.assign(d.sources.apify.linkedin, APIFY_LINKEDIN_RECOMMENDED);
                      });
                      setInputs((x) => ({
                        ...x,
                        linkedin: JSON.stringify(APIFY_LINKEDIN_RECOMMENDED.input, null, 2),
                      }));
                    }}
                  >
                    Use recommended actor ({APIFY_LINKEDIN_RECOMMENDED.actorId})
                  </Button>
                )}
                <TextField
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
                  <TextField
                    type="number"
                    label="Max items / run"
                    value={String(c.maxItems)}
                    onValueChange={(v) =>
                      set((d) => {
                        d.sources.apify[k].maxItems = num(v, 25);
                      })
                    }
                  />
                  <TextField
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
                  <TextField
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
                <TextAreaField
                  label="Actor input (JSON; placeholders {{query}}, {{location}}, {{maxItems}}, {{days}})"
                  rows={3}
                  value={inputs[k] ?? "{}"}
                  onValueChange={(v) => setInputs((x) => ({ ...x, [k]: v }))}
                  error={inputErrors[k]}
                  textareaClassName="font-mono text-xs"
                />
              </div>
            );
          })}
        </Section>

        <Section
          id="plan"
          title="30-day plan"
          description="Weekly targets the Tracker funnel compares against (applications → screens → interviews)."
        >
          <div className="grid gap-4 sm:grid-cols-3">
            {(
              [
                ["weeklyApplications", "Applications / week"],
                ["weeklyScreens", "Screens / week"],
                ["weeklyInterviews", "Interviews / week"],
              ] as const
            ).map(([k, label]) => (
              <TextField
                key={k}
                type="number"
                inputMode="numeric"
                min={0}
                label={label}
                value={String(s.plan[k])}
                onValueChange={(v) =>
                  set((d) => {
                    d.plan[k] = Math.max(0, Math.round(num(v, d.plan[k])));
                  })
                }
              />
            ))}
          </div>
        </Section>

        <Section
          title="Scoring"
          description="Weights must add up to 100. Free models have daily limits, so scoring is batched and budgeted."
        >
          {(["technical", "experience", "behavioral", "career"] as const).map((k) => (
            <div key={k} className="grid gap-2">
              <div className="flex items-center justify-between text-sm">
                <Label id={`w-${k}`}>{k[0]!.toUpperCase() + k.slice(1)}</Label>
                <span className="text-muted-foreground tabular-nums">{w[k]}%</span>
              </div>
              <Slider
                aria-labelledby={`w-${k}`}
                step={5}
                min={0}
                max={100}
                value={[w[k]]}
                onValueChange={([v]) => setW((x) => ({ ...x!, [k]: v ?? 0 }))}
              />
            </div>
          ))}
          <p className={`text-sm ${weightSum === 100 ? "text-success" : "text-destructive"}`}>
            Total: {weightSum}%{weightSum !== 100 && " — must be 100"}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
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
            <TextField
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
          <Notice tone="danger" title="Couldn't save" description={(m.error as Error).message} />
        )}
      </form>
    </>
  );
}
