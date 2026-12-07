import { useEffect, useRef } from "react";
import { AlertTriangle, X } from "lucide-react";
import { registerEscapeHandler } from "../../lib/escape-stack";

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "warning" | "primary";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const unsub = registerEscapeHandler(() => {
      if (!busy) onCancel();
    });
    return () => {
      unsub();
      prevFocus?.focus?.();
    };
  }, [open, busy, onCancel]);

  if (!open) return null;

  const btnCls =
    tone === "danger"
      ? "bg-[#d33b39] text-white hover:bg-[#b52e2c]"
      : tone === "warning"
        ? "bg-[#c87600] text-white hover:bg-[#a66200]"
        : "bg-[#0b5cff] text-white hover:bg-[#094ed4]";

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        className="w-full max-w-md rounded-xl border border-[#e3e5e9] bg-white p-5 shadow-xl"
      >
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
              tone === "danger"
                ? "bg-[#ffefec] text-[#d33b39]"
                : tone === "warning"
                  ? "bg-[#fff3df] text-[#c87600]"
                  : "bg-[#ebf6ff] text-[#0b5cff]"
            }`}
          >
            <AlertTriangle className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0 flex-1">
            <h3 id="confirm-dialog-title" className="text-sm font-semibold text-[#1f2128]">
              {title}
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#5e6370]">{message}</p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close confirmation dialog"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-9 rounded-full border border-[#e3e5e9] bg-white px-4 text-xs font-medium text-[#1f2128] hover:bg-[#f6f7f8] cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`h-9 rounded-full px-4 text-xs font-semibold transition cursor-pointer disabled:opacity-60 ${btnCls}`}
          >
            {busy ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
