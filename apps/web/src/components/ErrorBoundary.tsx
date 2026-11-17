import { Component, type ReactNode } from "react";
import { Button } from "@heroui/react";
import { TriangleAlert } from "lucide-react";
import { EmptyState } from "./EmptyState";

/** A page that crashes while rendering shows this instead of a blank screen; the shell stays usable. */
export class ErrorBoundary extends Component<
  { children: ReactNode; resetKey?: string },
  { error: Error | null }
> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidUpdate(prev: { resetKey?: string }) {
    // Navigating to another page clears the error.
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  override componentDidCatch(error: Error) {
    console.error(error);
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="pt-6">
        <EmptyState
          icon={TriangleAlert}
          title="This page hit a problem"
          action={
            <div className="flex gap-2">
              <Button color="primary" onPress={() => this.setState({ error: null })}>
                Try again
              </Button>
              <Button variant="flat" onPress={() => window.location.reload()}>
                Reload app
              </Button>
            </div>
          }
        >
          {this.state.error.message || "Something unexpected went wrong."} Your data is safe.
        </EmptyState>
      </div>
    );
  }
}
