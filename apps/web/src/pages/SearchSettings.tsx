import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Save } from "lucide-react";
import { APIFY_LINKEDIN_RECOMMENDED, AppSettingsSchema, type AppSettings } from "@jc/core/browser";
import { LabeledSwitch } from "@/components/app/Toggles";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { PageHeader } from "@/components/PageHeader";
import { SettingsNav } from "@/components/SettingsNav";
import { SectionCard as Section } from "@/components/SectionCard";
import { ErrorNote, Loading } from "@/components/States";
import { getSettings, saveSettings, type SettingsBundle } from "@/lib/ops";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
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

const WEIGHT_LABEL = {
  technical: "Skills",
  experience: "Experience",
  behavioral: "Soft skills",
  career: "Career fit",
} as const;

const APIFY_SITES = [
  ["naukri", "Naukri"],
  ["indeed", "Indeed"],
  ["wellfound", "Wellfound"],
  ["linkedin", "LinkedIn backup · only used when LinkedIn blocks us"],
] as const;

export function SearchSettings() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["settings"], queryFn: getSettings });
  const [s, setS] = useState<AppSettings | null>(null);
  const [w, setW] = useState<Weights | null>(null);
  const [inputs, setInputs] = useState<Record<string, string>>({});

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
    meta: { errorTitle: "Couldn't save settings", success: "Settings saved" },
    mutationFn: async () => {
      const next = structuredClone(s!);
      for (const [k] of APIFY_SITES) next.sources.apify[k].input = JSON.parse(inputs[k] || "{}");
      const parsed = AppSettingsSchema.parse(next);
      await saveSettings(q.data!.userId, parsed, w!);
    },
    onSuccess: () => {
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
        description="What to look for and how matches are picked."
        sticky
        actions={
          <>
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
          title="What you're looking for"
          description="We search every site for these job titles, in these places."
        >
          <TextAreaField
            label="Job titles"
            description="One per line."
            rows={4}
            value={s.queries.join("\n")}
            onValueChange={(v) =>
              set((d) => {
                d.queries = lines(v);
              })
            }
          />
          <TextAreaField
            label="Places"
            description="One per line. Add “(remote)” for remote jobs."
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
            label="Ignore jobs older than (days)"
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
          description="Jobs that don't pass go to Inbox → Filtered out, with the reason."
        >
          <TextField
            label="Only titles with"
            description="Comma-separated, e.g. analyst"
            value={s.titleRequired.join(", ")}
            onValueChange={(v) =>
              set((d) => {
                d.titleRequired = csv(v);
              })
            }
          />
          <TextField
            label="Skip titles with"
            description="Comma-separated, e.g. senior, lead, sales"
            value={s.titleExclude.join(", ")}
            onValueChange={(v) =>
              set((d) => {
                d.titleExclude = csv(v);
              })
            }
          />
          <TextField
            label="Only these locations"
            description="Comma-separated"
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
              label="Skip jobs asking for more than (years)"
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
              label="Hide matches scoring below"
              description="0–100"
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
            label="Companies to skip"
            description="One per line. Other names go after “=”, e.g. Tata Consultancy Services = TCS"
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
            label="Your skills"
            value={s.skills.join(", ")}
            onValueChange={(v) =>
              set((d) => {
                d.skills = csv(v);
              })
            }
            description={`Comma-separated. Jobs mentioning under ${Math.round(s.minKeywordOverlap * 100)}% of these are skipped. Leave empty to turn off.`}
          />
        </Section>

        <Section
          title="Where to look"
          description="Free sources. Paid job boards are under Advanced."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <LabeledSwitch
              checked={s.sources.watchlist.enabled}
              onCheckedChange={(v) =>
                set((d) => {
                  d.sources.watchlist.enabled = v;
                })
              }
            >
              Company career pages · checked every 30 min
            </LabeledSwitch>
            <LabeledSwitch
              checked={s.sources.linkedin.enabled}
              onCheckedChange={(v) =>
                set((d) => {
                  d.sources.linkedin.enabled = v;
                })
              }
            >
              LinkedIn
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
              Freehire
            </LabeledSwitch>
          </div>
        </Section>

        <Section
          id="plan"
          title="Weekly goals"
          description="Your Tracker compares each week against these."
        >
          <div className="grid gap-4 sm:grid-cols-3">
            {(
              [
                ["weeklyApplications", "Applications"],
                ["weeklyScreens", "Screening calls"],
                ["weeklyInterviews", "Interviews"],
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
          title="How matches are scored"
          description="How much each part counts toward the match score. Must add up to 100%."
        >
          {(["technical", "experience", "behavioral", "career"] as const).map((k) => (
            <div key={k} className="grid gap-2">
              <div className="flex items-center justify-between text-sm">
                <Label id={`w-${k}`}>{WEIGHT_LABEL[k]}</Label>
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
            Total {weightSum}%{weightSum !== 100 && " · must be 100%"}
          </p>
        </Section>
        <Collapsible className="rounded-xl border bg-card shadow-sm">
          <CollapsibleTrigger className="group flex w-full items-center justify-between p-6 text-left">
            <span>
              <span className="block font-semibold">Advanced</span>
              <span className="text-sm text-muted-foreground">Paid job boards and AI limits</span>
            </span>
            <ChevronDown className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent className="flex flex-col gap-6 px-6 pb-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                type="number"
                label="AI scoring requests per day"
                description="Free AI models have daily limits. Extra jobs wait until tomorrow."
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
                label="Jobs scored per request"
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
            <div className="flex flex-col gap-4 rounded-lg border p-4">
              <div>
                <h3 className="font-medium">Paid job boards</h3>
                <p className="text-sm text-muted-foreground">
                  Naukri, Indeed, Wellfound and a LinkedIn backup, through Apify's free $5 monthly
                  credit. They pause automatically before the limit.
                </p>
              </div>
              <TextField
                type="number"
                label="Monthly limit (USD)"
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
                        Use the recommended actor
                      </Button>
                    )}
                    <TextField
                      label="Apify actor"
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
                        label="Jobs per search"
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
                        label="Price per 1,000 jobs (USD)"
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
                        label="Fee per run (USD)"
                        value={String(c.startFeeUsd)}
                        onValueChange={(v) =>
                          set((d) => {
                            d.sources.apify[k].startFeeUsd = num(v, 0.005);
                          })
                        }
                      />
                    </div>
                    <TextAreaField
                      label="Actor settings (JSON)"
                      description="Placeholders: {{query}}, {{location}}, {{maxItems}}, {{days}}"
                      rows={3}
                      value={inputs[k] ?? "{}"}
                      onValueChange={(v) => setInputs((x) => ({ ...x, [k]: v }))}
                      error={inputErrors[k]}
                      textareaClassName="font-mono text-xs"
                    />
                  </div>
                );
              })}
            </div>
          </CollapsibleContent>
        </Collapsible>
      </form>
    </>
  );
}
