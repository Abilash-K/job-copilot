import { useId, type InputHTMLAttributes } from "react";

/** Figma kit: Text Field (title H5, 48px field, 12px radius; focus = 1.5px highlight; error = 1.5px red). */
export function TextField({
  label,
  supportText,
  error,
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
  supportText?: string;
  error?: string;
}) {
  const id = useId();
  const help = error ?? supportText;
  return (
    <div className={`flex w-full flex-col gap-2 ${className}`}>
      {label && (
        <label
          htmlFor={id}
          className={`text-xs font-bold ${props.disabled ? "text-ink-4" : "text-ink-2"}`}
        >
          {label}
        </label>
      )}
      <input
        id={id}
        aria-invalid={!!error}
        aria-describedby={help ? `${id}-help` : undefined}
        {...props}
        className={`h-12 w-full rounded-kit border px-4 text-sm leading-5 text-ink outline-none placeholder:text-ink-4 disabled:bg-surface disabled:text-ink-4 ${
          error
            ? "border-[1.5px] border-error"
            : "border-line focus:border-[1.5px] focus:border-highlight"
        }`}
      />
      {help && (
        <p
          id={`${id}-help`}
          className={`text-[10px] leading-[14px] tracking-[0.15px] ${error ? "text-error-dark" : "text-ink-4"}`}
        >
          {help}
        </p>
      )}
    </div>
  );
}
