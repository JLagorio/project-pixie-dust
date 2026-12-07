import React, { useRef } from "react";
import {
  Dialog as UiDialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "cn";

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
  const contentRef = useRef<HTMLDivElement>(null);

  return (
    <UiDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        ref={contentRef}
        onOpenAutoFocus={(e) => {
          const target = contentRef.current?.querySelector<HTMLElement>(
            "[data-autofocus], input:not([disabled]), textarea:not([disabled]), select:not([disabled])",
          );
          if (target) {
            e.preventDefault();
            target.focus();
          }
        }}
        className={cn(
          "flex max-h-[88vh] flex-col gap-0 overflow-hidden rounded-xl border-border bg-card p-0 text-card-foreground shadow-lg",
          wide ? "sm:max-w-2xl" : "sm:max-w-lg",
        )}
      >
        <DialogHeader className="border-b border-border px-6 py-4 text-left">
          <DialogTitle className="text-base font-semibold text-foreground">{title}</DialogTitle>
          {subtitle && (
            <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
              {subtitle}
            </DialogDescription>
          )}
        </DialogHeader>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <DialogFooter className="border-t border-border bg-muted/40 px-6 py-3.5 sm:justify-end [&_button]:rounded-lg [&_button]:whitespace-nowrap">
            {footer}
          </DialogFooter>
        )}
      </DialogContent>
    </UiDialog>
  );
}
