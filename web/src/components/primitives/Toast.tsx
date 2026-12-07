import { createPortal } from "react-dom";
import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import { useApp } from "../../context/AppContext";

export function ToastStack() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return createPortal(
    <div
      role="region"
      aria-label="Notifications"
      className="fixed right-5 bottom-5 z-[90] flex max-w-sm flex-col gap-2"
    >
      {toasts.map((t) => {
        const Icon = t.tone === "error" ? XCircle : t.tone === "info" ? Info : CheckCircle2;
        const accentCls =
          t.tone === "error"
            ? "border-l-danger"
            : t.tone === "info"
              ? "border-l-info"
              : "border-l-success";
        const iconColor =
          t.tone === "error"
            ? "text-danger"
            : t.tone === "info"
              ? "text-info"
              : "text-success";
        return (
          <div
            key={t.id}
            role="status"
            className={cn(
              "flex items-center gap-2.5 rounded-xl border border-border border-l-4 bg-card px-4 py-3 text-sm text-card-foreground shadow-lg",
              accentCls,
            )}
          >
            <Icon className={cn("h-4 w-4 shrink-0", iconColor)} />
            <span className="flex-1 text-[13px] font-medium">{t.message}</span>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="rounded-md text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        );
      })}
    </div>,
    document.body,
  );
}
