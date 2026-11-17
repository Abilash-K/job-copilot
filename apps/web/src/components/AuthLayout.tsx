import { useState, type ReactNode } from "react";
import { Card, CardBody, CardHeader, Input, type InputProps } from "@heroui/react";
import { Eye, EyeOff, Lock } from "lucide-react";

/** Centered card on a soft gradient, shared by the sign-in and reset-password screens. */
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
    <div className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-default-50 px-4 py-10 dark:bg-background">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-48 left-1/2 size-[40rem] max-w-[200vw] -translate-x-1/2 rounded-full bg-gradient-to-br from-primary-200 via-secondary-200 to-transparent opacity-60 blur-3xl dark:opacity-25"
      />
      <Card shadow="lg" className="relative w-full max-w-sm">
        <CardHeader className="flex-col items-start gap-1 px-6 pt-7 pb-0">
          <img src="/icon.svg" alt="" className="mb-4 size-12 rounded-large shadow-md" />
          <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
          <p className="text-small text-default-500">{subtitle}</p>
        </CardHeader>
        <CardBody className="px-6 pt-5 pb-7">{children}</CardBody>
      </Card>
    </div>
  );
}

/** HeroUI Input with a show/hide toggle. */
export function PasswordInput(props: InputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <Input
      labelPlacement="outside"
      variant="bordered"
      placeholder="••••••••"
      {...props}
      type={visible ? "text" : "password"}
      startContent={<Lock size={16} className="text-default-400" />}
      endContent={
        <button
          type="button"
          className="rounded-small text-default-400 outline-none hover:text-default-600 focus-visible:outline-2 focus-visible:outline-focus"
          aria-label={visible ? "Hide password" : "Show password"}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      }
    />
  );
}
