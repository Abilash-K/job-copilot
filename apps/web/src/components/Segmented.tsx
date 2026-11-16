/** Figma kit: Content Switcher (surface track, white selected pill). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; count?: number }[];
  label: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="mx-4 flex rounded-kit bg-surface p-1 md:mx-6 md:max-w-xl"
    >
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-11 flex-1 rounded-[10px] px-2 text-xs font-semibold ${value === o.value ? "bg-white text-ink shadow-sm" : "text-ink-3"}`}
        >
          {o.label}
          {o.count !== undefined && <span className="ml-1 text-ink-4">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}
