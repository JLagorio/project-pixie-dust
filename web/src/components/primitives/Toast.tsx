import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useApp } from "../../context/AppContext";

export function ToastStack() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Notifications"
      className="fixed right-5 bottom-5 z-[90] flex max-w-sm flex-col gap-2"
    >
      {toasts.map((t) => {
        const Icon = t.tone === "error" ? XCircle : t.tone === "info" ? Info : CheckCircle2;
        const iconColor =
          t.tone === "error"
            ? "text-[#f2716c]"
            : t.tone === "info"
              ? "text-[#7ab8ff]"
              : "text-[#3fc48f]";
        return (
          <div
            key={t.id}
            role="status"
            className="flex items-center gap-2.5 rounded-xl bg-[#16202e] px-4 py-3 text-sm text-white shadow-xl"
          >
            <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} />
            <span className="flex-1 text-[13px] font-medium">{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              aria-label="Dismiss notification"
              className="rounded-full p-1 text-white/70 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
