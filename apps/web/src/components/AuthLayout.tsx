import { useState, type ReactNode } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputGroupButton } from "@/components/ui/input-group";
import { Logo } from "./app/Logo";
import { TextField } from "./app/Field";

/** shadcn login-block layout: brand above a centered card. */
export function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-muted p-6 md:p-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <div className="flex items-center gap-2 self-center font-medium">
          <Logo className="size-7" />
          Job Copilot
        </div>
        <Card>
          <CardHeader className="text-center">
            <CardTitle className="text-xl">
              <h1>{title}</h1>
            </CardTitle>
            <CardDescription>{subtitle}</CardDescription>
          </CardHeader>
          <CardContent>{children}</CardContent>
        </Card>
      </div>
    </div>
  );
}

/** Password field with a show/hide toggle (shadcn InputGroup). */
export function PasswordInput(
  props: Omit<React.ComponentProps<typeof TextField>, "type" | "startIcon" | "endAdornment">,
) {
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      placeholder="••••••••"
      {...props}
      type={visible ? "text" : "password"}
      startIcon={<Lock />}
      endAdornment={
        <InputGroupButton
          size="icon-xs"
          aria-label={visible ? "Hide password" : "Show password"}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </InputGroupButton>
      }
    />
  );
}
