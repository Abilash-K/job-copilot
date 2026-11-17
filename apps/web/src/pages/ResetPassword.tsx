import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { AuthLayout, PasswordInput } from "@/components/AuthLayout";
import { authErrorMessage, useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { FieldGroup } from "@/components/ui/field";
import { TriangleAlert } from "lucide-react";
import { toast } from "sonner";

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
  const tooShort = password.length < MIN_PASSWORD;
  const mismatch = confirm !== password;

  if (!session)
    return (
      <AuthLayout title="Reset password" subtitle="This link is invalid or has expired.">
        <div className="flex flex-col gap-4">
          <Alert>
            <TriangleAlert />
            <AlertDescription>
              Request a new reset link from the sign-in page and open it on this device.
            </AlertDescription>
          </Alert>
          <Button onClick={() => navigate("/", { replace: true })} className="w-full">
            Go to sign in
          </Button>
        </div>
      </AuthLayout>
    );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setSubmitted(true);
    if (tooShort || mismatch) return;
    setBusy(true);
    const { error } = await supabase.auth
      .updateUser({ password })
      .catch((e: Error) => ({ error: e }));
    setBusy(false);
    if (error)
      toast.error("Couldn't set the new password", {
        description: authErrorMessage(error.message),
      });
    else {
      toast.success("Password updated");
      endRecovery();
      navigate("/", { replace: true });
    }
  }

  return (
    <AuthLayout title="Set a new password" subtitle={session.user.email}>
      <form onSubmit={submit}>
        <FieldGroup>
          <PasswordInput
            label="New password"
            required
            autoComplete="new-password"
            value={password}
            onValueChange={setPassword}
            description={`At least ${MIN_PASSWORD} characters`}
            error={submitted && tooShort ? `Use at least ${MIN_PASSWORD} characters` : undefined}
          />
          <PasswordInput
            label="Confirm password"
            required
            autoComplete="new-password"
            value={confirm}
            onValueChange={setConfirm}
            error={submitted && mismatch ? "Passwords don't match" : undefined}
          />
          <Button type="submit" className="w-full" loading={busy}>
            Update password
          </Button>
        </FieldGroup>
      </form>
    </AuthLayout>
  );
}
