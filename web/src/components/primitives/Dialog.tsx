import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { registerEscapeHandler } from "../../lib/escape-stack";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  wide = false,
}: DialogProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const timer = window.setTimeout(() => {
      const firstInput = containerRef.current?.querySelector<HTMLElement>(
        "[data-autofocus], input:not([disabled]), textarea:not([disabled]), select:not([disabled])",
      );
      firstInput?.focus();
    }, 10);
    const unsub = registerEscapeHandler(() => onCloseRef.current());
    return () => {
      window.clearTimeout(timer);
      unsub();
      prevFocus?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1f2128]/35 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`flex max-h-[88vh] w-full flex-col overflow-hidden rounded-xl bg-white shadow-[0_0_0_1px_rgb(31_33_40/0.06),0_24px_48px_-12px_rgb(31_33_40/0.25)] ${
          wide ? "max-w-2xl" : "max-w-lg"
        }`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#ebedf0] px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-[16px] font-semibold text-[#1f2128]">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#6e7380]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="inline-grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[#6e7380] hover:bg-[#f2f3f5] hover:text-[#1f2128] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-[#ebedf0] bg-[#fafafb] px-6 py-3.5 [&_button]:rounded-lg [&_button]:whitespace-nowrap [&_button[type='submit']]:bg-[#0b5cff]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
