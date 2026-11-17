import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  Chip,
  Input,
  Select,
  SelectItem,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
  Textarea,
  Tooltip,
} from "@heroui/react";
import { Plus, ScanSearch, Trash2, TriangleAlert } from "lucide-react";
import seed from "../../../../packages/sources/src/watchlist/seed-proposal.json";
import { parseImportList } from "../../../../packages/sources/src/watchlist/bulk";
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
          <Card shadow="sm">
            <CardHeader className="px-5 pt-5 pb-0 md:px-6">
              <h2 className="text-medium font-semibold">
                Watching {q.data!.length} {q.data!.length === 1 ? "company" : "companies"}
              </h2>
            </CardHeader>
            <CardBody className="px-2 pb-4 md:px-4">
              <Table removeWrapper aria-label="Watchlist" classNames={{ base: "overflow-x-auto" }}>
                <TableHeader>
                  <TableColumn>Company</TableColumn>
                  <TableColumn>Feed</TableColumn>
                  <TableColumn>Last poll</TableColumn>
                  <TableColumn>On</TableColumn>
                  <TableColumn> </TableColumn>
                </TableHeader>
                <TableBody emptyContent="Nothing yet — pick suggestions below or add a company.">
                  {q.data!.map((w) => (
                    <TableRow key={w.id}>
                      <TableCell className="font-medium">{w.company}</TableCell>
                      <TableCell>
                        <Chip size="sm" variant="flat">
                          {w.ats}
                        </Chip>{" "}
                        <span className="text-tiny text-default-500">{w.board_slug}</span>
                      </TableCell>
                      <TableCell>
                        {w.last_error ? (
                          <Tooltip content={w.last_error} className="max-w-sm">
                            <span className="text-tiny text-danger">
                              error {ago(w.last_polled)}
                            </span>
                          </Tooltip>
                        ) : (
                          <span className="text-tiny text-default-500">
                            {w.last_polled ? ago(w.last_polled) : "not yet"}
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Switch
                          size="sm"
                          aria-label={`Poll ${w.company}`}
                          isSelected={w.enabled}
                          onValueChange={(v) => toggle.mutate({ id: w.id, enabled: v })}
                        />
                      </TableCell>
                      <TableCell>
                        <Button
                          isIconOnly
                          size="sm"
                          variant="light"
                          color="danger"
                          aria-label={`Remove ${w.company}`}
                          onPress={() => remove.mutate(w.id)}
                        >
                          <Trash2 size={16} />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardBody>
          </Card>
        )}

        {suggestions.length > 0 && (
          <Card shadow="sm">
            <CardHeader className="flex-col items-start gap-1 px-5 pt-5 pb-0 md:px-6">
              <h2 className="text-medium font-semibold">
                Suggested companies ({suggestions.length})
              </h2>
              <p className="text-small text-default-500">
                Chennai / India-remote employers whose feeds were verified live. Tick the ones you
                want, then add them.
              </p>
            </CardHeader>
            <CardBody className="gap-2 px-5 pb-5 md:px-6">
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="flat"
                  onPress={() =>
                    setPicked(
                      new Set(
                        suggestions.filter((s) => !robotsWarning(s.ats)).map((s) => s.boardSlug),
                      ),
                    )
                  }
                >
                  Select all
                </Button>
                <Button size="sm" variant="light" onPress={() => setPicked(new Set())}>
                  Clear
                </Button>
              </div>
              {suggestions.map((s) => (
                <div
                  key={s.boardSlug}
                  className="flex items-start gap-3 rounded-medium p-2 hover:bg-default-100"
                >
                  <Checkbox
                    aria-label={`Add ${s.company}`}
                    isSelected={picked.has(s.boardSlug)}
                    onValueChange={(v) =>
                      setPicked((p) => {
                        const n = new Set(p);
                        if (v) n.add(s.boardSlug);
                        else n.delete(s.boardSlug);
                        return n;
                      })
                    }
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-small font-medium">
                      {s.company}{" "}
                      <Chip size="sm" variant="flat" className="ml-1">
                        {s.ats}
                      </Chip>
                      <span className="ml-2 text-tiny text-default-500">
                        {s.openJobs} open · {s.matchingNow} BA-type now
                      </span>
                    </p>
                    {robotsWarning(s.ats) && (
                      <p className="mt-1 flex items-center gap-1 text-tiny text-warning-600">
                        <TriangleAlert size={12} /> SmartRecruiters' robots.txt disallows crawlers
                        although the API is documented as public — your call.
                      </p>
                    )}
                  </div>
                </div>
              ))}
              <Button
                color="primary"
                className="self-start"
                isDisabled={picked.size === 0}
                isLoading={addSeeds.isPending}
                onPress={() => addSeeds.mutate()}
              >
                Add {picked.size || ""} selected
              </Button>
              {addSeeds.error && (
                <Alert
                  color="danger"
                  title="Couldn't add"
                  description={(addSeeds.error as Error).message}
                />
              )}
            </CardBody>
          </Card>
        )}

        <BulkImport have={have} onAdded={refresh} />

        <Card shadow="sm">
          <CardHeader className="flex-col items-start gap-1 px-5 pt-5 pb-0 md:px-6">
            <h2 className="text-medium font-semibold">Add a company</h2>
            <p className="text-small text-default-500">
              The board slug is the company part of its job-board URL, e.g. boards.greenhouse.io/
              <b>freshworks</b>. Workday sites aren't supported.
            </p>
          </CardHeader>
          <CardBody className="gap-3 px-5 pb-5 md:px-6">
            <form
              className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                detectOne.mutate();
              }}
            >
              <Input
                label="Careers page URL (optional)"
                placeholder="https://careers.example.com"
                value={form.careers_url}
                onValueChange={(v) => setForm((f) => ({ ...f, careers_url: v }))}
                description="Detect ATS finds the job board and slug behind it."
              />
              <Button
                type="submit"
                variant="flat"
                startContent={!detectOne.isPending && <ScanSearch size={16} />}
                isLoading={detectOne.isPending}
                isDisabled={!form.careers_url.trim()}
                className="h-14 sm:mb-6"
              >
                Detect ATS
              </Button>
            </form>
            {detectNote && (
              <p className={`text-tiny ${detectNote.ok ? "text-success-600" : "text-danger"}`}>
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
              <Input
                label="Company"
                value={form.company}
                onValueChange={(v) => setForm((f) => ({ ...f, company: v }))}
                isRequired
              />
              <Select
                label="ATS"
                selectedKeys={[form.ats]}
                onSelectionChange={(k) =>
                  setForm((f) => ({ ...f, ats: (Array.from(k)[0] as WatchRow["ats"]) ?? f.ats }))
                }
              >
                {ATS.map((a) => (
                  <SelectItem key={a}>{a}</SelectItem>
                ))}
              </Select>
              <Input
                label="Board slug"
                value={form.board_slug}
                onValueChange={(v) => setForm((f) => ({ ...f, board_slug: v }))}
                isRequired
              />
              <Button
                type="submit"
                color="primary"
                isIconOnly
                aria-label="Add company"
                className="h-14 w-14 max-sm:w-full"
                isLoading={add.isPending}
                isDisabled={!form.company.trim() || !form.board_slug.trim()}
              >
                <Plus size={18} />
              </Button>
            </form>
            {add.error && (
              <p className="mt-2 text-tiny text-danger">{(add.error as Error).message}</p>
            )}
          </CardBody>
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
    <Card shadow="sm">
      <CardHeader className="flex-col items-start gap-1 px-5 pt-5 pb-0 md:px-6">
        <h2 className="text-medium font-semibold">Bulk import</h2>
        <p className="text-small text-default-500">
          Paste careers-page URLs, one per line (optionally “Company, URL”). Each one is checked
          against its public job feed before you add it.
        </p>
      </CardHeader>
      <CardBody className="gap-3 px-5 pb-5 md:px-6">
        <Textarea
          aria-label="Careers URLs"
          minRows={3}
          placeholder={"https://careers.freshworks.com\nZoho, https://www.zoho.com/careers"}
          value={text}
          onValueChange={setText}
          classNames={{ input: "font-mono text-tiny" }}
          description={`${lines.length} URL${lines.length === 1 ? "" : "s"} (max 50)`}
        />
        <Button
          variant="flat"
          className="self-start"
          startContent={!detect.isPending && <ScanSearch size={16} />}
          isLoading={detect.isPending}
          isDisabled={!lines.length}
          onPress={() => detect.mutate()}
        >
          {detect.isPending ? `Checking ${done}/${lines.length}…` : "Detect all"}
        </Button>
        {detect.error && (
          <Alert
            color="danger"
            title="Detection failed"
            description={(detect.error as Error).message}
          />
        )}
        {rows.length > 0 && (
          <ul className="flex flex-col gap-2" aria-label="Detection results">
            {rows.map((r) => (
              <li
                key={r.key}
                className="flex flex-col gap-2 rounded-medium border border-divider p-3 sm:flex-row sm:items-center"
              >
                <Checkbox
                  aria-label={`Add ${r.company}`}
                  isSelected={r.picked && r.ok && !r.dup}
                  isDisabled={!r.ok || r.dup}
                  onValueChange={(v) => patch(r.key, { picked: v })}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-tiny text-default-500">{r.url}</p>
                  {r.ok ? (
                    <p className="text-tiny">
                      <Chip size="sm" variant="flat">
                        {r.ats}
                      </Chip>{" "}
                      {r.boardSlug}
                      {r.dup && <span className="ml-2 text-default-500">already watching</span>}
                      {r.unconfirmed && (
                        <span className="ml-2 text-warning-600">feed slow, not confirmed</span>
                      )}
                      {robotsWarning(r.ats!) && (
                        <span className="ml-2 text-warning-600">robots.txt disallows crawlers</span>
                      )}
                    </p>
                  ) : (
                    <p className="text-tiny text-danger">{r.error}</p>
                  )}
                </div>
                {r.ok && !r.dup && (
                  <Input
                    size="sm"
                    aria-label="Company name"
                    className="sm:w-56"
                    value={r.company}
                    onValueChange={(v) => patch(r.key, { company: v })}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {rows.length > 0 && (
          <Button
            color="primary"
            className="self-start"
            isDisabled={!picked || detect.isPending}
            isLoading={add.isPending}
            onPress={() => add.mutate()}
          >
            Add {picked || ""} selected
          </Button>
        )}
        {add.error && (
          <Alert color="danger" title="Couldn't add" description={(add.error as Error).message} />
        )}
      </CardBody>
    </Card>
  );
}
