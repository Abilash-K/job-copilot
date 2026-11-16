import { useId, type TextareaHTMLAttributes } from "react";

/** Figma kit: Text Area (title H5, 12px radius field, 12/16 padding; focus = 1.5px highlight; error = red). */
export function TextArea({
  label,
  supportText,
  error,
  className = "",
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label?: string;
  supportText?: string;
  error?: string;
}) {
  const id = useId();
  const help = error ?? supportText;
  return (
    <div className={`flex w-full flex-col gap-2 ${className}`}>
      {label && (
        <label htmlFor={id} className="text-xs font-bold text-ink-2">
          {label}
        </label>
      )}
      <textarea
        id={id}
        aria-invalid={!!error}
        {...props}
        className={`min-h-24 w-full rounded-kit border px-4 py-3 text-sm leading-5 text-ink outline-none placeholder:text-ink-4 ${
          error
            ? "border-[1.5px] border-error"
            : "border-line focus:border-[1.5px] focus:border-highlight"
        } ${props.readOnly ? "bg-surface" : ""}`}
      />
      {help && (
        <p
          className={`text-[10px] leading-[14px] tracking-[0.15px] ${error ? "text-error-dark" : "text-ink-4"}`}
        >
          {help}
        </p>
      )}
    </div>
  );
}
