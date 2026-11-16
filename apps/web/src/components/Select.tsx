import { useId, type SelectHTMLAttributes } from "react";

export function Select({
  label,
  children,
  className = "",
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  const id = useId();
  return (
    <div className={`flex w-full flex-col gap-2 ${className}`}>
      <label htmlFor={id} className="text-xs font-bold text-ink-2">
        {label}
      </label>
      <select
        id={id}
        {...props}
        className="h-12 w-full rounded-kit border border-line bg-white px-4 text-sm text-ink outline-none focus:border-[1.5px] focus:border-highlight"
      >
        {children}
      </select>
    </div>
  );
}
