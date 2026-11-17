import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Button } from "@heroui/react";
import { AuthLayout, PasswordInput } from "@/components/AuthLayout";
import { authErrorMessage, useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

const MIN_PASSWORD = 8;

/**
 * Landing page of the password-reset email. supabase-js reads the recovery token from the URL,
 * signs the user in and emits PASSWORD_RECOVERY; here they choose a new password.
 */
export function ResetPassword() {
  const { session, endRecovery } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const tooShort = password.length < MIN_PASSWORD;
  const mismatch = confirm !== password;

  if (!session)
    return (
      <AuthLayout title="Reset password" subtitle="This link is invalid or has expired.">
        <div className="flex flex-col gap-4">
          <Alert
            color="warning"
            variant="faded"
            description="Request a new reset link from the sign-in page and open it on this device."
          />
          <Button color="primary" fullWidth onPress={() => navigate("/", { replace: true })}>
            Go to sign in
          </Button>
        </div>
      </AuthLayout>
    );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setSubmitted(true);
    setError(undefined);
    if (tooShort || mismatch) return;
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) setError(authErrorMessage(error.message));
    else {
      endRecovery();
      navigate("/", { replace: true });
    }
  }

  return (
    <AuthLayout title="Set a new password" subtitle={session.user.email}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <PasswordInput
          label="New password"
          isRequired
          autoComplete="new-password"
          value={password}
          onValueChange={setPassword}
          description={`At least ${MIN_PASSWORD} characters`}
          isInvalid={submitted && tooShort}
          errorMessage={`Use at least ${MIN_PASSWORD} characters`}
        />
        <PasswordInput
          label="Confirm password"
          isRequired
          autoComplete="new-password"
          value={confirm}
          onValueChange={setConfirm}
          isInvalid={submitted && mismatch}
          errorMessage="Passwords don't match"
        />
        {error && <Alert color="danger" variant="faded" description={error} />}
        <Button type="submit" color="primary" fullWidth className="font-medium" isLoading={busy}>
          Update password
        </Button>
      </form>
    </AuthLayout>
  );
}
