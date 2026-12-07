import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import { registerEscapeHandler } from "../../lib/escape-stack";

interface DatePickerProps {
  value: string;
  onChange: (isoDate: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  variant?: "field" | "inline";
  className?: string;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function parseIso(v: string): Date {
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) {
    const [y, m, d] = v.slice(0, 10).split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date();
}

function addDaysIso(days: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

function formatDisplay(v: string): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(v)) return "";
  const dt = parseIso(v);
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function DatePicker({
  value,
  onChange,
  placeholder = "Choose date…",
  ariaLabel = "Date",
  variant = "field",
  className = "",
}: DatePickerProps) {
  const [open, setOpen] = useState(false);
  const initial = parseIso(value);
  const [viewYear, setViewYear] = useState(initial.getFullYear());
  const [viewMonth, setViewMonth] = useState(initial.getMonth());
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const base = parseIso(value);
    setViewYear(base.getFullYear());
    setViewMonth(base.getMonth());

    const place = () => {
      const el = btnRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.bottom < 56 || r.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      const left = Math.max(8, Math.min(r.left, window.innerWidth - 280));
      const top =
        window.innerHeight - r.bottom < 320 && r.top > 330
          ? Math.max(8, r.top - 320)
          : r.bottom + 6;
      setPos({ top, left });
    };
    place();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (btnRef.current?.contains(t) || popRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (popRef.current && e.target instanceof Node && popRef.current.contains(e.target)) return;
      place();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onScroll, true);
    const unsubEsc = registerEscapeHandler(() => {
      setOpen(false);
      btnRef.current?.focus();
    });
    return () => {
      unsubEsc();
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, value]);

  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells: Array<number | null> = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };
  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const formatted = formatDisplay(value);

  return (
    <div
      className={cn(
        "relative",
        variant === "inline" ? "inline-flex max-w-full items-center" : "w-full",
        className,
      )}
      data-no-row-click="true"
    >
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        data-custom-datepicker="true"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={
          variant === "inline"
            ? cn(
                "inline-flex max-w-full min-h-[28px] items-center justify-between gap-1.5 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-[13px] font-medium text-foreground transition-colors hover:border-border hover:bg-muted focus:border-ring focus:bg-background focus:outline-none cursor-pointer",
                value && "pr-6",
              )
            : cn(
                "flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground hover:bg-accent/50 focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/20 cursor-pointer",
                value && "pr-8",
              )
        }
      >
        <span className="flex items-center gap-2 truncate">
          <Calendar className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className={formatted ? "text-foreground" : "text-muted-foreground"}>
            {formatted || placeholder}
          </span>
        </span>
      </button>

      {value && (
        <button
          type="button"
          aria-label="Clear date"
          onClick={(e) => {
            e.stopPropagation();
            onChange("");
          }}
          className="absolute right-1.5 inline-grid h-5 w-5 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}

      {open &&
        createPortal(
          <div
            ref={popRef}
            role="dialog"
            aria-label="Calendar picker"
            onMouseDown={(e) => e.stopPropagation()}
            style={{ top: pos.top, left: pos.left }}
            className="fixed z-[85] w-[276px] rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-md"
          >
            <div className="mb-2 flex items-center justify-between">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={prevMonth}
                className="rounded-lg text-muted-foreground hover:text-foreground"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <span className="text-xs font-semibold text-foreground">
                {MONTHS[viewMonth]} {viewYear}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={nextMonth}
                className="rounded-lg text-muted-foreground hover:text-foreground"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-medium text-muted-foreground">
              {DAYS.map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {cells.map((day, idx) => {
                if (day == null) return <div key={`e-${idx}`} />;
                const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                const active = value === iso;
                return (
                  <button
                    key={iso}
                    type="button"
                    onClick={() => {
                      onChange(iso);
                      setOpen(false);
                      btnRef.current?.focus();
                    }}
                    className={cn(
                      "rounded-full py-1.5 text-xs font-medium transition-colors cursor-pointer",
                      active
                        ? "bg-primary text-primary-foreground"
                        : "text-foreground hover:bg-accent",
                    )}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-border pt-2">
              <div className="flex items-center gap-1">
                {[
                  { label: "Today", days: 0 },
                  { label: "+14d", days: 14 },
                  { label: "+30d", days: 30 },
                  { label: "+90d", days: 90 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      onChange(addDaysIso(preset.days));
                      setOpen(false);
                      btnRef.current?.focus();
                    }}
                    className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:bg-primary-soft hover:text-primary cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                  btnRef.current?.focus();
                }}
                className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
