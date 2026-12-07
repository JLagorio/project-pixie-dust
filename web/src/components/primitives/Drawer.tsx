import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, ChevronLeft, ChevronRight, Maximize2, Minimize2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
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
      className={cn(
        "pointer-events-auto flex h-full w-full flex-col border-l border-border bg-background text-foreground shadow-lg transition-[max-width] duration-150",
        resolvedWidth,
      )}
    >
      <div className="border-b border-border bg-background px-5 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-xs font-medium text-muted-foreground">
            {onBack && (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={onBack}
                className="h-6 rounded-lg px-2 text-[11.5px] font-semibold"
              >
                <ChevronLeft className="h-3 w-3" />
                <span>{backLabel}</span>
              </Button>
            )}
            <span className="truncate">{eyebrow}</span>
            {positionLabel && (
              <Badge
                variant="secondary"
                className="num shrink-0 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground"
              >
                {positionLabel}
              </Badge>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {(onPrev || onNext) && (
              <div className="inline-flex items-center rounded-lg border border-border bg-background p-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={onPrev}
                  disabled={!onPrev}
                  aria-label="Previous record"
                  className="rounded-md text-muted-foreground hover:text-foreground"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={onNext}
                  disabled={!onNext}
                  aria-label="Next record"
                  className="rounded-md text-muted-foreground hover:text-foreground"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
            {onOpenFull && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onOpenFull}
                className="h-8 rounded-lg bg-primary-soft px-3 text-xs font-semibold text-primary hover:bg-primary-soft/80 hover:text-primary whitespace-nowrap"
              >
                <span>{openFullLabel}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Button>
            )}
            {actions}
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={() => setExpanded((e) => !e)}
              title={expanded ? "Restore standard width" : "Expand preview sheet"}
              aria-label={expanded ? "Restore preview width" : "Expand preview sheet"}
              className="hidden sm:inline-flex rounded-lg text-muted-foreground hover:text-foreground"
            >
              {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="rounded-lg text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <h3 className="mt-1.5 truncate text-[15px] font-semibold text-foreground">{title}</h3>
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
      className="fixed inset-0 z-50 flex justify-end bg-foreground/20"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {panel}
    </div>,
    document.body,
  );
}
