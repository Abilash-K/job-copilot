import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link as RouterLink } from "react-router-dom";
import { Check } from "lucide-react";
import { cn } from "cn";
import { getProfile } from "@/lib/api";
import { getSettings, listRuns } from "@/lib/ops";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useFetchNow } from "./FetchNow";

const HIDE_KEY = "jc.getting-started.hidden";

/** First-run guide on the Inbox: three steps, ticked off as they're done; hides itself after. */
export function GettingStarted() {
  const profile = useQuery({ queryKey: ["profile"], queryFn: getProfile });
  const settings = useQuery({ queryKey: ["settings"], queryFn: getSettings });
  const runs = useQuery({ queryKey: ["runs", "latest"], queryFn: () => listRuns(1) });
  const fetch = useFetchNow();
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDE_KEY) === "1";
    } catch {
      return false;
    }
  });
  if (hidden || profile.isLoading || settings.isLoading || runs.isLoading) return null;

  const steps = [
    {
      title: "Add your name and résumé",
      text: "Matches and tailoring are based on it.",
      done: !!profile.data?.full_name && !!profile.data?.master_resume_tex?.trim(),
      action: (
        <Button size="sm" variant="outline" asChild>
          <RouterLink to="/settings">Open profile</RouterLink>
        </Button>
      ),
    },
    {
      title: "Choose what to look for",
      text: "Job titles, places, and what to skip.",
      done: !!settings.data?.saved,
      action: (
        <Button size="sm" variant="outline" asChild>
          <RouterLink to="/settings/search">Set up search</RouterLink>
        </Button>
      ),
    },
    {
      title: "Find your first jobs",
      text: "We check every source and score each job for you.",
      done: !!runs.data?.length || fetch.isSuccess,
      action: (
        <Button size="sm" loading={fetch.isPending} onClick={() => fetch.mutate()}>
          Find jobs now
        </Button>
      ),
    },
  ];
  const left = steps.filter((s) => !s.done).length;
  if (!left) return null;
  const next = steps.findIndex((s) => !s.done);

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>
          <h2>Getting started</h2>
        </CardTitle>
        <CardDescription>
          {left} of {steps.length} steps left
        </CardDescription>
        <CardAction>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setHidden(true);
              try {
                localStorage.setItem(HIDE_KEY, "1");
              } catch {
                /* private mode */
              }
            }}
          >
            Hide
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-3">
          {steps.map((s, i) => (
            <li key={s.title} className="flex items-center gap-3">
              <span
                aria-hidden
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full border text-xs font-medium",
                  s.done && "border-primary bg-primary text-primary-foreground",
                  i === next && "border-foreground",
                )}
              >
                {s.done ? <Check className="size-3.5" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "text-sm font-medium",
                    s.done && "text-muted-foreground line-through",
                  )}
                >
                  {s.title}
                  <span className="sr-only">{s.done ? " (done)" : ""}</span>
                </p>
                {i === next && <p className="text-xs text-muted-foreground">{s.text}</p>}
              </div>
              {i === next && s.action}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
