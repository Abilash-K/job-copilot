import { useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { TextField } from "@/components/TextField";
import { supabase } from "@/lib/supabase";

export function Login() {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string>();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setStatus("sending");
    setError(undefined);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) {
      setError(error.message);
      setStatus("idle");
    } else setStatus("sent");
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-surface px-4 py-10">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-sm">
        <img src="/icon.svg" alt="" className="mb-6 size-12 rounded-kit" />
        <h1 className="text-xl font-bold text-ink">Job Hunt Copilot</h1>
        <p className="mt-1 mb-6 text-sm leading-5 text-ink-3">
          Sign in with a magic link sent to your email.
        </p>
        {status === "sent" ? (
          <div
            role="status"
            className="rounded-kit bg-highlight-lightest p-4 text-sm leading-5 text-ink-2"
          >
            Check <strong>{email}</strong> for a sign-in link. You can close this tab.
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            <TextField
              label="Email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@example.com"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={error}
            />
            <Button type="submit" block disabled={status === "sending"}>
              {status === "sending" ? "Sending…" : "Send magic link"}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
