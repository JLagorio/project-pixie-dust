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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "cn";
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

export interface GroupByOption<T> {
  value: string;
  label: string;
  groupKey: (row: T) => string;
  groupLabel?: (key: string) => React.ReactNode;
  groupMeta?: (key: string, groupRows: T[]) => React.ReactNode;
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
  groupByOptions?: GroupByOption<T>[];
  defaultGroupBy?: string;
  fillViewport?: boolean;
  loading?: boolean;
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
  groupByOptions,
  defaultGroupBy = "none",
  fillViewport = true,
  loading = false,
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
  const showPaginationRef = useRef(false);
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
      const bottomPad = showPaginationRef.current ? 64 : 24;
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
  const [groupMenuOpen, setGroupMenuOpen] = useState(false);
  const [groupBy, setGroupBy] = useState<string>(() => {
    if (!storageKey || !groupByOptions?.length) return defaultGroupBy;
    try {
      return localStorage.getItem(`pa.table.groupby.${storageKey}`) || defaultGroupBy;
    } catch {
      return defaultGroupBy;
    }
  });
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const displayMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const groupMenuRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (!groupMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (groupMenuRef.current && !groupMenuRef.current.contains(e.target as Node)) {
        setGroupMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    const unsub = registerEscapeHandler(() => setGroupMenuOpen(false));
    return () => {
      unsub();
      document.removeEventListener("mousedown", onDown);
    };
  }, [groupMenuOpen]);

  useEffect(() => {
    if (!storageKey || !groupByOptions?.length) return;
    try {
      localStorage.setItem(`pa.table.groupby.${storageKey}`, groupBy);
    } catch {
      /* ignore */
    }
  }, [groupBy, storageKey, groupByOptions]);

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

  const activeGroupDef = useMemo(
    () =>
      groupBy !== "none" && groupByOptions
        ? groupByOptions.find((g) => g.value === groupBy) || null
        : null,
    [groupBy, groupByOptions],
  );

