import { useEffect, useRef, useState } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { registerEscapeHandler } from "../../lib/escape-stack";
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
    const unsub = registerEscapeHandler(() => setSearchOpen(false));
    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, [searchOpen, setSearchOpen]);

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

  if (!searchOpen) return null;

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
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#1f2128]/35 px-4 pt-20 backdrop-blur-[1.5px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setSearchOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search workspace"
        style={{ boxShadow: "var(--sh-pop)" }}
        className="w-full max-w-2xl overflow-hidden rounded-[16px] border border-[#e3e5e9] bg-white"
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-[#ebedf0] px-4 py-3">
          <Search className="h-4 w-4 text-[#8c92a0]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search programs, controls (e.g. SI-2), requirements, evidence, findings, POA&M…"
            className="w-full text-[13.5px] text-[#1f2128] placeholder:text-[#8c92a0] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setSearchOpen(false)}
            aria-label="Close search"
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#8c92a0] hover:bg-[#f2f3f5] hover:text-[#1f2128] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2.5">
          {isEmptyQuery ? (
            <div className="p-1.5">
              <div className="mb-2 px-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6e7380]">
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
                    className={`flex items-center justify-between rounded-[10px] px-3 py-2 text-left text-[13px] font-medium cursor-pointer ${
                      idx === activeIdx
                        ? "bg-[#e8efff] text-[#0b5cff]"
                        : "text-[#373b47] hover:bg-[#e8efff] hover:text-[#0b5cff]"
                    }`}
                  >
                    <span>{item.label}</span>
                    <ArrowRight className="h-3.5 w-3.5 opacity-60" />
                  </button>
                ))}
              </div>
            </div>
          ) : loading ? (
            <div className="px-4 py-8 text-center text-[13px] text-[#6e7380]">Searching records…</div>
          ) : results.length === 0 ? (
            <div className="px-4 py-8 text-center text-[13px] text-[#6e7380]">
              No records match “{query}”.
            </div>
          ) : (
            <div className="divide-y divide-[#ebedf0]">
              {results.map((r, idx) => (
                <button
                  key={`${r.kind}-${r.id}-${r.program_code || idx}`}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    navigate(r.route, r.program_code ? { programCode: r.program_code } : undefined);
                    setSearchOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-[10px] px-3 py-2.5 text-left cursor-pointer ${
                    idx === activeIdx ? "bg-[#e8efff]/80" : "hover:bg-[#e8efff]/60"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-[#4a4f5c]">
                        {r.kind}
                      </span>
                      <span className="truncate text-[13px] font-semibold text-[#1f2128]">{r.title}</span>
                    </div>
                    <div className="mt-0.5 truncate text-[12px] text-[#6e7380]">{r.subtitle}</div>
                  </div>
                  {r.status && <StatusBadge label={r.status} />}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
