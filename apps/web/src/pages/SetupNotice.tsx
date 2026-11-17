import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Wrench } from "lucide-react";

export function SetupNotice() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted/50 px-4 dark:bg-background">
      <Card className="w-full max-w-md shadow-md">
        <CardHeader className="flex flex-row items-center gap-3">
          <span className="grid size-10 place-items-center rounded-md bg-warning/15 text-warning">
            <Wrench size={20} />
          </span>
          <h1 className="text-lg font-semibold text-foreground">Supabase is not configured</h1>
        </CardHeader>
        <CardContent className="text-sm leading-6 text-foreground/75">
          <p>
            Copy{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">.env.example</code> to{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">.env</code> at the repo
            root and set{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
              VITE_SUPABASE_URL
            </code>{" "}
            and{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs">
              VITE_SUPABASE_ANON_KEY
            </code>
            , then restart the dev server.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
