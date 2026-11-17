import { useId, type ReactNode } from "react";
import { cn } from "cn";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

type Common = {
  label: ReactNode;
  description?: ReactNode;
  error?: string | null;
  required?: boolean;
  className?: string;
  /** Visually hide the label (still announced). */
  hideLabel?: boolean;
};

/** shadcn Label + control + hint/error, wired with ids so getByLabel / screen readers work. */
function FieldShell({
  id,
  label,
  description,
  error,
  required,
  className,
  hideLabel,
  children,
}: Common & { id: string; children: ReactNode }) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <div className={cn("flex items-center gap-0.5", hideLabel && "sr-only")}>
        <Label htmlFor={id}>{label}</Label>
        {/* Outside the <label> so the accessible name stays "Password", not "Password*". */}
        {required && (
          <span aria-hidden className="text-sm text-destructive">
            *
          </span>
        )}
      </div>
      {children}
      {error ? (
        <p id={`${id}-msg`} className="text-xs text-destructive">
          {error}
        </p>
      ) : description ? (
        <p id={`${id}-msg`} className="text-xs text-muted-foreground">
          {description}
        </p>
      ) : null}
    </div>
  );
}

export function TextField({
  label,
  description,
  error,
  required,
  className,
  hideLabel,
  onValueChange,
  startIcon,
  endAdornment,
  ...input
}: Common &
  Omit<React.ComponentProps<typeof Input>, "className"> & {
    onValueChange?: (v: string) => void;
    startIcon?: ReactNode;
    endAdornment?: ReactNode;
  }) {
  const id = useId();
  return (
    <FieldShell {...{ id, label, description, error, required, className, hideLabel }}>
      <div className="relative">
        {startIcon && (
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground [&_svg]:size-4">
            {startIcon}
          </span>
        )}
        <Input
          id={id}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || description ? `${id}-msg` : undefined}
          className={cn(startIcon && "pl-9", endAdornment && "pr-10")}
          onChange={(e) => onValueChange?.(e.target.value)}
          {...input}
        />
        {endAdornment && (
          <span className="absolute top-1/2 right-2 -translate-y-1/2">{endAdornment}</span>
        )}
      </div>
    </FieldShell>
  );
}

export function TextAreaField({
  label,
  description,
  error,
  required,
  className,
  hideLabel,
  onValueChange,
  textareaClassName,
  ...input
}: Common &
  Omit<React.ComponentProps<typeof Textarea>, "className"> & {
    onValueChange?: (v: string) => void;
    textareaClassName?: string;
  }) {
  const id = useId();
  return (
    <FieldShell {...{ id, label, description, error, required, className, hideLabel }}>
      <Textarea
        id={id}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || description ? `${id}-msg` : undefined}
        className={textareaClassName}
        onChange={(e) => onValueChange?.(e.target.value)}
        {...input}
      />
    </FieldShell>
  );
}

/** Native <select> (spec 9.1: native pickers on phones) styled by shadcn's NativeSelect. */
export function SelectField({
  label,
  description,
  error,
  required,
  className,
  hideLabel,
  value,
  onValueChange,
  options,
  size,
  ...rest
}: Common &
  Omit<React.ComponentProps<"select">, "className" | "size" | "value"> & {
    value: string;
    onValueChange: (v: string) => void;
    options: (string | { value: string; label: ReactNode })[];
    size?: "sm" | "default";
  }) {
  const id = useId();
  return (
    <FieldShell {...{ id, label, description, error, required, className, hideLabel }}>
      <NativeSelect
        id={id}
        size={size}
        containerClassName="w-full"
        value={value}
        required={required}
        aria-describedby={error || description ? `${id}-msg` : undefined}
        onChange={(e) => onValueChange(e.target.value)}
        {...rest}
      >
        {options.map((o) =>
          typeof o === "string" ? (
            <NativeSelectOption key={o} value={o}>
              {o}
            </NativeSelectOption>
          ) : (
            <NativeSelectOption key={o.value} value={o.value}>
              {o.label}
            </NativeSelectOption>
          ),
        )}
      </NativeSelect>
    </FieldShell>
  );
}
