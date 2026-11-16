import { Card, CardBody, CardHeader, Code } from "@heroui/react";
import { Wrench } from "lucide-react";

export function SetupNotice() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-default-50 px-4 dark:bg-background">
      <Card shadow="md" className="w-full max-w-md">
        <CardHeader className="gap-3 px-6 pt-6">
          <span className="grid size-10 place-items-center rounded-medium bg-warning/15 text-warning-600">
            <Wrench size={20} />
          </span>
          <h1 className="text-large font-semibold text-foreground">Supabase is not configured</h1>
        </CardHeader>
        <CardBody className="px-6 pb-6 text-small leading-6 text-default-600">
          <p>
            Copy <Code size="sm">.env.example</Code> to <Code size="sm">.env</Code> at the repo root
            and set <Code size="sm">VITE_SUPABASE_URL</Code> and{" "}
            <Code size="sm">VITE_SUPABASE_ANON_KEY</Code>, then restart the dev server.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