  const groupedSections = useMemo(() => {
    if (!activeGroupDef) return null;
    const map = new Map<string, T[]>();
    for (const row of sorted) {
      const k = activeGroupDef.groupKey(row) || "Other";
      const list = map.get(k) || [];
      list.push(row);
      map.set(k, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) =>
      a.localeCompare(b, undefined, { numeric: true }),
    );
  }, [activeGroupDef, sorted]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const visibleRows = activeGroupDef
    ? sorted
    : sorted.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const visibleColumns = columns.filter((c) => !hiddenCols.has(c.key));
  const showPagination = !activeGroupDef && sorted.length > 25;
  showPaginationRef.current = showPagination;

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

  const renderDataRow = (row: T) => {
    const key = rowKey(row);
    const isActive = activeRowKey === key;
    const interactive = Boolean(onRowClick || onPreview);
    return (
      <TableRow
        key={key}
        tabIndex={interactive ? 0 : undefined}
        data-state={isActive ? "selected" : undefined}
        onClick={(e) => {
          if (!onRowClick) return;
          const target = e.target as HTMLElement | null;
          if (target?.closest("button, a, input, select, textarea, [data-no-row-click]")) {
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
        className={cn(
          "group/row border-border bg-card transition-colors focus:outline-none focus-visible:bg-primary-soft/40",
          compact ? "h-[38px]" : "h-[48px]",
          isActive ? "bg-[#ebebee] hover:bg-[#ebebee]" : "hover:bg-[#f7f7f9]",
          onRowClick && "cursor-pointer",
        )}
      >
        {visibleColumns.map((c, idx) => {
          const rawTitle = c.csvValue
            ? c.csvValue(row)
            : c.sortValue
              ? String(c.sortValue(row))
              : undefined;
          return (
            <TableCell
              key={c.key}
              title={rawTitle}
              className={cn(
                "px-3 first:pl-4 last:pr-4 py-0 align-middle text-[13.5px] text-foreground whitespace-nowrap truncate",
                idx === 0 ? "max-w-[400px] font-medium" : "max-w-[210px] font-normal",
                compact ? "h-[38px]" : "h-[48px]",
                c.align === "right" && "text-right",
                c.className,
              )}
            >
              {idx === 0 && onPreview ? (
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 truncate">{c.render(row)}</div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    data-preview-btn="true"
                    aria-label={previewLabel ? previewLabel(row) : "Preview record"}
                    title="Preview record"
                    onClick={(e) => {
                      e.stopPropagation();
                      onPreview(row);
                    }}
                    className={cn(
                      "h-7 w-7 shrink-0 rounded-full text-muted-foreground hover:bg-primary-soft hover:text-primary",
                      isActive
                        ? "opacity-100 bg-primary-soft text-primary"
                        : "opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100",
                    )}
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : (
                c.render(row)
              )}
            </TableCell>
          );
        })}
      </TableRow>
    );
  };

  return (
    <div className="space-y-3">
      {/* Toolbar: Search -> Saved Views -> Filters -> Right controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {searchText && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveViewId(null);
                  setPage(0);
                }}
                placeholder={searchPlaceholder}
                className="h-8 w-56 max-w-full rounded-full border-input bg-background pr-3 pl-8 text-[13px] focus-visible:border-primary sm:w-64 md:text-[13px]"
              />
            </div>
          )}

          {storageKey && (
            <div ref={viewsMenuRef} className="relative">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-haspopup="menu"
                aria-expanded={viewsMenuOpen}
                onClick={() => setViewsMenuOpen((v) => !v)}
                className={cn(
                  "h-8 px-3 text-[13px] font-medium whitespace-nowrap",
                  activeSavedView
                    ? "border-info-border bg-primary-soft text-primary hover:bg-primary-soft/80 hover:text-primary"
                    : "border-border bg-background text-foreground hover:border-info-border/80 hover:bg-primary-soft/35 hover:text-primary",
                )}
              >
                <Bookmark className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span className="max-w-[160px] truncate">
                  {activeSavedView ? (
                    <>
                      <span className="font-normal opacity-75">View: </span>
                      {activeSavedView.name}
                    </>
                  ) : (
                    <>
                      <span className="font-normal text-muted-foreground">View: </span>
                      All
                    </>
                  )}
                </span>
                {!activeSavedView && savedViews.length > 0 && (
                  <span className="num text-[11px] text-muted-foreground">{savedViews.length}</span>
                )}
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
              </Button>

              {viewsMenuOpen && (
                <div
                  role="menu"
                  className="absolute top-full left-0 z-30 mt-1.5 w-64 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-md"
                >
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                    Views
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      resetAllFilters();
                      setViewsMenuOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer",
                      !activeSavedView && !hasFilters
                        ? "bg-primary-soft font-medium text-primary"
                        : "text-popover-foreground hover:bg-accent",
                    )}
                  >
                    <span>Default view</span>
                    {!activeSavedView && !hasFilters && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>

                  {savedViews.length > 0 && (
                    <div className="mt-1 max-h-48 space-y-0.5 overflow-y-auto">
                      {savedViews.map((sv) => {
                        const isSel = activeViewId === sv.id;
                        return (
                          <div
                            key={sv.id}
                            className={cn(
                              "group flex items-center gap-1 rounded-lg px-2 py-1 text-[12.5px]",
                              isSel
                                ? "bg-primary-soft font-medium text-primary"
                                : "text-popover-foreground hover:bg-accent",
                            )}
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
                              className="rounded p-1 text-muted-foreground opacity-0 transition group-hover:opacity-100 hover:bg-background hover:text-danger cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="my-1.5 border-t border-border" />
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
                    <Input
                      value={saveViewName}
                      onChange={(e) => setSaveViewName(e.target.value)}
                      placeholder="Save current view as…"
                      className="h-7 min-w-0 flex-1 rounded-md px-2 text-xs md:text-xs"
                    />
                    <Button
                      type="submit"
                      size="xs"
                      disabled={!saveViewName.trim()}
                      className="h-7 shrink-0 rounded-md px-2 text-[11.5px]"
                    >
                      <Plus className="h-3 w-3" />
                      Save
                    </Button>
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
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetAllFilters}
              className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground"
            >
              Reset
            </Button>
          )}
        </div>

        <div className="relative flex flex-wrap items-center gap-1.5">
          {toolbarExtra}
          {groupByOptions && groupByOptions.length > 0 && (
            <div ref={groupMenuRef} className="relative">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-haspopup="dialog"
                aria-expanded={groupMenuOpen}
                onClick={() => setGroupMenuOpen((v) => !v)}
                className={cn(
                  "h-8 px-3 text-[13px] font-medium whitespace-nowrap",
                  activeGroupDef
                    ? "border-info-border bg-primary-soft text-primary hover:bg-primary-soft/80 hover:text-primary"
                    : "border-border bg-background text-foreground",
                )}
              >
                <span
                  className={
                    activeGroupDef ? "font-normal opacity-80" : "font-normal text-muted-foreground"
                  }
                >
                  Group by:
                </span>
                <span className="font-semibold">
                  {activeGroupDef ? activeGroupDef.label : "None"}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
              </Button>
              {groupMenuOpen && (
                <div className="absolute top-full right-0 z-30 mt-1.5 w-56 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-md">
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                    Group rows by
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setGroupBy("none");
                      setCollapsedGroups(new Set());
                      setGroupMenuOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] cursor-pointer",
                      groupBy === "none"
                        ? "bg-primary-soft font-medium text-primary"
                        : "text-popover-foreground hover:bg-accent",
                    )}
                  >
                    <span>No grouping</span>
                    {groupBy === "none" && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                  {groupByOptions.map((opt) => {
                    const isSel = groupBy === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          setGroupBy(opt.value);
                          setCollapsedGroups(new Set());
                          setGroupMenuOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] cursor-pointer",
                          isSel
                            ? "bg-primary-soft font-medium text-primary"
                            : "text-popover-foreground hover:bg-accent",
                        )}
                      >
                        <span>{opt.label}</span>
                        {isSel && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                  {groupedSections && groupedSections.length > 0 && (
                    <div className="mt-1.5 flex items-center gap-1 border-t border-border pt-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setCollapsedGroups(new Set());
                          setGroupMenuOpen(false);
                        }}
                        className="flex-1 rounded-md px-2 py-1 text-center text-[12px] font-medium text-primary hover:bg-primary-soft cursor-pointer"
                      >
                        Expand all
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCollapsedGroups(new Set(groupedSections.map(([k]) => k)));
                          setGroupMenuOpen(false);
                        }}
                        className="flex-1 rounded-md px-2 py-1 text-center text-[12px] font-medium text-primary hover:bg-primary-soft cursor-pointer"
                      >
                        Collapse all
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {exportName &&
            (extraExports && extraExports.length > 0 ? (
              <div ref={exportMenuRef} className="relative">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setExportMenuOpen((v) => !v)}
                  className="h-8 border-border px-3 text-[13px]"
                >
                  <Download className="h-3.5 w-3.5 text-muted-foreground" />
                  Export
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </Button>
                {exportMenuOpen && (
                  <div className="absolute top-full right-0 z-30 mt-1.5 w-48 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-md">
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        downloadCsv();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium text-popover-foreground hover:bg-accent cursor-pointer"
                    >
                      Visible rows (CSV)
                    </button>
                    {extraExports.map((ex) => (
                      <a
                        key={ex.href}
                        href={ex.href}
                        onClick={() => setExportMenuOpen(false)}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium text-popover-foreground hover:bg-accent"
                      >
                        {ex.label}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={downloadCsv}
                title="Export visible rows to CSV"
                className="h-8 border-border px-3 text-[13px]"
              >
                <Download className="h-3.5 w-3.5 text-muted-foreground" />
                Export
              </Button>
            ))}

          <div ref={displayMenuRef} className="relative">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Display settings"
              title="Display settings"
              onClick={() => setDisplayMenuOpen((v) => !v)}
              aria-haspopup="menu"
              aria-expanded={displayMenuOpen}
              className={cn(
                "h-8 w-8",
                displayMenuOpen || compact
                  ? "border-info-border bg-primary-soft text-primary hover:bg-primary-soft/80 hover:text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-primary",
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </Button>
            {displayMenuOpen && (
              <div className="absolute top-full right-0 z-30 mt-1.5 w-60 space-y-2.5 rounded-xl border border-border bg-popover p-2.5 text-popover-foreground shadow-md">
                {displayExtra && (
                  <div className="space-y-2 border-b border-border pb-2.5">{displayExtra}</div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-muted-foreground">Density</span>
                  <div className="inline-flex rounded-md border border-border bg-muted p-0.5 text-[11.5px]">
                    <button
                      type="button"
                      onClick={() => setCompact(false)}
                      className={cn(
                        "rounded px-2 py-0.5 font-medium cursor-pointer",
                        !compact
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      Default
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompact(true)}
                      className={cn(
                        "rounded px-2 py-0.5 font-medium cursor-pointer",
                        compact
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      Compact
                    </button>
                  </div>
                </div>

                <div className="border-t border-border pt-2">
                  <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                    Columns
                  </div>
                  <div className="max-h-52 space-y-0.5 overflow-y-auto">
                    {columns.map((c, idx) =>
                      c.header ? (
                        <label
                          key={c.key}
                          className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-[12.5px] text-popover-foreground hover:bg-accent"
                        >
                          <Checkbox
                            disabled={idx === 0 || c.hideable === false}
                            checked={!hiddenCols.has(c.key)}
                            onCheckedChange={(checked) => {
                              const next = new Set(hiddenCols);
                              if (checked === true) next.delete(c.key);
                              else next.add(c.key);
                              setHiddenCols(next);
                            }}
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

      {/* Bordered White Table Frame with Sticky Header */}
      <div
        ref={frameRef}
        style={frameHeight !== null ? { maxHeight: frameHeight } : undefined}
        className="flex flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground"
      >
        <div className="min-h-0 flex-1 overflow-auto [&>[data-slot=table-container]]:overflow-visible">
          <Table className="border-collapse text-left">
            <TableHeader className="sticky top-0 z-10 bg-[#fafafb] shadow-[inset_0_-1px_0_var(--border)]">
              <TableRow className="border-b-0 hover:bg-transparent">
                {visibleColumns.map((c) => {
                  const ariaSort =
                    sortKey === c.key ? (sortDir === "asc" ? "ascending" : "descending") : "none";
                  return (
                    <TableHead
                      key={c.key}
                      aria-sort={c.sortValue ? ariaSort : undefined}
                      className={cn(
                        "h-10 px-3 first:pl-4 last:pr-4 text-[12.5px] font-medium text-[#696972] whitespace-nowrap",
                        c.align === "right" && "text-right",
                      )}
                    >
                      {c.sortValue ? (
                        <button
                          type="button"
                          onClick={() => toggleSort(c.key)}
                          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                        >
                          {c.header}
                          {sortKey === c.key &&
                            (sortDir === "asc" ? (
                              <ArrowUp className="h-3 w-3 text-primary" />
                            ) : (
                              <ArrowDown className="h-3 w-3 text-primary" />
                            ))}
                        </button>
                      ) : (
                        c.header
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            </TableHeader>
            <TableBody className="divide-y divide-border">
              {loading && visibleRows.length === 0 ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <TableRow key={`sk-${idx}`} className={compact ? "h-[36px]" : "h-[44px]"}>
                    {visibleColumns.map((c) => (
                      <TableCell key={c.key} className="px-3 first:pl-4 last:pr-4 py-2">
                        <Skeleton className="h-4 w-full max-w-[160px]" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : visibleRows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={visibleColumns.length} className="px-6 py-10 text-center">
                    <div className="text-sm font-medium text-foreground">{emptyTitle}</div>
                    <p className="mt-1 text-xs text-muted-foreground">{emptyText}</p>
                  </TableCell>
                </TableRow>
              ) : groupedSections && activeGroupDef ? (
                groupedSections.map(([groupKey, groupRows]) => {
                  const isCollapsed = collapsedGroups.has(groupKey);
                  return (
                    <React.Fragment key={`grp-${groupKey}`}>
                      <TableRow className="bg-[#fafafb] hover:bg-[#f2f2f5]">
                        <TableCell colSpan={visibleColumns.length} className="p-0">
                          <button
                            type="button"
                            aria-expanded={!isCollapsed}
                            onClick={() => {
                              setCollapsedGroups((prev) => {
                                const next = new Set(prev);
                                if (next.has(groupKey)) next.delete(groupKey);
                                else next.add(groupKey);
                                return next;
                              });
                            }}
                            className="flex h-10 w-full items-center gap-2.5 px-4 text-left text-[13.5px] cursor-pointer"
                          >
                            <ChevronRight
                              className={cn(
                                "h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform",
                                !isCollapsed && "rotate-90",
                              )}
                            />
                            <span className="font-semibold text-foreground">
                              {activeGroupDef.groupLabel
                                ? activeGroupDef.groupLabel(groupKey)
                                : groupKey}
                            </span>
                            <span className="num text-[12.5px] text-muted-foreground">
                              {groupRows.length} {groupRows.length === 1 ? "item" : "items"}
                            </span>
                            {activeGroupDef.groupMeta && (
                              <span className="ml-auto flex items-center gap-3">
                                {activeGroupDef.groupMeta(groupKey, groupRows)}
                              </span>
                            )}
                          </button>
                        </TableCell>
                      </TableRow>
                      {!isCollapsed && groupRows.map(renderDataRow)}
                    </React.Fragment>
                  );
                })
              ) : (
                visibleRows.map(renderDataRow)
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* External Vanta Pagination Row (below table frame on white canvas) */}
      {showPagination && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[12.5px] text-muted-foreground">
          <span className="num">
            {`${safePage * pageSize + 1} to ${Math.min(
              (safePage + 1) * pageSize,
              sorted.length,
            )} of ${sorted.length} results`}
          </span>
          <div className="flex items-center gap-2.5">
            <span>Show per page</span>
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
            <div className="inline-flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={safePage === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                aria-label="Previous page"
                className="h-8 w-8 rounded-full border-border bg-card text-muted-foreground hover:text-primary"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={safePage >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                aria-label="Next page"
                className="h-8 w-8 rounded-full border-border bg-card text-muted-foreground hover:text-primary"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
