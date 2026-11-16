import { Activity } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";

export function Runs() {
  return (
    <>
      <PageHeader title="Runs" description="Fetch history and source health." />
      <EmptyState icon={Activity} title="No runs yet">
        Fetch history and source health arrive in Phase 2.
      </EmptyState>
    </>
  );
}
