import { RotateCw, WifiOff, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { friendlyError } from "@/lib/errors";
import { EmptyState } from "./EmptyState";

export const Loading = ({ rows = 3 }: { rows?: number }) => (
  <div className="grid gap-4" aria-busy="true" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => (
      <Card key={i}>
        <CardContent className="flex gap-4">
          <Skeleton className="size-12 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2 pt-1">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-2/5" />
            <div className="flex gap-2 pt-1">
              <Skeleton className="h-5 w-16 rounded-full" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
          </div>
        </CardContent>
      </Card>
    ))}
  </div>
);

/** A page (or section) whose data couldn't load: plain-language reason + Retry. */
export const ErrorNote = ({ error, onRetry }: { error: unknown; onRetry?: () => void }) => {
  const msg = friendlyError(error);
  const network = /reach the server/.test(msg);
  return (
    <div role="alert">
      <EmptyState
        icon={network ? WifiOff : TriangleAlert}
        title={network ? "Can't reach the server" : "Couldn't load this"}
        action={
          onRetry && (
            <Button variant="outline" onClick={onRetry}>
              <RotateCw /> Retry
            </Button>
          )
        }
      >
        {network ? "Check your connection, then try again." : msg}
      </EmptyState>
    </div>
  );
};
