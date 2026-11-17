import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, ScanSearch, Trash2, TriangleAlert } from "lucide-react";
import seed from "../../../../packages/sources/src/watchlist/seed-proposal.json";
import { parseImportList } from "../../../../packages/sources/src/watchlist/bulk";
import { LabeledCheckbox, LabeledSwitch } from "@/components/app/Toggles";
import { SelectField, TextAreaField, TextField } from "@/components/app/Field";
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
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Notice } from "@/components/app/Notice";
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

export function Watchlist() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["watchlist"], queryFn: listWatchlist });
  const refresh = () => qc.invalidateQueries({ queryKey: ["watchlist"] });
  const [form, setForm] = useState({
    company: "",
    ats: "greenhouse" as WatchRow["ats"],
    board_slug: "",
    careers_url: "",
  });
  const [detectNote, setDetectNote] = useState<{ ok: boolean; text: string } | null>(null);
  const detectOne = useMutation({
    mutationFn: () => detectAts([{ url: form.careers_url.trim() }]),
    onSuccess: ([r]) => {
      if (r?.ok && r.ats && r.boardSlug) {
        setForm((f) => ({
          ...f,
          ats: r.ats!,
          board_slug: r.boardSlug!,
          company: f.company.trim() || r.company,
        }));
        setDetectNote({
          ok: true,
          text: r.unconfirmed
            ? `Looks like ${r.ats} board “${r.boardSlug}”, but its feed was too slow to confirm. Check the board URL before adding.`
            : `Found ${r.ats} board “${r.boardSlug}” (feed answers).`,
        });
      } else setDetectNote({ ok: false, text: r?.error ?? "Nothing found." });
    },
    onError: (e) => setDetectNote({ ok: false, text: (e as Error).message }),
  });
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const have = useMemo(
    () => new Set((q.data ?? []).map((w) => `${w.ats}:${w.board_slug}`)),
    [q.data],
  );
  const suggestions = SEED.filter((s) => !have.has(`${s.ats}:${s.boardSlug}`));

  const add = useMutation({
    mutationFn: () =>
      addWatch({
        company: form.company.trim(),
        ats: form.ats,
        board_slug: form.board_slug.trim(),
        ...(form.careers_url.trim() ? { careers_url: form.careers_url.trim() } : {}),
      }),
    onSuccess: () => {
      setForm({ company: "", ats: form.ats, board_slug: "", careers_url: "" });
      setDetectNote(null);
      refresh();
    },
  });
  const addSeeds = useMutation({
    mutationFn: async () => {
      for (const s of suggestions.filter((x) => picked.has(x.boardSlug))) {
        await addWatch({
          company: s.company,
          ats: s.ats,
          board_slug: s.boardSlug,
          careers_url: s.careersUrl,
        });
      }
    },
    onSuccess: () => {
      setPicked(new Set());
      refresh();
    },
  });
  const toggle = useMutation({
    mutationFn: (v: { id: string; enabled: boolean }) => updateWatch(v.id, { enabled: v.enabled }),
    onSettled: refresh,
  });
  const remove = useMutation({ mutationFn: (id: string) => deleteWatch(id), onSettled: refresh });

  return (
    <>
      <PageHeader
        title="Settings"
        description="Company career pages polled every 30 minutes via their public job feeds."
      />
      <SettingsNav />
      <div className="flex flex-col gap-5 pb-16">
        {q.isLoading ? (
          <Loading />
        ) : q.error ? (
          <ErrorNote error={q.error} onRetry={() => void q.refetch()} />
        ) : (
          <Card className="gap-0 py-0">
            <CardHeader className="flex items-center p-3 px-5 pt-5 pb-0 md:px-6">
              <h2 className="text-base font-semibold">
                Watching {q.data!.length} {q.data!.length === 1 ? "company" : "companies"}
              </h2>
            </CardHeader>
            <CardContent className="flex flex-col p-3 px-2 pb-4 md:px-4">
              <Table aria-label="Watchlist">
                <TableHeader>
                  <TableRow>
                    <TableHead>Company</TableHead>
                    <TableHead>Feed</TableHead>
                    <TableHead>Last poll</TableHead>
                    <TableHead>On</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {q.data!.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                        Nothing yet — pick suggestions below or add a company.
                      </TableCell>
                    </TableRow>
                  )}
                  {q.data!.map((w) => (
                    <TableRow key={w.id}>
                      <TableHead scope="row" className="font-medium">
                        {w.company}
                      </TableHead>
                      <TableCell>
                        <Badge variant="secondary">{w.ats}</Badge>{" "}
                        <span className="text-xs text-muted-foreground">{w.board_slug}</span>
                      </TableCell>
                      <TableCell>
                        {w.last_error ? (
                          <Tip content={w.last_error} className="max-w-sm">
                            <span className="text-xs text-destructive">
                              error {ago(w.last_polled)}
                            </span>
                          </Tip>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            {w.last_polled ? ago(w.last_polled) : "not yet"}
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
                      <TableCell>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Remove ${w.company}`}
                          onClick={() => remove.mutate(w.id)}
                          className="text-destructive hover:text-destructive"
                        >
                          <Trash2 size={16} />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}

        {suggestions.length > 0 && (
          <Card className="gap-0 py-0">
            <CardHeader className="flex items-center p-3 flex-col items-start gap-1 px-5 pt-5 pb-0 md:px-6">
              <h2 className="text-base font-semibold">
                Suggested companies ({suggestions.length})
              </h2>
              <p className="text-sm text-muted-foreground">
                Chennai / India-remote employers whose feeds were verified live. Tick the ones you
                want, then add them.
              </p>
            </CardHeader>
            <CardContent className="flex flex-col p-3 gap-2 px-5 pb-5 md:px-6">
              <div className="flex gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setPicked(
                      new Set(
                        suggestions.filter((s) => !robotsWarning(s.ats)).map((s) => s.boardSlug),
                      ),
                    )
                  }
                >
                  Select all
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setPicked(new Set())}>
                  Clear
                </Button>
              </div>
              {suggestions.map((s) => (
                <div
                  key={s.boardSlug}
                  className="flex items-start gap-3 rounded-md p-2 hover:bg-muted"
                >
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
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">
                      {s.company}{" "}
                      <Badge variant="secondary" className="ml-1">
                        {s.ats}
                      </Badge>
                      <span className="ml-2 text-xs text-muted-foreground">
                        {s.openJobs} open · {s.matchingNow} BA-type now
                      </span>
                    </p>
                    {robotsWarning(s.ats) && (
                      <p className="mt-1 flex items-center gap-1 text-xs text-warning">
                        <TriangleAlert size={12} /> SmartRecruiters' robots.txt disallows crawlers
                        although the API is documented as public — your call.
                      </p>
                    )}
                  </div>
                </div>
              ))}
              <Button
                className="self-start"
                disabled={picked.size === 0}
                loading={addSeeds.isPending}
                onClick={() => addSeeds.mutate()}
              >
                Add {picked.size || ""} selected
              </Button>
              {addSeeds.error && (
                <Notice
                  tone="danger"
                  title="Couldn't add"
                  description={(addSeeds.error as Error).message}
                />
              )}
            </CardContent>
          </Card>
        )}

        <BulkImport have={have} onAdded={refresh} />

        <Card className="gap-0 py-0">
          <CardHeader className="flex items-center p-3 flex-col items-start gap-1 px-5 pt-5 pb-0 md:px-6">
            <h2 className="text-base font-semibold">Add a company</h2>
            <p className="text-sm text-muted-foreground">
              The board slug is the company part of its job-board URL, e.g. boards.greenhouse.io/
              <b>freshworks</b>. Workday sites aren't supported.
            </p>
          </CardHeader>
          <CardContent className="flex flex-col p-3 gap-3 px-5 pb-5 md:px-6">
            <form
              className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                detectOne.mutate();
              }}
            >
              <TextField
                label="Careers page URL (optional)"
                placeholder="https://careers.example.com"
                value={form.careers_url}
                onValueChange={(v) => setForm((f) => ({ ...f, careers_url: v }))}
                description="Detect ATS finds the job board and slug behind it."
              />
              <Button
                variant="secondary"
                type="submit"
                loading={detectOne.isPending}
                disabled={!form.careers_url.trim()}
                className="sm:mb-[1.375rem]"
              >
                {!detectOne.isPending && <ScanSearch size={16} />}
                Detect ATS
              </Button>
            </form>
            {detectNote && (
              <p className={`text-xs ${detectNote.ok ? "text-success" : "text-destructive"}`}>
                {detectNote.text}
              </p>
            )}
            <form
              className="grid gap-3 sm:grid-cols-[1fr_180px_1fr_auto] sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                add.mutate();
              }}
            >
              <TextField
                label="Company"
                value={form.company}
                onValueChange={(v) => setForm((f) => ({ ...f, company: v }))}
                required
              />
              <SelectField
                label="ATS"
                value={form.ats}
                onValueChange={(v) => setForm((f) => ({ ...f, ats: v as WatchRow["ats"] }))}
                options={ATS}
              />
              <TextField
                label="Board slug"
                value={form.board_slug}
                onValueChange={(v) => setForm((f) => ({ ...f, board_slug: v }))}
                required
              />
              <Button
                size="icon"
                type="submit"
                aria-label="Add company"
                className="h-9 w-9 max-sm:w-full"
                loading={add.isPending}
                disabled={!form.company.trim() || !form.board_slug.trim()}
              >
                <Plus size={18} />
              </Button>
            </form>
            {add.error && (
              <p className="mt-2 text-xs text-destructive">{(add.error as Error).message}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

const BATCH = 2;
type BulkRow = DetectedRow & { key: string; picked: boolean; dup: boolean };

/** Paste careers URLs → detect each ATS (server-side, 2 per call: a slow ATS can take ~60 s and Edge Functions stop at ~150 s) → review → add the ones you pick. */
function BulkImport({ have, onAdded }: { have: Set<string>; onAdded: () => void }) {
  const [text, setText] = useState("");
  const [rows, setRows] = useState<BulkRow[]>([]);
  const [done, setDone] = useState(0);
  const lines = useMemo(() => parseImportList(text), [text]);

  const detect = useMutation({
    mutationFn: async () => {
      setRows([]);
      setDone(0);
      const out: BulkRow[] = [];
      for (let i = 0; i < lines.length; i += BATCH) {
        const res = await detectAts(lines.slice(i, i + BATCH));
        for (const r of res) {
          const dup = !!r.ats && have.has(`${r.ats}:${r.boardSlug}`);
          const key = `${r.url}#${out.length}`;
          out.push({ ...r, key, dup, picked: r.ok && !dup });
        }
        setRows([...out]);
        setDone(Math.min(lines.length, i + BATCH));
      }
      return out;
    },
  });
  const add = useMutation({
    mutationFn: async () => {
      for (const r of rows.filter((x) => x.picked && x.ok && !x.dup)) {
        await addWatch({
          company: r.company.trim() || r.boardSlug!,
          ats: r.ats!,
          board_slug: r.boardSlug!,
          careers_url: r.url,
        });
      }
    },
    onSuccess: () => {
      setRows([]);
      setText("");
      onAdded();
    },
  });
  const picked = rows.filter((r) => r.picked && r.ok && !r.dup).length;
  const patch = (key: string, p: Partial<BulkRow>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="flex items-center p-3 flex-col items-start gap-1 px-5 pt-5 pb-0 md:px-6">
        <h2 className="text-base font-semibold">Bulk import</h2>
        <p className="text-sm text-muted-foreground">
          Paste careers-page URLs, one per line (optionally “Company, URL”). Each one is checked
          against its public job feed before you add it.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col p-3 gap-3 px-5 pb-5 md:px-6">
        <TextAreaField
          rows={3}
          placeholder={"https://careers.freshworks.com\nZoho, https://www.zoho.com/careers"}
          value={text}
          onValueChange={setText}
          description={`${lines.length} URL${lines.length === 1 ? "" : "s"} (max 50)`}
          label="Careers URLs"
          hideLabel
          textareaClassName="font-mono text-xs"
        />
        <Button
          variant="secondary"
          className="self-start"
          loading={detect.isPending}
          disabled={!lines.length}
          onClick={() => detect.mutate()}
        >
          {!detect.isPending && <ScanSearch size={16} />}
          {detect.isPending ? `Checking ${done}/${lines.length}…` : "Detect all"}
        </Button>
        {detect.error && (
          <Notice
            tone="danger"
            title="Detection failed"
            description={(detect.error as Error).message}
          />
        )}
        {rows.length > 0 && (
          <ul className="flex flex-col gap-2" aria-label="Detection results">
            {rows.map((r) => (
              <li
                key={r.key}
                className="flex flex-col gap-2 rounded-md border border-border p-3 sm:flex-row sm:items-center"
              >
                <LabeledCheckbox
                  aria-label={`Add ${r.company}`}
                  checked={r.picked && r.ok && !r.dup}
                  disabled={!r.ok || r.dup}
                  onCheckedChange={(v) => patch(r.key, { picked: v })}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs text-muted-foreground">{r.url}</p>
                  {r.ok ? (
                    <p className="text-xs">
                      <Badge variant="secondary">{r.ats}</Badge> {r.boardSlug}
                      {r.dup && (
                        <span className="ml-2 text-muted-foreground">already watching</span>
                      )}
                      {r.unconfirmed && (
                        <span className="ml-2 text-warning">feed slow, not confirmed</span>
                      )}
                      {robotsWarning(r.ats!) && (
                        <span className="ml-2 text-warning">robots.txt disallows crawlers</span>
                      )}
                    </p>
                  ) : (
                    <p className="text-xs text-destructive">{r.error}</p>
                  )}
                </div>
                {r.ok && !r.dup && (
                  <TextField
                    className="sm:w-56"
                    value={r.company}
                    onValueChange={(v) => patch(r.key, { company: v })}
                    label="Company name"
                    hideLabel
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {rows.length > 0 && (
          <Button
            className="self-start"
            disabled={!picked || detect.isPending}
            loading={add.isPending}
            onClick={() => add.mutate()}
          >
            Add {picked || ""} selected
          </Button>
        )}
        {add.error && (
          <Notice tone="danger" title="Couldn't add" description={(add.error as Error).message} />
        )}
      </CardContent>
    </Card>
  );
}
