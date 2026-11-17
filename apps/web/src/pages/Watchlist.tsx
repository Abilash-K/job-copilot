import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Plus, ScanSearch, Trash2 } from "lucide-react";
import seed from "../../../../packages/sources/src/watchlist/seed-proposal.json";
import { parseImportList } from "../../../../packages/sources/src/watchlist/bulk";
import { LabeledCheckbox, LabeledSwitch } from "@/components/app/Toggles";
import { SelectField, TextAreaField, TextField } from "@/components/app/Field";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { SettingsNav } from "@/components/SettingsNav";
import { ErrorNote, Loading } from "@/components/States";
import { ago } from "@/lib/format";
import {
  addWatch,
  deleteWatch,
  detectAts,
  listWatchlist,
  updateWatch,
  type DetectedRow,
  type WatchRow,
} from "@/lib/ops";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldDescription, FieldGroup } from "@/components/ui/field";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tip } from "@/components/app/Tip";

const ATS: WatchRow["ats"][] = ["greenhouse", "lever", "ashby", "smartrecruiters", "workable"];
type Seed = {
  company: string;
  ats: WatchRow["ats"];
  boardSlug: string;
  careersUrl: string;
  openJobs: number;
  matchingNow: number;
  notes: string;
};
const SEED = seed as Seed[];
/** SmartRecruiters' robots.txt disallows crawlers; the owner decides per company. */
const robotsWarning = (ats: string) => ats === "smartrecruiters";
const keyOf = (w: { ats?: string; board_slug?: string; boardSlug?: string }) =>
  `${w.ats}:${w.board_slug ?? w.boardSlug}`;

