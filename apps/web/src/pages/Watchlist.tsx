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
  Tooltip,
} from "@heroui/react";
import { Plus, Trash2, TriangleAlert } from "lucide-react";
import seed from "../../../../packages/sources/src/watchlist/seed-proposal.json";
import { PageHeader } from "@/components/PageHeader";
import { SettingsNav } from "@/components/SettingsNav";
import { ErrorNote, Loading } from "@/components/States";
import { ago } from "@/lib/format";
import { addWatch, deleteWatch, listWatchlist, updateWatch, type WatchRow } from "@/lib/ops";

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
  });
  const [picked, setPicked] = useState<Set<string>>(new Set());

  const have = useMemo(
    () => new Set((q.data ?? []).map((w) => `${w.ats}:${w.board_slug}`)),
    [q.data],
  );
  const suggestions = SEED.filter((s) => !have.has(`${s.ats}:${s.boardSlug}`));

  const add = useMutation({
    mutationFn: () =>
      addWatch({ company: form.company.trim(), ats: form.ats, board_slug: form.board_slug.trim() }),
    onSuccess: () => {
      setForm({ company: "", ats: form.ats, board_slug: "" });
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
          <ErrorNote error={q.error} />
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

        <Card shadow="sm">
          <CardHeader className="flex-col items-start gap-1 px-5 pt-5 pb-0 md:px-6">
            <h2 className="text-medium font-semibold">Add a company</h2>
            <p className="text-small text-default-500">
              The board slug is the company part of its job-board URL, e.g. boards.greenhouse.io/
              <b>freshworks</b>. Workday sites aren't supported.
            </p>
          </CardHeader>
          <CardBody className="px-5 pb-5 md:px-6">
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
