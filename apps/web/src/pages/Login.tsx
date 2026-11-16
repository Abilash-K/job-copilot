import { useState, type FormEvent } from "react";
import { Alert, Button, Divider, Input, Tab, Tabs } from "@heroui/react";
import { ArrowLeft, Mail } from "lucide-react";
import { AuthLayout, PasswordInput } from "@/components/AuthLayout";
import { authErrorMessage } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

type Mode = "signin" | "signup" | "forgot";
const GOOGLE = import.meta.env.VITE_AUTH_GOOGLE === "true";
const MIN_PASSWORD = 8;

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.06H2.18A11 11 0 0 0 1 12c0 1.78.43 3.45 1.18 4.94l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38z"
      />
    </svg>
  );
}

export function Login() {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [submitted, setSubmitted] = useState(false);

  const switchMode = (m: Mode) => {
    setMode(m);
    setError(undefined);
    setNotice(undefined);
    setSubmitted(false);
  };

  const tooShort = mode === "signup" && password.length < MIN_PASSWORD;
  const mismatch = mode === "signup" && confirm !== password;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setSubmitted(true);
    setError(undefined);
    setNotice(undefined);
    if (mode === "signup" && (tooShort || mismatch)) return;
    setBusy(true);
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) setError(authErrorMessage(error.message));
      } else if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) setError(authErrorMessage(error.message));
        else if (!data.session) {
          setNotice("Check your email to confirm, then sign in.");
          setPassword("");
          setConfirm("");
          setSubmitted(false);
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) setError(authErrorMessage(error.message));
        else setNotice(`If an account exists for ${email}, a password reset link is on its way.`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    if (!supabase) return;
    setError(undefined);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (error) setError(authErrorMessage(error.message));
  }

  const emailField = (
    <Input
      label="Email"
      labelPlacement="outside"
      type="email"
      inputMode="email"
      autoComplete="email"
      placeholder="you@example.com"
      variant="bordered"
      isRequired
      value={email}
      onValueChange={setEmail}
      startContent={<Mail size={16} className="text-default-400" />}
    />
  );

  if (mode === "forgot")
    return (
      <AuthLayout title="Reset password" subtitle="We'll email you a link to set a new password.">
        <form onSubmit={submit} className="flex flex-col gap-4">
          {emailField}
          {notice && <Alert role="status" color="success" variant="faded" description={notice} />}
          {error && <Alert color="danger" variant="faded" description={error} />}
          <Button type="submit" color="primary" fullWidth className="font-medium" isLoading={busy}>
            Send reset link
          </Button>
          <Button
            variant="light"
            fullWidth
            startContent={<ArrowLeft size={16} />}
            onPress={() => switchMode("signin")}
          >
            Back to sign in
          </Button>
        </form>
      </AuthLayout>
    );

  return (
    <AuthLayout
      title="Job Hunt Copilot"
      subtitle={mode === "signin" ? "Welcome back. Sign in to continue." : "Create your account."}
    >
      <Tabs
        aria-label="Sign in or create account"
        fullWidth
        selectedKey={mode}
        onSelectionChange={(k) => switchMode(k as Mode)}
        classNames={{ base: "mb-5" }}
      >
        <Tab key="signin" title="Sign in" />
        <Tab key="signup" title="Create account" />
      </Tabs>
      <form onSubmit={submit} className="flex flex-col gap-4">
        {emailField}
        <div className="relative">
          <PasswordInput
            label="Password"
            isRequired
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            value={password}
            onValueChange={setPassword}
            description={mode === "signup" ? `At least ${MIN_PASSWORD} characters` : undefined}
            isInvalid={submitted && tooShort}
            errorMessage={`Use at least ${MIN_PASSWORD} characters`}
          />
          {mode === "signin" && (
            <button
              type="button"
              onClick={() => switchMode("forgot")}
              className="absolute top-0 right-0 text-small text-primary hover:underline"
            >
              Forgot password?
            </button>
          )}
        </div>
        {mode === "signup" && (
          <PasswordInput
            label="Confirm password"
            isRequired
            autoComplete="new-password"
            value={confirm}
            onValueChange={setConfirm}
            isInvalid={submitted && mismatch}
            errorMessage="Passwords don't match"
          />
        )}
        {notice && <Alert role="status" color="success" variant="faded" description={notice} />}
        {error && <Alert color="danger" variant="faded" description={error} />}
        <Button type="submit" color="primary" fullWidth className="font-medium" isLoading={busy}>
          {mode === "signin" ? "Sign in" : "Create account"}
        </Button>
        {GOOGLE && (
          <>
            <div className="flex items-center gap-3 text-tiny text-default-400">
              <Divider className="flex-1" />
              or
              <Divider className="flex-1" />
            </div>
            <Button variant="bordered" fullWidth startContent={<GoogleIcon />} onPress={google}>
              Continue with Google
            </Button>
          </>
        )}
      </form>
    </AuthLayout>
  );
}
