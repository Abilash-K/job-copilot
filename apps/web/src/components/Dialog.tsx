import { useEffect, useRef, type ReactNode } from "react";

/** Figma kit: Dialog (white sheet, 16px radius, title H3, actions at the bottom). Bottom sheet on mobile. */
export function Dialog({
  open,
  title,
  onClose,
  children,
  actions,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  actions: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-0 mt-auto w-full max-w-none rounded-t-2xl bg-white p-0 backdrop:bg-ink/40 md:m-auto md:max-w-md md:rounded-2xl"
    >
      <div className="flex max-h-[85dvh] flex-col">
        <h2 className="px-4 pt-5 pb-3 text-base font-bold text-ink">{title}</h2>
        <div className="flex-1 overflow-y-auto px-4 pb-4">{children}</div>
        <div className="flex gap-2 border-t border-line-2/60 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          {actions}
        </div>
      </div>
    </dialog>
  );
}
