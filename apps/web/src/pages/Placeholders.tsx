import { NavBar } from "@/components/NavBar";
import { EmptyState } from "@/components/EmptyState";

export function Runs() {
  return (
    <>
      <NavBar title="Runs" />
      <EmptyState icon="energy" title="No runs yet">
        Fetch history and source health arrive in Phase 2.
      </EmptyState>
    </>
  );
}
