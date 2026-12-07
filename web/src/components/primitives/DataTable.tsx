import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { registerEscapeHandler } from "../../lib/escape-stack";
import { Select, type SelectOption } from "./Select";

export interface ColumnDef<T> {
  key: string;
  header: string;
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  csvValue?: (row: T) => string;
  align?: "left" | "right";
  hideable?: boolean;
  defaultHidden?: boolean;
  nowrap?: boolean;
  className?: string;
}

export interface FilterDef<T> {
  key: string;
  label: string;
  options: SelectOption[];
  match: (row: T, value: string) => boolean;
}

interface DataTableProps<T> {
  rows: T[];
  rowKey: (row: T) => string;
  columns: ColumnDef<T>[];
  filters?: FilterDef<T>[];
  searchPlaceholder?: string;
  searchText?: (row: T) => string;
  onRowClick?: (row: T) => void;
  onPreview?: (row: T) => void;
  previewLabel?: (row: T) => string;
  activeRowKey?: string | null;
  storageKey?: string;
  exportName?: string;
  extraExports?: Array<{ label: string; href: string }>;
  emptyTitle?: string;
  emptyText?: string;
  toolbarExtra?: React.ReactNode;
  displayExtra?: React.ReactNode;
  fillViewport?: boolean;
  externalFilters?: Record<string, string>;
  onFilterValuesChange?: (values: Record<string, string>) => void;
}

