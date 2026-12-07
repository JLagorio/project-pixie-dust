import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { cn } from "cn";
import { registerEscapeHandler } from "../../lib/escape-stack";

export interface SelectOption {
  value: string;
  label: string;
  hint?: string;
}

interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  label?: string;
  variant?: "field" | "filter" | "compact" | "inline";
  renderValue?: (selected: SelectOption | undefined) => ReactNode;
  searchable?: boolean;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function Select({
  value,
  onChange,
  options,
  placeholder = "Choose…",
  label,
  variant = "field",
  renderValue,
  searchable,
  disabled = false,
  className = "",
  ariaLabel,
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [pos, setPos] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 220,
  });
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = options.find((o) => o.value === value);
  const showSearch = searchable ?? options.length > 7;
  const filtered = query.trim()
    ? options.filter((o) =>
        `${o.label} ${o.hint || ""}`.toLowerCase().includes(query.trim().toLowerCase()),
      )
    : options;

  const updatePosition = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.bottom < 56 || r.top > window.innerHeight) {
      setOpen(false);
      return;
    }
    const minW = Math.max(variant === "field" ? r.width : 220, 190);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - minW - 12));
    const estimatedH = Math.min(280, (showSearch ? 52 : 16) + Math.max(1, filtered.length) * 34);
    const spaceBelow = window.innerHeight - r.bottom;
    const top =
      spaceBelow < estimatedH + 16 && r.top > estimatedH + 16
        ? Math.max(8, r.top - estimatedH - 6)
        : r.bottom + 6;
    setPos({ top, left, width: minW });
  }, [filtered.length, showSearch, variant]);

  useEffect(() => {
    if (!open) return;
    const idx = Math.max(
      0,
      filtered.findIndex((o) => o.value === value),
    );
    setActiveIdx(idx);
    updatePosition();

    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || popRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (popRef.current && e.target instanceof Node && popRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };
    document.addEventListener("mousedown", onDocDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", updatePosition);
    const unsubEsc = registerEscapeHandler(() => {
      setOpen(false);
      btnRef.current?.focus();
    });
    const timer = window.setTimeout(() => searchRef.current?.focus(), 10);
    return () => {
      window.clearTimeout(timer);
      unsubEsc();
      document.removeEventListener("mousedown", onDocDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", updatePosition);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleMenuKeyDown = (e: React.KeyboardEvent) => {
    if (!open || filtered.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % filtered.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = filtered[activeIdx];
      if (chosen) {
        onChange(chosen.value);
        setOpen(false);
        btnRef.current?.focus();
      }
    }
  };

  const isFilterActive = variant === "filter" && value !== "";
  const isFullWidth = variant === "field" || className.includes("w-full");

  const btnClasses =
    variant === "filter"
      ? cn(
          "inline-flex max-w-full h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors cursor-pointer whitespace-nowrap",
          isFilterActive
            ? "border-info-border bg-primary-soft text-primary hover:bg-primary-soft/80 pr-7"
            : "border-border bg-background text-[#474e5c] hover:border-info-border hover:bg-primary-soft/35 hover:text-primary",
        )
      : variant === "compact"
        ? cn(
            isFullWidth ? "flex w-full rounded-xl" : "inline-flex rounded-full",
            "max-w-full h-8 items-center justify-between gap-2 border border-border bg-background px-3 text-xs font-medium text-foreground hover:border-info-border/80 hover:bg-accent cursor-pointer whitespace-nowrap",
          )
        : variant === "inline"
          ? cn(
              isFullWidth ? "flex w-full" : "inline-flex",
              "max-w-full min-h-[28px] items-center justify-between gap-1.5 rounded-md border border-transparent bg-transparent px-1.5 py-0.5 text-[13px] font-medium text-foreground transition-colors hover:border-border hover:bg-accent focus:border-ring focus:bg-background focus:outline-none cursor-pointer",
            )
          : "flex h-9 w-full max-w-full items-center justify-between gap-2 rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground hover:border-info-border/80 hover:bg-accent/50 focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/20 cursor-pointer";

  return (
    <div
      className={cn(
        "relative max-w-full",
        isFullWidth ? "w-full" : "inline-flex items-center",
        className,
      )}
      data-no-row-click="true"
    >
      <button
        ref={btnRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel || label || placeholder}
        data-custom-select="true"
        onClick={(e) => {
          e.stopPropagation();
          if (disabled) return;
          setQuery("");
          setOpen((v) => !v);
        }}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setQuery("");
            setOpen(true);
          } else if (open) {
            handleMenuKeyDown(e);
          }
        }}
        className={cn(btnClasses, disabled && "cursor-not-allowed opacity-60")}
      >
        <span className="min-w-0 truncate">
          {variant === "filter" ? (
            isFilterActive ? (
              <>
                <span className="text-primary">{label || placeholder}:</span>{" "}
                <span className="font-semibold">{selected?.label || value}</span>
              </>
            ) : (
              label || placeholder
            )
          ) : renderValue ? (
            renderValue(selected)
          ) : selected ? (
            selected.label
          ) : (
            <span className="text-muted-foreground">{placeholder}</span>
          )}
        </span>
        {!isFilterActive && <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
      </button>

      {isFilterActive && (
        <button
          type="button"
          aria-label={`Clear ${label || placeholder}`}
          onClick={(e) => {
            e.stopPropagation();
            onChange("");
            setOpen(false);
          }}
          className="absolute right-1.5 inline-grid h-5 w-5 place-items-center rounded-full text-primary hover:bg-info-border/50 cursor-pointer"
        >
          <X className="h-3 w-3" />
        </button>
      )}

      {open &&
        createPortal(
          <div
            ref={popRef}
            onKeyDown={handleMenuKeyDown}
            onMouseDown={(e) => e.stopPropagation()}
            style={{ top: pos.top, left: pos.left, minWidth: pos.width }}
            className="fixed z-[80] max-w-[340px] rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-md"
          >
            {showSearch && (
              <div className="mb-1.5 flex items-center gap-1.5 rounded-md border border-input bg-background px-2.5 py-1.5">
                <Search className="h-3.5 w-3.5 text-muted-foreground" />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setActiveIdx(0);
                  }}
                  placeholder={`Search ${label?.toLowerCase() || "options"}…`}
                  className="w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
                />
              </div>
            )}
            <ul role="listbox" aria-label={label || placeholder} className="max-h-60 overflow-y-auto">
              {variant === "filter" && value !== "" && (
                <li>
                  <button
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => {
                      onChange("");
                      setOpen(false);
                      btnRef.current?.focus();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    All ({label || "Reset"})
                  </button>
                </li>
              )}
              {filtered.length === 0 ? (
                <li className="px-3 py-2 text-xs text-muted-foreground">No matches</li>
              ) : (
                filtered.map((opt, idx) => {
                  const isSel = opt.value === value;
                  const isActive = idx === activeIdx;
                  return (
                    <li key={opt.value}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSel}
                        onMouseEnter={() => setActiveIdx(idx)}
                        onClick={() => {
                          onChange(opt.value);
                          setOpen(false);
                          btnRef.current?.focus();
                        }}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors cursor-pointer",
                          isSel
                            ? "bg-primary-soft font-medium text-primary"
                            : isActive
                              ? "bg-accent text-accent-foreground"
                              : "text-popover-foreground hover:bg-accent",
                        )}
                      >
                        <span className="truncate">
                          {opt.label}
                          {opt.hint && (
                            <span className="ml-1.5 text-xs text-muted-foreground">{opt.hint}</span>
                          )}
                        </span>
                        {isSel && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  );
}
