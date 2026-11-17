import { useId, type ReactNode } from "react";
import { cn } from "cn";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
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

/** shadcn Field: label, control, then the error (if any) or the hint. Ids wired for a11y. */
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
    <Field data-invalid={error ? true : undefined} className={className}>
      <div className={cn("flex items-center gap-0.5", hideLabel && "sr-only")}>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {/* Outside the <label> so the accessible name stays "Password", not "Password*". */}
        {required && (
          <span aria-hidden className="text-sm text-destructive">
            *
          </span>
        )}
      </div>
      {children}
      {error ? (
        <FieldError id={`${id}-msg`}>{error}</FieldError>
      ) : description ? (
        <FieldDescription id={`${id}-msg`}>{description}</FieldDescription>
      ) : null}
    </Field>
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
  const control = {
    id,
    required,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error || description ? `${id}-msg` : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onValueChange?.(e.target.value),
    ...input,
  };
  return (
    <FieldShell {...{ id, label, description, error, required, className, hideLabel }}>
      {startIcon || endAdornment ? (
        <InputGroup>
          {startIcon && <InputGroupAddon>{startIcon}</InputGroupAddon>}
          <InputGroupInput {...control} />
          {endAdornment && <InputGroupAddon align="inline-end">{endAdornment}</InputGroupAddon>}
        </InputGroup>
      ) : (
        <Input {...control} />
      )}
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
