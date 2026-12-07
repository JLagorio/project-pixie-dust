import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, ChevronLeft, ChevronRight, Maximize2, Minimize2, X } from "lucide-react";
import { registerEscapeHandler } from "../../lib/escape-stack";

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  recordKind?: string;
  positionLabel?: string;
  onBack?: () => void;
  backLabel?: string;
  onPrev?: () => void;
  onNext?: () => void;
  onOpenFull?: () => void;
  openFullLabel?: string;
  actions?: React.ReactNode;
  modal?: boolean;
  widthClass?: string;
  children: React.ReactNode;
}

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  recordKind,
  positionLabel,
  onBack,
  backLabel = "Back",
  onPrev,
  onNext,
  onOpenFull,
  openFullLabel = "Open full record",
  actions,
  modal = false,
  widthClass = "max-w-[580px]",
  children,
}: DrawerProps) {
  const [expanded, setExpanded] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    return registerEscapeHandler(() => onCloseRef.current());
  }, [open]);

  if (!open) return null;

  const resolvedWidth = expanded ? "max-w-[880px]" : widthClass;

  const eyebrow = recordKind
    ? `${recordKind} preview`
    : subtitle || "Record preview";

  const panel = (
    <aside
      role="dialog"
      aria-modal={modal}
      aria-label={title}
      className={`pointer-events-auto flex h-full w-full ${resolvedWidth} flex-col border-l border-[#e3e5e9] bg-white transition-[max-width] duration-150 shadow-[0_0_0_1px_rgb(24_24_29/0.06),-16px_0_32px_-16px_rgb(24_24_29/0.16)]`}
    >
      <div className="border-b border-[#ebedf0] bg-white px-5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-[12px] font-medium text-[#6e7380]">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex h-6 shrink-0 items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-2 text-[11.5px] font-semibold text-[#353a46] hover:bg-[#f4f5f7] cursor-pointer"
              >
                <ChevronLeft className="h-3 w-3" />
                <span>{backLabel}</span>
              </button>
            )}
            <span className="truncate">{eyebrow}</span>
            {positionLabel && (
              <span className="num shrink-0 rounded-full bg-[#f4f5f7] px-2 py-0.5 text-[11px] font-semibold text-[#4a4f5c]">
                {positionLabel}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {(onPrev || onNext) && (
              <div className="inline-flex items-center rounded-lg border border-[#e3e5e9] bg-white p-0.5">
                <button
                  type="button"
                  onClick={onPrev}
                  disabled={!onPrev}
                  aria-label="Previous record"
                  className="inline-grid h-6 w-6 place-items-center rounded-full text-[#4a4f5c] hover:bg-[#f2f3f5] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onNext}
                  disabled={!onNext}
                  aria-label="Next record"
                  className="inline-grid h-6 w-6 place-items-center rounded-full text-[#4a4f5c] hover:bg-[#f2f3f5] disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {onOpenFull && (
              <button
                type="button"
                onClick={onOpenFull}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#e8efff] px-3 text-[12px] font-semibold text-[#0b5cff] transition hover:bg-[#dbe6ff] cursor-pointer whitespace-nowrap"
              >
                <span>{openFullLabel}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            )}
            {actions}
            <button
              type="button"
              onClick={() => setExpanded((e) => !e)}
              title={expanded ? "Restore standard width" : "Expand preview sheet"}
              aria-label={expanded ? "Restore preview width" : "Expand preview sheet"}
              className="hidden sm:inline-grid h-8 w-8 place-items-center rounded-full border border-[#e3e5e9] bg-white text-[#4a4f5c] hover:bg-[#f2f3f5] hover:text-[#1f2128] cursor-pointer"
            >
              {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="inline-grid h-8 w-8 place-items-center rounded-full border border-[#e3e5e9] bg-white text-[#4a4f5c] hover:bg-[#f2f3f5] hover:text-[#1f2128] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <h3 className="mt-1.5 truncate text-[15px] font-semibold text-[#1f2128]">{title}</h3>
      </div>
      <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
    </aside>
  );

  if (!modal) {
    return createPortal(
      <div className="pointer-events-none fixed inset-y-0 right-0 z-40 flex justify-end pt-[60px]">
        {panel}
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1f2128]/20"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {panel}
    </div>,
    document.body,
  );
}
