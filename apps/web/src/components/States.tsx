import { Alert, Card, CardBody, Skeleton } from "@heroui/react";

export const Loading = ({ rows = 3 }: { rows?: number }) => (
  <div className="grid gap-4" aria-busy="true" aria-label="Loading">
    {Array.from({ length: rows }, (_, i) => (
      <Card key={i} shadow="sm">
        <CardBody className="flex-row gap-4 p-4">
          <Skeleton className="size-12 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2 pt-1">
            <Skeleton className="h-4 w-3/5 rounded-medium" />
            <Skeleton className="h-3 w-2/5 rounded-medium" />
            <div className="flex gap-2 pt-1">
              <Skeleton className="h-6 w-16 rounded-full" />
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
          </div>
        </CardBody>
      </Card>
    ))}
  </div>
);

export const ErrorNote = ({ error }: { error: unknown }) => (
  <Alert
    color="danger"
    variant="faded"
    title="Something went wrong"
    description={(error as Error)?.message ?? "Please try again."}
  />
);
