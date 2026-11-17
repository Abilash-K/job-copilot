import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Notice } from "@/components/app/Notice";

export const Loading = ({ rows = 3 }: { rows?: number }) => (
  <div className="grid gap-4" aria-busy="true" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => (
      <Card key={i} className="gap-0 py-0">
        <CardContent className="flex flex-col p-3 flex-row gap-4 p-4">
          <Skeleton className="size-12 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2 pt-1">
            <Skeleton className="h-4 w-3/5 rounded-md" />
            <Skeleton className="h-3 w-2/5 rounded-md" />
            <div className="flex gap-2 pt-1">
              <Skeleton className="h-6 w-16 rounded-full" />
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
          </div>
        </CardContent>
      </Card>
    ))}
  </div>
);

/** Error state with a plain-language hint and, when given, a Retry button. */
export const ErrorNote = ({ error, onRetry }: { error: unknown; onRetry?: () => void }) => {
  const msg = (error as Error)?.message ?? "";
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  const network = offline || /failed to fetch|network|load failed/i.test(msg);
  return (
    <Notice
      tone="danger"
      title={network ? "Can't reach the server" : "Something went wrong"}
      description={
        network
          ? "Check your connection, then try again."
          : msg || "Please try again. If it keeps happening, check Runs for errors."
      }
      action={
        onRetry && (
          <Button variant="destructive" size="sm" onClick={onRetry}>
            Retry
          </Button>
        )
      }
    />
  );
};
