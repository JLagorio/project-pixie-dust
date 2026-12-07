import { useEffect, useRef, useState } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "cn";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import type { SearchResult } from "../../types";
import { StatusBadge } from "./StatusBadge";

const QUICK_ROUTES = [
  { label: "Home Dashboard", route: "/" },
  { label: "Portfolio", route: "/portfolio" },
  { label: "My Work", route: "/my-work" },
  { label: "Review Queue", route: "/review-queue" },
  { label: "Products & Components", route: "/products" },
  { label: "Frameworks & Integrations", route: "/frameworks" },
  { label: "AI Agents Approvals", route: "/ai-agents" },
  { label: "System & Boundary", route: "/system" },
  { label: "Controls & SCTM", route: "/controls" },
  { label: "SCTM Workbook", route: "/sctm" },
  { label: "Requirements", route: "/requirements" },
  { label: "Documents & SSP", route: "/documents" },
  { label: "Assessments & Findings", route: "/findings" },
  { label: "Authorization & SIA", route: "/authorization" },
  { label: "People & Roles", route: "/people" },
  { label: "Event Log", route: "/event-log" },
];

export function CommandPalette() {
  const { searchOpen, setSearchOpen, navigate } = useApp();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!searchOpen) return;
    setQuery("");
    setResults([]);
    setActiveIdx(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 15);
    return () => {
      window.clearTimeout(timer);
    };
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    const q = query.trim();
    if (!q) {
      setResults([]);
      setActiveIdx(0);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const hits = await api.search(q);
        setResults(hits);
        setActiveIdx(0);
      } finally {
        setLoading(false);
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [query, searchOpen]);

  const isEmptyQuery = !query.trim();
  const itemsCount = isEmptyQuery ? QUICK_ROUTES.length : results.length;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (itemsCount === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % itemsCount);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => (i - 1 + itemsCount) % itemsCount);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (isEmptyQuery) {
        const item = QUICK_ROUTES[activeIdx];
        if (item) {
          navigate(item.route);
          setSearchOpen(false);
        }
      } else {
        const hit = results[activeIdx];
        if (hit) {
          navigate(hit.route, hit.program_code ? { programCode: hit.program_code } : undefined);
          setSearchOpen(false);
        }
      }
    }
  };

  return (
    <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          inputRef.current?.focus();
        }}
        onKeyDown={handleKeyDown}
        className="top-[14%] translate-y-0 gap-0 overflow-hidden rounded-2xl border-border bg-popover p-0 text-popover-foreground shadow-xl sm:max-w-2xl"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Search workspace</DialogTitle>
          <DialogDescription>
            Search programs, controls, requirements, evidence, findings, and POA&amp;M items.
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search programs, controls (e.g. SI-2), requirements, evidence, findings, POA&M…"
            className="w-full bg-transparent text-[13.5px] text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => setSearchOpen(false)}
            aria-label="Close search"
            className="h-7 w-7 rounded-lg text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2.5">
          {isEmptyQuery ? (
            <div className="p-1.5">
              <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                Quick navigation · ↑↓ to select, Enter to open
              </div>
              <div className="grid gap-1 sm:grid-cols-2">
                {QUICK_ROUTES.map((item, idx) => (
                  <button
                    key={item.route}
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => {
                      navigate(item.route);
                      setSearchOpen(false);
                    }}
                    className={cn(
                      "flex items-center justify-between rounded-[10px] px-3 py-2 text-left text-[13px] font-medium transition-colors cursor-pointer",
                      idx === activeIdx
                        ? "bg-primary-soft text-primary"
                        : "text-foreground hover:bg-primary-soft hover:text-primary",
                    )}
                  >
                    <span>{item.label}</span>
                    <ArrowRight className="h-3.5 w-3.5 opacity-60" />
                  </button>
                ))}
              </div>
            </div>
          ) : loading ? (
            <div className="px-4 py-8 text-center text-[13px] text-muted-foreground">
              Searching records…
            </div>
          ) : results.length === 0 ? (
            <div className="px-4 py-8 text-center text-[13px] text-muted-foreground">
              No records match “{query}”.
            </div>
          ) : (
            <div className="divide-y divide-border">
              {results.map((r, idx) => (
                <button
                  key={`${r.kind}-${r.id}-${r.program_code || idx}`}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    navigate(r.route, r.program_code ? { programCode: r.program_code } : undefined);
                    setSearchOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 rounded-[10px] px-3 py-2.5 text-left transition-colors cursor-pointer",
                    idx === activeIdx ? "bg-primary-soft/80" : "hover:bg-primary-soft/60",
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge
                        variant="secondary"
                        className="shrink-0 whitespace-nowrap bg-muted px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground"
                      >
                        {r.kind}
                      </Badge>
                      <span className="truncate text-[13px] font-semibold text-foreground">
                        {r.title}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs text-muted-foreground">{r.subtitle}</div>
                  </div>
                  {r.status && <StatusBadge label={r.status} />}
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
