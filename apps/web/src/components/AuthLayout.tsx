import { useState, type ReactNode } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { TextField } from "./app/Field";

/** Centered card, shared by the sign-in and reset-password screens. */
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
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-muted/50 px-4 py-10 dark:bg-background">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-48 left-1/2 size-[40rem] max-w-[200vw] -translate-x-1/2 rounded-full bg-gradient-to-br from-primary/20 to-transparent blur-3xl"
      />
      <Card className="relative w-full max-w-sm shadow-lg">
        <CardHeader>
          <img src="/icon.svg" alt="" className="mb-3 size-12 rounded-lg shadow-md" />
          <CardTitle>
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          </CardTitle>
          <CardDescription>{subtitle}</CardDescription>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </div>
  );
}

/** Password field with a show/hide toggle. */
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
        <button
          type="button"
          className="grid size-7 place-items-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={visible ? "Hide password" : "Show password"}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      }
    />
  );
}