export function DataTable<T>({
  rows,
  rowKey,
  columns,
  filters = [],
  searchPlaceholder = "Search…",
  searchText,
  onRowClick,
  onPreview,
  previewLabel,
  activeRowKey,
  storageKey,
  exportName,
  extraExports,
  emptyTitle = "No records found",
  emptyText = "Adjust your search or filters, or create a new record.",
  toolbarExtra,
  displayExtra,
  fillViewport = true,
  externalFilters,
  onFilterValuesChange,
}: DataTableProps<T>) {
  const [query, setQuery] = useState("");
  const [internalFilterValues, setInternalFilterValues] = useState<Record<string, string>>({});
  const filterValues = externalFilters ?? internalFilterValues;
  const setFilterValues = (
    updater: Record<string, string> | ((prev: Record<string, string>) => Record<string, string>),
  ) => {
    const next = typeof updater === "function" ? updater(filterValues) : updater;
    if (!externalFilters) setInternalFilterValues(next);
    onFilterValuesChange?.(next);
  };
  const frameRef = useRef<HTMLDivElement>(null);
  const [frameHeight, setFrameHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    if (!fillViewport) {
      setFrameHeight(null);
      return;
    }
    const measure = () => {
      const el = frameRef.current;
      if (!el) return;
      if (el.closest("[role='dialog']")) {
        setFrameHeight(null);
        return;
      }
      const rect = el.getBoundingClientRect();
      const bottomPad = 24;
      const avail = Math.floor(window.innerHeight - rect.top - bottomPad);
      setFrameHeight(Math.max(280, avail));
    };
    measure();
    window.addEventListener("resize", measure);
    const ro = new ResizeObserver(measure);
    if (frameRef.current?.parentElement) {
      ro.observe(frameRef.current.parentElement);
    }
    return () => {
      window.removeEventListener("resize", measure);
      ro.disconnect();
    };
  }, [fillViewport]);
  const [sortKey, setSortKey] = useState<string>("");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [hiddenCols, setHiddenCols] = useState<Set<string>>(() => {
    const defaults = new Set(columns.filter((c) => c.defaultHidden).map((c) => c.key));
    if (!storageKey) return defaults;
    try {
      const saved = localStorage.getItem(`pa.table.cols.${storageKey}`);
      return saved ? new Set(JSON.parse(saved) as string[]) : defaults;
    } catch {
      return defaults;
    }
  });
  const [compact, setCompact] = useState(() => {
    if (!storageKey) return false;
    return localStorage.getItem(`pa.table.compact.${storageKey}`) === "1";
  });
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(0);
  const [displayMenuOpen, setDisplayMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const displayMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  type TableSavedView = {
    id: string;
    name: string;
    query: string;
    filterValues: Record<string, string>;
    sortKey: string;
    sortDir: "asc" | "desc";
    compact: boolean;
  };
  const [savedViews, setSavedViews] = useState<TableSavedView[]>(() => {
    if (!storageKey) return [];
    try {
      const raw = localStorage.getItem(`pa.table.views.${storageKey}`);
      return raw ? (JSON.parse(raw) as TableSavedView[]) : [];
    } catch {
      return [];
    }
  });
  const [viewsMenuOpen, setViewsMenuOpen] = useState(false);
  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  const [saveViewName, setSaveViewName] = useState("");
  const viewsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!viewsMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (viewsMenuRef.current && !viewsMenuRef.current.contains(e.target as Node)) {
        setViewsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    const unsub = registerEscapeHandler(() => setViewsMenuOpen(false));
    return () => {
      unsub();
      document.removeEventListener("mousedown", onDown);
    };
  }, [viewsMenuOpen]);

  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(`pa.table.views.${storageKey}`, JSON.stringify(savedViews));
    } catch {
      /* ignore */
    }
  }, [savedViews, storageKey]);

  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(`pa.table.cols.${storageKey}`, JSON.stringify(Array.from(hiddenCols)));
    } catch {
      /* ignore */
    }
  }, [hiddenCols, storageKey]);

  useEffect(() => {
    if (!storageKey) return;
    try {
      localStorage.setItem(`pa.table.compact.${storageKey}`, compact ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, [compact, storageKey]);

  useEffect(() => {
    if (!displayMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (displayMenuRef.current && !displayMenuRef.current.contains(e.target as Node)) {
        setDisplayMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    const unsub = registerEscapeHandler(() => setDisplayMenuOpen(false));
    return () => {
      unsub();
      document.removeEventListener("mousedown", onDown);
    };
  }, [displayMenuOpen]);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    const unsub = registerEscapeHandler(() => setExportMenuOpen(false));
    return () => {
      unsub();
      document.removeEventListener("mousedown", onDown);
    };
  }, [exportMenuOpen]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (q && searchText && !searchText(r).toLowerCase().includes(q)) return false;
      for (const f of filters) {
        const val = filterValues[f.key];
        if (val && !f.match(r, val)) return false;
      }
      return true;
    });
  }, [rows, query, searchText, filters, filterValues]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const col = columns.find((c) => c.key === sortKey);
    if (!col || !col.sortValue) return filtered;
    const copy = [...filtered];
    copy.sort((a, b) => {
      const av = col.sortValue!(a);
      const bv = col.sortValue!(b);
      const cmp =
        typeof av === "number" && typeof bv === "number"
          ? av - bv
          : String(av).localeCompare(String(bv), undefined, { numeric: true });
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [filtered, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const visibleRows = sorted.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const visibleColumns = columns.filter((c) => !hiddenCols.has(c.key));
  const showPagination = sorted.length > 25;

  const toggleSort = (key: string) => {
    if (sortKey !== key) {
      setSortKey(key);
      setSortDir("asc");
    } else if (sortDir === "asc") {
      setSortDir("desc");
    } else {
      setSortKey("");
      setSortDir("asc");
    }
  };

  const downloadCsv = () => {
    const hdr = visibleColumns.map((c) => `"${c.header.replace(/"/g, '""')}"`).join(",");
    const body = sorted.map((r) =>
      visibleColumns
        .map((c) => {
          const val = c.csvValue ? c.csvValue(r) : c.sortValue ? String(c.sortValue(r)) : "";
          return `"${val.replace(/"/g, '""')}"`;
        })
        .join(","),
    );
    const blob = new Blob([[hdr, ...body].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${exportName || "export"}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const hasFilters = query.trim().length > 0 || Object.values(filterValues).some(Boolean);
  const activeSavedView = activeViewId
    ? savedViews.find((sv) => sv.id === activeViewId) || null
    : null;

  const applySavedView = (sv: TableSavedView) => {
    setQuery(sv.query);
    setFilterValues(sv.filterValues);
    setSortKey(sv.sortKey);
    setSortDir(sv.sortDir);
    setCompact(sv.compact);
    setActiveViewId(sv.id);
    setPage(0);
    setViewsMenuOpen(false);
  };

  const resetAllFilters = () => {
    setQuery("");
    setFilterValues({});
    setSortKey("");
    setSortDir("asc");
    setActiveViewId(null);
    setPage(0);
  };

  return (
    <div className="space-y-2.5">
      {/* Toolbar: Search -> Saved Views -> Filters -> Right controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {searchText && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8c92a0]" />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveViewId(null);
                  setPage(0);
                }}
                placeholder={searchPlaceholder}
                className="h-8 w-56 max-w-full rounded-lg border border-[#d6dae2] bg-white pr-3 pl-8 text-[12.5px] text-[#1f2128] placeholder:text-[#8c92a0] hover:border-[#bcc2cf] focus:border-[#0b5cff] focus:outline-none"
              />
            </div>
          )}

          {storageKey && (
            <div ref={viewsMenuRef} className="relative">
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={viewsMenuOpen}
                onClick={() => setViewsMenuOpen((v) => !v)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  activeSavedView
                    ? "border-[#b9d0ff] bg-[#eef4ff] text-[#0b5cff] hover:bg-[#e2ecff]"
                    : "border-[#d6dae2] bg-white text-[#353a46] hover:border-[#bcc2cf] hover:bg-[#fafbfc]"
                }`}
              >
                <Bookmark className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span className="max-w-[140px] truncate">
                  {activeSavedView ? activeSavedView.name : "Saved views"}
                </span>
                {!activeSavedView && savedViews.length > 0 && (
                  <span className="num text-[11px] text-[#6e7380]">{savedViews.length}</span>
                )}
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
              </button>

              {viewsMenuOpen && (
                <div
                  role="menu"
                  className="absolute top-full left-0 z-30 mt-1.5 w-64 rounded-xl border border-[#e3e5e9] bg-white p-1.5 shadow-[0_0_0_1px_rgb(31_33_40/0.04),0_12px_28px_-8px_rgb(31_33_40/0.16)]"
                >
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6e7380]">
                    Views
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      resetAllFilters();
                      setViewsMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer ${
                      !activeSavedView && !hasFilters
                        ? "bg-[#eef4ff] font-medium text-[#0b5cff]"
                        : "text-[#1f2128] hover:bg-[#f4f5f7]"
                    }`}
                  >
                    <span>Default view</span>
                    {!activeSavedView && !hasFilters && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>

                  {savedViews.length > 0 && (
                    <div className="mt-1 space-y-0.5 max-h-48 overflow-y-auto">
                      {savedViews.map((sv) => {
                        const isSel = activeViewId === sv.id;
                        return (
                          <div
                            key={sv.id}
                            className={`group flex items-center gap-1 rounded-lg px-2 py-1 text-[12.5px] ${
                              isSel
                                ? "bg-[#eef4ff] font-medium text-[#0b5cff]"
                                : "text-[#1f2128] hover:bg-[#f4f5f7]"
                            }`}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => applySavedView(sv)}
                              className="flex min-w-0 flex-1 items-center justify-between gap-2 py-0.5 text-left cursor-pointer"
                            >
                              <span className="truncate">{sv.name}</span>
                              {isSel && <Check className="h-3.5 w-3.5 shrink-0" />}
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete view ${sv.name}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSavedViews((prev) => prev.filter((x) => x.id !== sv.id));
                                if (activeViewId === sv.id) setActiveViewId(null);
                              }}
                              className="rounded p-1 text-[#8c92a0] opacity-0 transition group-hover:opacity-100 hover:bg-white hover:text-[#d33b39] cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="my-1.5 border-t border-[#ebedf0]" />
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = saveViewName.trim();
                      if (!trimmed) return;
                      const newView: TableSavedView = {
                        id: `sv-${Date.now()}`,
                        name: trimmed,
                        query,
                        filterValues,
                        sortKey,
                        sortDir,
                        compact,
                      };
                      setSavedViews((prev) => [...prev, newView]);
                      setActiveViewId(newView.id);
                      setSaveViewName("");
                      setViewsMenuOpen(false);
                    }}
                    className="flex items-center gap-1.5 px-1 pt-0.5"
                  >
                    <input
                      value={saveViewName}
                      onChange={(e) => setSaveViewName(e.target.value)}
                      placeholder="Save current view as…"
                      className="h-7 min-w-0 flex-1 rounded-md border border-[#d6dae2] bg-white px-2 text-[12px] text-[#1f2128] placeholder:text-[#8c92a0] focus:border-[#0b5cff] focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!saveViewName.trim()}
                      className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-[#0b5cff] px-2 text-[11.5px] font-medium text-white hover:bg-[#0a4fdb] disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      Save
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {filters.map((f) => (
            <Select
              key={f.key}
              variant="filter"
              label={f.label}
              value={filterValues[f.key] || ""}
              options={f.options}
              onChange={(val) => {
                setFilterValues((prev) => ({ ...prev, [f.key]: val }));
                setActiveViewId(null);
                setPage(0);
              }}
            />
          ))}
          {hasFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="h-8 rounded-lg px-2.5 text-[12px] font-medium text-[#5e6370] hover:bg-[#e9ebee] hover:text-[#1f2128] cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        <div className="relative flex items-center gap-1.5">
          {toolbarExtra}
          {exportName &&
            (extraExports && extraExports.length > 0 ? (
              <div ref={exportMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setExportMenuOpen((v) => !v)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d6dae2] bg-white px-2.5 text-[12px] font-medium text-[#353a46] hover:border-[#bcc2cf] hover:bg-[#fafbfc] cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-[#6e7380]" />
                  Export
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </button>
                {exportMenuOpen && (
                  <div className="absolute top-full right-0 z-30 mt-1.5 w-48 rounded-xl border border-[#e3e5e9] bg-white p-1.5 shadow-[0_0_0_1px_rgb(31_33_40/0.04),0_10px_28px_-8px_rgb(31_33_40/0.16)]">
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        downloadCsv();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium text-[#1f2128] hover:bg-[#f4f5f7] cursor-pointer"
                    >
                      Visible rows (CSV)
                    </button>
                    {extraExports.map((ex) => (
                      <a
                        key={ex.href}
                        href={ex.href}
                        onClick={() => setExportMenuOpen(false)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium text-[#1f2128] hover:bg-[#f4f5f7]"
                      >
                        {ex.label}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={downloadCsv}
                title="Export visible rows to CSV"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d6dae2] bg-white px-2.5 text-[12px] font-medium text-[#353a46] hover:border-[#bcc2cf] hover:bg-[#fafbfc] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-[#6e7380]" />
                Export
              </button>
            ))}

          <div ref={displayMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setDisplayMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={displayMenuOpen}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
                displayMenuOpen || compact
                  ? "border-[#b9d0ff] bg-[#eef4ff] text-[#0b5cff]"
                  : "border-[#d6dae2] bg-white text-[#353a46] hover:border-[#bcc2cf] hover:bg-[#fafbfc]"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 opacity-80" />
              Display
            </button>
            {displayMenuOpen && (
              <div className="absolute top-full right-0 z-30 mt-1.5 w-60 rounded-xl border border-[#e3e5e9] bg-white p-2.5 shadow-[0_0_0_1px_rgb(31_33_40/0.04),0_12px_28px_-8px_rgb(31_33_40/0.16)] space-y-2.5">
                {displayExtra && (
                  <div className="space-y-2 border-b border-[#ebedf0] pb-2.5">{displayExtra}</div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#4a4f5c]">Density</span>
                  <div className="inline-flex rounded-md border border-[#e3e5e9] bg-[#f8f9fb] p-0.5 text-[11.5px]">
                    <button
                      type="button"
                      onClick={() => setCompact(false)}
                      className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                        !compact ? "bg-white text-[#1f2128] shadow-xs" : "text-[#6e7380]"
                      }`}
                    >
                      Default
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompact(true)}
                      className={`rounded px-2 py-0.5 font-medium cursor-pointer ${
                        compact ? "bg-white text-[#1f2128] shadow-xs" : "text-[#6e7380]"
                      }`}
                    >
                      Compact
                    </button>
                  </div>
                </div>

                <div className="border-t border-[#ebedf0] pt-2">
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6e7380]">
                    Columns
                  </div>
                  <div className="space-y-0.5 max-h-52 overflow-y-auto">
                    {columns.map((c, idx) =>
                      c.header ? (
                        <label
                          key={c.key}
                          className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-[12.5px] text-[#1f2128] hover:bg-[#f4f5f7]"
                        >
                          <input
                            type="checkbox"
                            disabled={idx === 0 || c.hideable === false}
                            checked={!hiddenCols.has(c.key)}
                            onChange={(e) => {
                              const next = new Set(hiddenCols);
                              if (e.target.checked) next.delete(c.key);
                              else next.add(c.key);
                              setHiddenCols(next);
                            }}
                            className="accent-[#0b5cff]"
                          />
                          {c.header}
                        </label>
                      ) : null,
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bordered Viewport-Filling Table with Sticky Header */}
      <div
        ref={frameRef}
        style={frameHeight !== null ? { height: frameHeight } : undefined}
        className="flex flex-col overflow-hidden rounded-xl border border-[#d5d9e2] bg-white"
      >
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-[#f7f8fa] shadow-[inset_0_-1px_0_#d5d9e2]">
              <tr>
                {visibleColumns.map((c) => {
                  const ariaSort =
                    sortKey === c.key ? (sortDir === "asc" ? "ascending" : "descending") : "none";
                  return (
                    <th
                      key={c.key}
                      aria-sort={c.sortValue ? ariaSort : undefined}
                      className={`h-9.5 px-3 first:pl-4 last:pr-4 text-[12px] font-semibold text-[#555b69] whitespace-nowrap ${
                        c.align === "right" ? "text-right" : ""
                      }`}
                    >
                      {c.sortValue ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(c.key)}
                          className="inline-flex items-center gap-1 hover:text-[#1f2128] cursor-pointer"
                        >
                          {c.header}
                          {sortKey === c.key &&
                            (sortDir === "asc" ? (
                              <ArrowUp className="h-3 w-3 text-[#0b5cff]" />
                            ) : (
                              <ArrowDown className="h-3 w-3 text-[#0b5cff]" />
                            ))}
                        </button>
                      ) : (
                        c.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e8ebf0]">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={visibleColumns.length} className="px-6 py-10 text-center">
                    <div className="text-sm font-medium text-[#1f2128]">{emptyTitle}</div>
                    <p className="mt-1 text-xs text-[#6e7380]">{emptyText}</p>
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => {
                  const key = rowKey(row);
                  const isActive = activeRowKey === key;
                  const interactive = Boolean(onRowClick || onPreview);
                  return (
                    <tr
                      key={key}
                      tabIndex={interactive ? 0 : undefined}
                      onClick={(e) => {
                        if (!onRowClick) return;
                        const target = e.target as HTMLElement | null;
                        if (
                          target?.closest(
                            "button, a, input, select, textarea, [data-no-row-click]",
                          )
                        ) {
                          return;
                        }
                        onRowClick(row);
                      }}
                      onKeyDown={(e) => {
                        if (!interactive) return;
                        const target = e.target as HTMLElement | null;
                        if (target !== e.currentTarget) return;
                        if (e.key === "Enter" && onRowClick) {
                          e.preventDefault();
                          onRowClick(row);
                        } else if (e.key === " " && onPreview) {
                          e.preventDefault();
                          onPreview(row);
                        }
                      }}
                      className={`group/row transition-colors focus:outline-none focus-visible:bg-[#e8efff]/60 ${
                        compact ? "h-[36px]" : "h-[44px]"
                      } ${isActive ? "bg-[#e8efff]/75" : ""} ${
                        onRowClick ? "cursor-pointer hover:bg-[#f6f7f8]" : "hover:bg-[#f6f7f8]"
                      }`}
                    >
                      {visibleColumns.map((c, idx) => {
                        const rawTitle = c.csvValue
                          ? c.csvValue(row)
                          : c.sortValue
                            ? String(c.sortValue(row))
                            : undefined;
                        return (
                          <td
                            key={c.key}
                            title={rawTitle}
                            className={`px-3 first:pl-4 last:pr-4 py-0 align-middle text-[13px] text-[#1f2128] whitespace-nowrap ${
                              idx === 0 ? "max-w-[400px] font-medium" : "max-w-[210px]"
                            } truncate ${
                              compact ? "h-[36px]" : "h-[43px]"
                            } ${
                              c.align === "right" ? "text-right" : ""
                            } ${c.className || ""}`}
                          >
                            {idx === 0 && onPreview ? (
                              <div className="flex min-w-0 items-center justify-between gap-2">
                                <div className="min-w-0 flex-1 truncate">{c.render(row)}</div>
                                <button
                                  type="button"
                                  data-preview-btn="true"
                                  aria-label={previewLabel ? previewLabel(row) : "Preview record"}
                                  title="Preview record"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onPreview(row);
                                  }}
                                  className={`inline-grid h-7 w-7 shrink-0 place-items-center rounded-md text-[#6e7380] transition hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer ${
                                    isActive
                                      ? "opacity-100 bg-[#e8efff] text-[#0b5cff]"
                                      : "opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
                                  }`}
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              c.render(row)
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer / Pagination (pinned at bottom of bordered table frame) */}
        {showPagination && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#d5d9e2] bg-[#fafbfc] px-4 py-2 text-[12.5px] text-[#5e6370]">
            <span className="num">
              {`${safePage * pageSize + 1}–${Math.min(
                (safePage + 1) * pageSize,
                sorted.length,
              )} of ${sorted.length}`}
            </span>
            <div className="flex items-center gap-2">
              <span>Rows</span>
              <Select
                variant="compact"
                ariaLabel="Rows per page"
                value={String(pageSize)}
                options={[
                  { value: "25", label: "25" },
                  { value: "50", label: "50" },
                  { value: "100", label: "100" },
                ]}
                onChange={(v) => {
                  setPageSize(Number(v));
                  setPage(0);
                }}
              />
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                aria-label="Previous page"
                className="inline-grid h-8 w-8 place-items-center rounded-lg border border-[#d6dae2] bg-white text-[#4a4f5c] hover:bg-[#f2f3f5] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                aria-label="Next page"
                className="inline-grid h-8 w-8 place-items-center rounded-lg border border-[#d6dae2] bg-white text-[#4a4f5c] hover:bg-[#f2f3f5] disabled:opacity-40 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