export function Watchlist() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["watchlist"], queryFn: listWatchlist });
  const refresh = () => qc.invalidateQueries({ queryKey: ["watchlist"] });
  const [adding, setAdding] = useState(false);
  const have = useMemo(() => new Set((q.data ?? []).map(keyOf)), [q.data]);

  const toggle = useMutation({
    meta: { errorTitle: "Couldn't update the company" },
    mutationFn: (v: { id: string; enabled: boolean }) => updateWatch(v.id, { enabled: v.enabled }),
    onSettled: refresh,
  });
  const remove = useMutation({
    meta: { errorTitle: "Couldn't remove the company" },
    mutationFn: (w: WatchRow) => deleteWatch(w.id),
    onSuccess: (_d, w) =>
      toast.success(`Removed ${w.company}`, {
        action: {
          label: "Undo",
          onClick: () =>
            void addWatch({
              company: w.company,
              ats: w.ats,
              board_slug: w.board_slug,
              ...(w.careers_url ? { careers_url: w.careers_url } : {}),
            }).then(refresh),
        },
      }),
    onSettled: refresh,
  });

  return (
    <>
      <PageHeader title="Settings" description="Company career pages, polled every 30 minutes." />
      <SettingsNav />
      <div className="pb-16">
        {q.isLoading ? (
          <Loading />
        ) : q.error ? (
          <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
        ) : !q.data!.length ? (
          <EmptyState
            icon={Building2}
            title="No companies yet"
            action={
              <Button onClick={() => setAdding(true)}>
                <Plus /> Add companies
              </Button>
            }
          >
            Pick from suggested Chennai / India-remote employers, or paste careers-page links.
          </EmptyState>
        ) : (
          <Card className="gap-0 pb-0">
            <CardHeader className="pb-4">
              <CardTitle>
                <h2>
                  Watching {q.data!.length} {q.data!.length === 1 ? "company" : "companies"}
                </h2>
              </CardTitle>
              <CardDescription>We keep only analyst roles in your locations.</CardDescription>
              <CardAction>
                <Button size="sm" onClick={() => setAdding(true)}>
                  <Plus /> Add companies
                </Button>
              </CardAction>
            </CardHeader>
            <CardContent className="px-0">
              <Table aria-label="Watchlist">
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Company</TableHead>
                    <TableHead>Job board</TableHead>
                    <TableHead>Last poll</TableHead>
                    <TableHead>On</TableHead>
                    <TableHead className="pr-6">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {q.data!.map((w) => (
                    <TableRow key={w.id}>
                      <TableHead scope="row" className="pl-6 font-medium text-foreground">
                        {w.company}
                      </TableHead>
                      <TableCell className="text-muted-foreground">{w.ats}</TableCell>
                      <TableCell>
                        {w.last_error ? (
                          <Tip content={w.last_error} className="max-w-sm">
                            <Badge variant="danger">Error {ago(w.last_polled)}</Badge>
                          </Tip>
                        ) : (
                          <span className="text-muted-foreground">
                            {w.last_polled ? ago(w.last_polled) : "Not yet"}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <LabeledSwitch
                          aria-label={`Poll ${w.company}`}
                          checked={w.enabled}
                          onCheckedChange={(v) => toggle.mutate({ id: w.id, enabled: v })}
                        />
                      </TableCell>
                      <TableCell className="pr-6 text-right">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${w.company}`}
                          onClick={() => remove.mutate(w)}
                        >
                          <Trash2 />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </div>
      <AddCompaniesDialog
        open={adding}
        onOpenChange={setAdding}
        have={have}
        onAdded={() => {
          void refresh();
          setAdding(false);
        }}
      />
    </>
  );
}

/** One place to add companies: suggestions, pasted careers URLs (ATS detected), or by hand. */
function AddCompaniesDialog({
  open,
  onOpenChange,
  have,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  have: Set<string>;
  onAdded: () => void;
}) {
  const suggestions = SEED.filter((s) => !have.has(keyOf(s)));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add companies</DialogTitle>
          <DialogDescription>
            Works with companies hiring through Greenhouse, Lever, Ashby, SmartRecruiters or
            Workable.
          </DialogDescription>
        </DialogHeader>
        <Tabs defaultValue={suggestions.length ? "suggested" : "paste"}>
          <TabsList className="w-full">
            <TabsTrigger value="suggested">Suggested</TabsTrigger>
            <TabsTrigger value="paste">Paste URLs</TabsTrigger>
            <TabsTrigger value="manual">Manual</TabsTrigger>
          </TabsList>
          <TabsContent value="suggested" className="pt-2">
            <Suggested suggestions={suggestions} onAdded={onAdded} />
          </TabsContent>
          <TabsContent value="paste" className="pt-2">
            <BulkImport have={have} onAdded={onAdded} />
          </TabsContent>
          <TabsContent value="manual" className="pt-2">
            <ManualAdd onAdded={onAdded} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function Suggested({ suggestions, onAdded }: { suggestions: Seed[]; onAdded: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const add = useMutation({
    meta: { errorTitle: "Couldn't add the companies" },
    mutationFn: async () => {
      const chosen = suggestions.filter((x) => picked.has(x.boardSlug));
      for (const s of chosen)
        await addWatch({
          company: s.company,
          ats: s.ats,
          board_slug: s.boardSlug,
          careers_url: s.careersUrl,
        });
      return chosen.length;
    },
    onSuccess: (n) => {
      toast.success(`Added ${n} ${n === 1 ? "company" : "companies"}`);
      setPicked(new Set());
      onAdded();
    },
  });
  if (!suggestions.length)
    return <p className="py-6 text-center text-sm text-muted-foreground">You've added them all.</p>;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Checked and hiring in Chennai or remote India.
        </p>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            setPicked(
              new Set(suggestions.filter((s) => !robotsWarning(s.ats)).map((s) => s.boardSlug)),
            )
          }
        >
          Select all
        </Button>
      </div>
      <ul className="max-h-80 divide-y overflow-y-auto rounded-md border">
        {suggestions.map((s) => (
          <li key={s.boardSlug} className="px-3 py-2.5">
            <LabeledCheckbox
              aria-label={`Add ${s.company}`}
              checked={picked.has(s.boardSlug)}
              onCheckedChange={(v) =>
                setPicked((p) => {
                  const n = new Set(p);
                  if (v) n.add(s.boardSlug);
                  else n.delete(s.boardSlug);
                  return n;
                })
              }
            >
              <span className="flex flex-col">
                <span>{s.company}</span>
                <span className="text-xs text-muted-foreground">
                  {s.matchingNow} analyst {s.matchingNow === 1 ? "role" : "roles"} open now
                  {robotsWarning(s.ats) && " · their site asks bots not to crawl"}
                </span>
              </span>
            </LabeledCheckbox>
          </li>
        ))}
      </ul>
      <Button
        className="self-end"
        disabled={picked.size === 0}
        loading={add.isPending}
        onClick={() => add.mutate()}
      >
        Add {picked.size || ""} selected
      </Button>
    </div>
  );
}

const BATCH = 2;
type BulkRow = DetectedRow & { key: string; picked: boolean; dup: boolean };

/**
 * Paste careers URLs → detect each ATS (server-side, 2 per call: a slow ATS can take ~60 s and
 * Edge Functions stop at ~150 s) → review → add the ones you pick.
 */
function BulkImport({ have, onAdded }: { have: Set<string>; onAdded: () => void }) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<BulkRow[]>([]);
  const [done, setDone] = useState(0);
  const lines = useMemo(() => parseImportList(text), [text]);

  const detect = useMutation({
    meta: { errorTitle: "Couldn't check those pages" },
    mutationFn: async () => {
      setRows([]);
      setDone(0);
      const out: BulkRow[] = [];
      for (let i = 0; i < lines.length; i += BATCH) {
        const res = await detectAts(lines.slice(i, i + BATCH));
        for (const r of res) {
          const dup = !!r.ats && have.has(`${r.ats}:${r.boardSlug}`);
          out.push({ ...r, key: `${r.url}#${out.length}`, dup, picked: r.ok && !dup });
        }
        setRows([...out]);
        setDone(Math.min(lines.length, i + BATCH));
      }
      return out;
    },
  });
  const add = useMutation({
    meta: { errorTitle: "Couldn't add the companies" },
    mutationFn: async () => {
      const chosen = rows.filter((x) => x.picked && x.ok && !x.dup);
      for (const r of chosen)
        await addWatch({
          company: r.company.trim() || r.boardSlug!,
          ats: r.ats!,
          board_slug: r.boardSlug!,
          careers_url: r.url,
        });
      return chosen.length;
    },
    onSuccess: (n) => {
      toast.success(`Added ${n} ${n === 1 ? "company" : "companies"}`);
      setRows([]);
      setText("");
      onAdded();
    },
  });
  const picked = rows.filter((r) => r.picked && r.ok && !r.dup).length;
  const patch = (key: string, p: Partial<BulkRow>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));

  return (
    <div className="flex flex-col gap-3">
      <TextAreaField
        rows={4}
        placeholder={"https://careers.freshworks.com\nZoho, https://www.zoho.com/careers"}
        value={text}
        onValueChange={setText}
        description={`${lines.length} URL${lines.length === 1 ? "" : "s"} · one per line, optionally “Company, URL” (max 50)`}
        label="Careers URLs"
        hideLabel
        textareaClassName="font-mono text-xs"
      />
      <Button
        variant="outline"
        className="self-start"
        loading={detect.isPending}
        disabled={!lines.length}
        onClick={() => detect.mutate()}
      >
        {!detect.isPending && <ScanSearch />}
        {detect.isPending ? `Checking ${done}/${lines.length}…` : "Check links"}
      </Button>
      {rows.length > 0 && (
        <>
          <ul className="divide-y rounded-md border" aria-label="Detection results">
            {rows.map((r) => (
              <li key={r.key} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
                <LabeledCheckbox
                  aria-label={`Add ${r.company}`}
                  checked={r.picked && r.ok && !r.dup}
                  disabled={!r.ok || r.dup}
                  onCheckedChange={(v) => patch(r.key, { picked: v })}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-muted-foreground">{r.url}</p>
                  {r.ok ? (
                    <p className="text-sm">
                      {r.ats} · {r.boardSlug}
                      {r.dup && <span className="text-muted-foreground"> · already watching</span>}
                      {r.unconfirmed && (
                        <span className="text-warning"> · slow to answer, not confirmed</span>
                      )}
                    </p>
                  ) : (
                    <p className="text-sm text-destructive">{r.error}</p>
                  )}
                </div>
                {r.ok && !r.dup && (
                  <TextField
                    label="Company name"
                    hideLabel
                    className="sm:w-48"
                    value={r.company}
                    onValueChange={(v) => patch(r.key, { company: v })}
                  />
                )}
              </li>
            ))}
          </ul>
          <Button
            className="self-end"
            disabled={!picked || detect.isPending}
            loading={add.isPending}
            onClick={() => add.mutate()}
          >
            Add {picked || ""} selected
          </Button>
        </>
      )}
    </div>
  );
}

function ManualAdd({ onAdded }: { onAdded: () => void }) {
  const [form, setForm] = useState({
    company: "",
    ats: "greenhouse" as WatchRow["ats"],
    board_slug: "",
    careers_url: "",
  });
  const [found, setFound] = useState<{ ok: boolean; text: string } | null>(null);
  const detect = useMutation({
    meta: { errorTitle: "Couldn't check that page" },
    mutationFn: () => detectAts([{ url: form.careers_url.trim() }]),
    onSuccess: ([r]) => {
      if (r?.ok && r.ats && r.boardSlug) {
        setForm((f) => ({
          ...f,
          ats: r.ats!,
          board_slug: r.boardSlug!,
          company: f.company.trim() || r.company,
        }));
        setFound({
          ok: true,
          text: r.unconfirmed
            ? `Looks like ${r.ats} board “${r.boardSlug}”, but its feed was too slow to confirm.`
            : `Found ${r.ats} board “${r.boardSlug}”.`,
        });
      } else setFound({ ok: false, text: r?.error ?? "Nothing found." });
    },
  });
  const add = useMutation({
    meta: { errorTitle: "Couldn't add the company" },
    mutationFn: () =>
      addWatch({
        company: form.company.trim(),
        ats: form.ats,
        board_slug: form.board_slug.trim(),
        ...(form.careers_url.trim() ? { careers_url: form.careers_url.trim() } : {}),
      }),
    onSuccess: () => {
      toast.success(`Added ${form.company.trim()}`);
      setForm({ company: "", ats: form.ats, board_slug: "", careers_url: "" });
      setFound(null);
      onAdded();
    },
  });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate();
      }}
    >
      <FieldGroup>
        <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-end">
          <TextField
            label="Careers page link"
            placeholder="https://careers.example.com"
            value={form.careers_url}
            onValueChange={(v) => setForm((f) => ({ ...f, careers_url: v }))}
          />
          <Button
            type="button"
            variant="outline"
            loading={detect.isPending}
            disabled={!form.careers_url.trim()}
            onClick={() => detect.mutate()}
          >
            {!detect.isPending && <ScanSearch />} Find job board
          </Button>
        </div>
        {found && (
          <FieldDescription className={found.ok ? undefined : "text-destructive"}>
            {found.text}
          </FieldDescription>
        )}
        <TextField
          label="Company"
          required
          value={form.company}
          onValueChange={(v) => setForm((f) => ({ ...f, company: v }))}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Job board"
            value={form.ats}
            onValueChange={(v) => setForm((f) => ({ ...f, ats: v as WatchRow["ats"] }))}
            options={ATS}
          />
          <TextField
            label="Board name"
            required
            value={form.board_slug}
            onValueChange={(v) => setForm((f) => ({ ...f, board_slug: v }))}
            description="From its link, e.g. greenhouse.io/freshworks → freshworks"
          />
        </div>
        <Button
          type="submit"
          className="self-end"
          aria-label="Add company"
          loading={add.isPending}
          disabled={!form.company.trim() || !form.board_slug.trim()}
        >
          Add company
        </Button>
      </FieldGroup>
    </form>
  );
}
