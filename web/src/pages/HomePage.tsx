import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarRange, Grid2X2, Plus, Table2 } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { OwnerCell } from "../components/primitives/Visualizations";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { cn } from "cn";
import type { DashboardData, ProductRecord, ProgramSummaryRow } from "../types";

type HomeView = "matrix" | "table" | "timeline";
type YAxisMode = "business_line" | "product";
type XAxisMode = "phase" | "rmf";
type ProgramFilter = "all" | "attention" | "healthy";

const PHASE_COLS = [
  { key: "msa", label: "MSA", fullLabel: "Materiel Solution Analysis" },
  { key: "tmrr", label: "TMRR", fullLabel: "Tech Maturation & Risk Reduction" },
  { key: "emd", label: "EMD", fullLabel: "Engineering & Manufacturing Dev" },
  { key: "pd", label: "Prod & Deploy", fullLabel: "Production & Deployment" },
  { key: "os", label: "O&S", fullLabel: "Operations & Sustainment" },
] as const;

const RMF_COLS = [
  { key: "prepare", label: "Prepare / Select", fullLabel: "Prepare, Categorize & Select" },
  { key: "implement", label: "Implement", fullLabel: "Implement" },
  { key: "assess", label: "Assess", fullLabel: "Assess" },
  { key: "authorize", label: "Authorize", fullLabel: "Authorize" },
  { key: "monitor", label: "Monitor", fullLabel: "Monitor" },
] as const;

function resolvePhaseColKey(phase: string): string {
  const norm = phase.toLowerCase();
  if (norm.includes("msa")) return "msa";
  if (norm.includes("tmrr")) return "tmrr";
  if (norm.includes("emd")) return "emd";
  if (norm.includes("prod") || norm.includes("p&d")) return "pd";
  if (norm.includes("o&s") || norm.includes("ops") || norm.includes("sustain")) return "os";
  return "emd";
}

function resolveRmfColKey(step: string): string {
  const norm = step.toLowerCase();
  if (norm.includes("monitor")) return "monitor";
  if (norm.includes("authoriz")) return "authorize";
  if (norm.includes("assess")) return "assess";
  if (norm.includes("implement")) return "implement";
  return "prepare";
}

function resolveBusinessLine(row: ProgramSummaryRow): string {
  const candidates = [
    row.program.business_line || "",
    row.adopted_products?.[0]?.business_line || "",
    row.program.host || "",
  ];
  for (const raw of candidates) {
    const val = raw.trim();
    if (!val) continue;
    const low = val.toLowerCase();
    if (low === "ad" || low.startsWith("ad ") || low.startsWith("ad ·") || low.includes("air defense")) {
      return "Air Defense";
    }
    if (low === "ms" || low.startsWith("ms ") || low.startsWith("ms ·") || low.includes("mission systems")) {
      return "Mission Systems";
    }
  }
  if (row.program.code === "FOM") return "Mission Systems";
  const custom = (row.program.business_line || "").trim();
  if (custom) return custom;
  return "Enterprise & Enclaves";
}

function formatShortMonthDay(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return iso || "—";
  const dt = new Date(`${iso.slice(0, 10)}T12:00:00`);
  const sameYear = dt.getFullYear() === new Date().getFullYear();
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

function isAttentionRow(row: ProgramSummaryRow): boolean {
  const pct =
    row.posture.total > 0 ? Math.round((row.posture.satisfied / row.posture.total) * 100) : 0;
  return row.program.status === "Denied" || row.open_findings > 0 || row.open_poam > 0 || pct < 75;
}

export function HomePage() {
  const { revision, setActiveProgramId, toast, navigate, searchParams, setSearchParams } = useApp();

  const [dash, setDash] = useState<DashboardData | null>(null);
  const [programs, setPrograms] = useState<ProgramSummaryRow[]>([]);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [view, setView] = useState<HomeView>("matrix");
  const [yAxis, setYAxis] = useState<YAxisMode>("business_line");
  const [xAxis, setXAxis] = useState<XAxisMode>("phase");
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);

  const urlFilter = searchParams.get("filter");
  const progFilter: ProgramFilter =
    urlFilter === "attention" ? "attention" : urlFilter === "healthy" ? "healthy" : "all";

  const setProgFilter = (next: ProgramFilter) => {
    setSearchParams((prev) => {
      if (next === "all") prev.delete("filter");
      else prev.set("filter", next);
    });
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    Promise.all([api.dashboard(), api.listPrograms(showArchived), api.listProducts()])
      .then(([d, progs, prods]) => {
        if (!cancelled) {
          setDash(d);
          setPrograms(progs);
          setProducts(prods);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : "Failed to load programs workspace";
          setLoadError(msg);
          toast(msg, "error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [revision, showArchived, toast]);

  const filteredPrograms = useMemo(() => {
    return programs.filter((row) => {
      if (progFilter === "attention") return isAttentionRow(row);
      if (progFilter === "healthy") return !isAttentionRow(row);
      return true;
    });
  }, [programs, progFilter]);

  const xColumns = xAxis === "phase" ? PHASE_COLS : RMF_COLS;

  const matrixRows = useMemo(() => {
    const stageKeyFor = (row: ProgramSummaryRow) =>
      xAxis === "phase"
        ? resolvePhaseColKey(row.program.acq_phase)
        : resolveRmfColKey(row.program.rmf_step);

    if (yAxis === "business_line") {
      const grouped = new Map<string, ProgramSummaryRow[]>();
      const order = ["Air Defense", "Mission Systems", "Enterprise & Enclaves"];
      for (const label of order) grouped.set(label, []);

      for (const row of filteredPrograms) {
        const bl = resolveBusinessLine(row);
        const list = grouped.get(bl) || [];
        list.push(row);
        grouped.set(bl, list);
      }

      return Array.from(grouped.entries())
        .filter(([, rows]) => rows.length > 0 || progFilter === "all")
        .map(([label, rows]) => {
          const cells = new Map<string, ProgramSummaryRow[]>();
          for (const col of xColumns) cells.set(col.key, []);
          for (const row of rows) {
            const sk = stageKeyFor(row);
            cells.get(sk)?.push(row);
          }
          return {
            key: `bl:${label}`,
            title: label,
            subtitle: `${rows.length} ${rows.length === 1 ? "program" : "programs"}`,
            codeBadge: undefined as string | undefined,
            productId: undefined as string | undefined,
            totalCount: rows.length,
            cells,
          };
        });
    }

    const rowDefs: Array<{
      key: string;
      title: string;
      codeBadge?: string;
      subtitle: string;
      productId?: string;
      items: ProgramSummaryRow[];
    }> = products.map((prod) => ({
      key: `prod:${prod.code}`,
      title: prod.name,
      codeBadge: prod.code,
      subtitle: prod.business_line,
      productId: prod.id,
      items: [],
    }));

    const prodMap = new Map(rowDefs.map((d) => [d.codeBadge!.toUpperCase(), d]));
    const platformItems: ProgramSummaryRow[] = [];

    for (const row of filteredPrograms) {
      const adopted = row.adopted_products || [];
      let matchedAny = false;
      for (const ap of adopted) {
        const target = prodMap.get(ap.code.toUpperCase());
        if (target) {
          target.items.push(row);
          matchedAny = true;
        }
      }
      if (!matchedAny) platformItems.push(row);
    }

    rowDefs.push({
      key: "prod:platform",
      title: "Platform & Enclaves",
      subtitle: "Shared infrastructure & standalone",
      items: platformItems,
    });

    return rowDefs
      .filter((r) => r.items.length > 0 || progFilter === "all")
      .map((r) => {
        const cells = new Map<string, ProgramSummaryRow[]>();
        for (const col of xColumns) cells.set(col.key, []);
        for (const item of r.items) {
          const sk = stageKeyFor(item);
          cells.get(sk)?.push(item);
        }
        return {
          key: r.key,
          title: r.title,
          codeBadge: r.codeBadge,
          subtitle: r.subtitle,
          productId: r.productId,
          totalCount: r.items.length,
          cells,
        };
      });
  }, [filteredPrograms, products, xAxis, yAxis, xColumns, progFilter]);

  const colTotals = useMemo(() => {
    const counts = new Map<string, number>();
    for (const col of xColumns) counts.set(col.key, 0);
    for (const row of filteredPrograms) {
      const sk =
        xAxis === "phase"
          ? resolvePhaseColKey(row.program.acq_phase)
          : resolveRmfColKey(row.program.rmf_step);
      counts.set(sk, (counts.get(sk) || 0) + 1);
    }
    return counts;
  }, [filteredPrograms, xAxis, xColumns]);

  const gateSwimlanes = useMemo(() => {
    if (!dash || dash.upcoming_gates.length === 0) return null;
    const progById = new Map(dash.programs.map((p) => [p.program.id, p.program]));
    const visibleProgIds = new Set(filteredPrograms.map((r) => r.program.id));
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12).getTime();
    const fromTs = todayStart - 14 * 86_400_000;
    const toTs = todayStart + 90 * 86_400_000;
    const span = toTs - fromTs;

    const toPct = (ts: number) => Math.max(0, Math.min(96, ((ts - fromTs) / span) * 100));
    const todayPct = toPct(todayStart);

    const monthTicks: Array<{ label: string; leftPct: number }> = [];
    for (let m = 1; m <= 3; m++) {
      const d = new Date(now.getFullYear(), now.getMonth() + m, 1, 12);
      const ts = d.getTime();
      if (ts > fromTs && ts < toTs) {
        monthTicks.push({
          label: d.toLocaleDateString("en-US", { month: "short" }),
          leftPct: toPct(ts),
        });
      }
    }

    const seenProgs = new Set<string>();
    const items = [...dash.upcoming_gates]
      .filter((g) => visibleProgIds.has(g.program_id))
      .sort((a, b) => a.due_date.localeCompare(b.due_date))
      .filter((g) => {
        if (seenProgs.has(g.program_id)) return false;
        seenProgs.add(g.program_id);
        return true;
      })
      .map((g) => {
        const ts = Date.parse(`${g.due_date?.slice(0, 10)}T12:00:00`);
        const validTs = Number.isFinite(ts) ? ts : todayStart;
        const overdue = validTs < todayStart;
        const beforeWindow = validTs < fromTs;
        const afterWindow = validTs > toTs;
        return {
          gate: g,
          program: progById.get(g.program_id),
          leftPct: afterWindow ? 90 : toPct(validTs),
          overdue,
          beforeWindow,
        };
      });

    return { items, todayPct, monthTicks };
  }, [dash, filteredPrograms]);

  const tableColumns: ColumnDef<ProgramSummaryRow>[] = [
    {
      key: "name",
      header: "Program",
      sortValue: (r) => r.program.name,
      csvValue: (r) => `${r.program.code} ${r.program.name}`,
      className: "max-w-[260px]",
      render: (r) => (
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded-full border border-info-border/70 bg-primary-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
            {r.program.code}
          </span>
          <span className="truncate font-medium text-foreground">{r.program.name}</span>
        </div>
      ),
    },
    {
      key: "line",
      header: "Business line / Product",
      nowrap: true,
      sortValue: (r) => resolveBusinessLine(r),
      render: (r) => (
        <div className="flex items-center gap-1.5 whitespace-nowrap text-xs">
          <span className="text-foreground">{resolveBusinessLine(r)}</span>
          {(r.adopted_products || []).slice(0, 2).map((ap) => (
            <span
              key={ap.code}
              className="rounded-full bg-secondary px-2 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground"
            >
              {ap.code}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: "phase",
      header: "Phase / RMF",
      nowrap: true,
      sortValue: (r) => r.program.acq_phase,
      render: (r) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">
          {r.program.acq_phase} · {r.program.rmf_step}
        </span>
      ),
    },
    {
      key: "posture",
      header: "Control readiness",
      nowrap: true,
      sortValue: (r) => (r.posture.total > 0 ? r.posture.satisfied / r.posture.total : 0),
      csvValue: (r) => `${r.posture.satisfied}/${r.posture.total}`,
      render: (r) => {
        const pct =
          r.posture.total > 0 ? Math.round((r.posture.satisfied / r.posture.total) * 100) : 0;
        return (
          <div className="flex items-center gap-2.5 whitespace-nowrap">
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-[#e6ecf5]">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
              />
            </div>
            <span className="num text-xs font-semibold text-foreground">{pct}%</span>
            <span className="num text-[11.5px] text-muted-foreground">
              ({r.posture.satisfied}/{r.posture.total})
            </span>
          </div>
        );
      },
    },
    {
      key: "next_gate",
      header: "Next gate",
      nowrap: true,
      sortValue: (r) => r.next_gate?.due_date || "9999",
      render: (r) =>
        r.next_gate ? (
          <span className="inline-flex items-center gap-2 whitespace-nowrap text-xs text-foreground">
            <span>
              {r.next_gate.code} · {formatShortMonthDay(r.next_gate.due_date)}
            </span>
            <StatusBadge label={r.next_gate.status} />
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">All gates passed</span>
        ),
    },
    {
      key: "issues",
      header: "Open issues",
      align: "right",
      nowrap: true,
      sortValue: (r) => r.open_findings + r.open_poam,
      render: (r) => {
        const n = r.open_findings + r.open_poam;
        return (
          <span className={cn("num text-xs font-medium", n > 0 ? "text-warning" : "text-muted-foreground")}>
            {n > 0 ? `${r.open_findings} · ${r.open_poam}` : "0"}
          </span>
        );
      },
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (r) => r.program.owner,
      render: (r) => <OwnerCell name={r.program.owner} />,
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (r) => (r.program.archived ? "Archived" : r.program.status),
      render: (r) => (
        <StatusBadge label={r.program.archived ? "Archived" : r.program.status} />
      ),
    },
  ];

  const openProgram = (row: ProgramSummaryRow) => {
    setActiveProgramId(row.program.id, row.program.code);
    navigate("/overview", { programCode: row.program.code });
  };

  if (loading && programs.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-40 rounded-full" />
          <Skeleton className="h-9 w-32 rounded-full" />
        </div>
        <Skeleton className="h-9 w-full max-w-xl rounded-full" />
        <Skeleton className="h-[420px] w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1>Home</h1>
          <span className="num rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
            {filteredPrograms.length}
            {progFilter !== "all" ? ` of ${programs.length}` : ""} programs
          </span>
        </div>
        <Button size="sm" onClick={() => navigate("/programs/new")}>
          <Plus className="h-3.5 w-3.5" />
          <span>New program</span>
        </Button>
      </div>

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load programs workspace</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {/* Zoom View & Axis Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* View switcher pills */}
          <div className="inline-flex items-center gap-1">
            {(
              [
                { id: "matrix", label: "Matrix", icon: Grid2X2 },
                { id: "table", label: "Table", icon: Table2 },
                { id: "timeline", label: "Gate timeline", icon: CalendarRange },
              ] as const
            ).map((v) => {
              const Icon = v.icon;
              const active = view === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setView(v.id)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 text-[13px] transition cursor-pointer whitespace-nowrap",
                    active
                      ? "border-info-border bg-primary-soft font-semibold text-primary"
                      : "border-transparent font-medium text-muted-foreground hover:bg-accent hover:text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{v.label}</span>
                </button>
              );
            })}
          </div>

          <span className="hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />

          {/* Status filter pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: "All", count: programs.length },
                {
                  id: "attention",
                  label: "Needs attention",
                  count: programs.filter(isAttentionRow).length,
                },
                {
                  id: "healthy",
                  label: "On track",
                  count: programs.filter((r) => !isAttentionRow(r)).length,
                },
              ] as const
            ).map((chip) => {
              const active = progFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setProgFilter(chip.id)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition cursor-pointer whitespace-nowrap",
                    active
                      ? "border-info-border bg-primary-soft text-primary"
                      : "border-border bg-background text-muted-foreground hover:border-info-border/70 hover:text-foreground",
                  )}
                >
                  <span>{chip.label}</span>
                  <span className="num text-[11.5px] opacity-80">{chip.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right axis or table controls */}
        <div className="flex flex-wrap items-center gap-2">
          {view === "matrix" && (
            <>
              <div className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/70 p-0.5">
                <span className="pl-2.5 pr-1 text-[11.5px] font-medium text-muted-foreground">
                  Rows:
                </span>
                {(
                  [
                    { id: "business_line", label: "Business line" },
                    { id: "product", label: "Product" },
                  ] as const
                ).map((opt) => {
                  const active = yAxis === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setYAxis(opt.id)}
                      className={cn(
                        "h-7 rounded-full border px-2.5 text-[12px] transition cursor-pointer whitespace-nowrap",
                        active
                          ? "border-info-border bg-primary-soft font-semibold text-primary"
                          : "border-transparent font-medium text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/70 p-0.5">
                <span className="pl-2.5 pr-1 text-[11.5px] font-medium text-muted-foreground">
                  Stages:
                </span>
                {(
                  [
                    { id: "phase", label: "Acq phase" },
                    { id: "rmf", label: "RMF step" },
                  ] as const
                ).map((opt) => {
                  const active = xAxis === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setXAxis(opt.id)}
                      className={cn(
                        "h-7 rounded-full border px-2.5 text-[12px] transition cursor-pointer whitespace-nowrap",
                        active
                          ? "border-info-border bg-primary-soft font-semibold text-primary"
                          : "border-transparent font-medium text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {view === "table" && (
            <div className="flex h-8 items-center gap-2 rounded-full border border-border bg-card px-3">
              <Switch
                id="show-archived"
                size="sm"
                checked={showArchived}
                onCheckedChange={setShowArchived}
              />
              <Label
                htmlFor="show-archived"
                className="cursor-pointer text-xs font-medium text-foreground"
              >
                Show archived
              </Label>
            </div>
          )}
        </div>
      </div>

      {/* VIEW 1: 2D Matrix (Stage × Business Line or Product) */}
      {view === "matrix" && (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[960px] table-fixed border-collapse text-left">
            <thead>
              <tr className="border-b border-border bg-[#f7f9fc]">
                <th className="w-[215px] border-r border-border px-4 py-3 text-xs font-semibold text-muted-foreground">
                  {yAxis === "business_line" ? "Business line" : "Product"}
                </th>
                {xColumns.map((col) => (
                  <th
                    key={col.key}
                    title={col.fullLabel}
                    className="border-r border-border last:border-r-0 px-3 py-3 text-[12.5px] font-semibold text-foreground"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate">{col.label}</span>
                      <span className="num rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {colTotals.get(col.key) || 0}
                      </span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {matrixRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={xColumns.length + 1}
                    className="px-6 py-12 text-center text-sm text-muted-foreground"
                  >
                    No programs match the current filter.
                  </td>
                </tr>
              ) : (
                matrixRows.map((mRow) => (
                  <tr key={mRow.key}>
                    <th
                      scope="row"
                      className="w-[215px] border-r border-border bg-[#fbfcfe] px-4 py-3.5 text-left align-top font-normal"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          {mRow.codeBadge && (
                            <span className="mb-1 inline-block rounded-full border border-info-border/70 bg-primary-soft px-2 py-0.5 font-mono text-[10.5px] font-semibold text-primary">
                              {mRow.codeBadge}
                            </span>
                          )}
                          {mRow.productId ? (
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/products/${encodeURIComponent(mRow.productId!)}`)
                              }
                              className="block truncate text-left text-[13.5px] font-semibold text-foreground hover:text-primary hover:underline cursor-pointer"
                            >
                              {mRow.title}
                            </button>
                          ) : (
                            <div className="truncate text-[13.5px] font-semibold text-foreground">
                              {mRow.title}
                            </div>
                          )}
                          <div className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                            {mRow.subtitle}
                          </div>
                        </div>
                        <span className="num shrink-0 text-[11.5px] font-medium text-muted-foreground">
                          {mRow.totalCount}
                        </span>
                      </div>
                    </th>

                    {xColumns.map((col) => {
                      const items = mRow.cells.get(col.key) || [];
                      return (
                        <td
                          key={col.key}
                          className="border-r border-border last:border-r-0 p-2.5 align-top"
                        >
                          {items.length === 0 ? (
                            <div className="flex min-h-[76px] items-center justify-center text-xs text-border select-none">
                              —
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {items.map((row) => {
                                const pct =
                                  row.posture.total > 0
                                    ? Math.round((row.posture.satisfied / row.posture.total) * 100)
                                    : 0;
                                const openIssues = row.open_findings + row.open_poam;
                                const isDenied = row.program.status === "Denied";
                                const dotClass = isDenied
                                  ? "bg-danger"
                                  : openIssues === 0 && pct >= 75
                                    ? "bg-success"
                                    : "bg-warning";

                                return (
                                  <button
                                    key={row.program.id}
                                    type="button"
                                    onClick={() => openProgram(row)}
                                    className="group block w-full rounded-xl border border-border bg-card px-3 py-2.5 text-left transition hover:border-info-border hover:bg-primary-soft/25 cursor-pointer"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="flex min-w-0 items-center gap-1.5">
                                        <span
                                          className={cn("h-2 w-2 shrink-0 rounded-full", dotClass)}
                                          aria-hidden="true"
                                        />
                                        <span className="truncate text-[13px] font-semibold text-foreground group-hover:text-primary">
                                          {row.program.code}
                                        </span>
                                      </span>
                                      <span className="num shrink-0 text-[12px] font-semibold text-primary">
                                        {pct}%
                                      </span>
                                    </div>
                                    <div className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                                      {row.program.name}
                                    </div>
                                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#e6ecf5]">
                                      <div
                                        className="h-full rounded-full bg-primary transition-all"
                                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                                      />
                                    </div>
                                    <div className="mt-2 flex items-center justify-between gap-1.5 text-[11px]">
                                      <span className="truncate text-muted-foreground">
                                        {row.next_gate
                                          ? `${row.next_gate.code} · ${formatShortMonthDay(row.next_gate.due_date)}`
                                          : row.program.status}
                                      </span>
                                      <span
                                        className={cn(
                                          "num shrink-0 font-medium",
                                          isDenied
                                            ? "text-danger"
                                            : openIssues > 0
                                              ? "text-warning"
                                              : "text-success",
                                        )}
                                      >
                                        {isDenied
                                          ? "Denied"
                                          : openIssues > 0
                                            ? `${openIssues} open`
                                            : "On track"}
                                      </span>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* VIEW 2: Programs Table (Merged Portfolio) */}
      {view === "table" && (
        <DataTable
          rows={filteredPrograms}
          loading={loading}
          rowKey={(r) => r.program.id}
          columns={tableColumns}
          storageKey="workspace-programs"
          searchPlaceholder="Search programs, codes, hosts, owners…"
          searchText={(r) =>
            `${r.program.code} ${r.program.name} ${r.program.host} ${r.program.owner} ${resolveBusinessLine(r)} ${(r.adopted_products || []).map((a) => a.code).join(" ")}`
          }
          exportName="programs-register"
          filters={[
            {
              key: "phase",
              label: "Phase",
              options: ["MSA", "TMRR", "EMD", "Production & Deployment", "O&S"].map((v) => ({
                value: v,
                label: v,
              })),
              match: (r, v) => r.program.acq_phase === v,
            },
            {
              key: "impact",
              label: "Confidentiality",
              options: ["High", "Moderate", "Low"].map((v) => ({ value: v, label: v })),
              match: (r, v) => r.program.confidentiality === v,
            },
          ]}
          onRowClick={openProgram}
          onPreview={(row) => setPreviewTarget({ kind: "program", id: row.program.id })}
        />
      )}

      {/* VIEW 3: 90-Day Gate Timeline */}
      {view === "timeline" && (
        <div className="rounded-xl border border-border bg-card p-5">
          {gateSwimlanes && gateSwimlanes.items.length > 0 ? (
            <div>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">
                  Next upcoming gate per program (90-day window)
                </span>
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-primary" />
                    Upcoming
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-danger" />
                    Overdue
                  </span>
                </div>
              </div>

              {/* Desktop swimlanes */}
              <div className="hidden md:block">
                <div className="grid grid-cols-[230px_minmax(0,1fr)] items-center gap-3 pb-2 text-xs text-muted-foreground">
                  <span />
                  <div className="relative h-5">
                    <span
                      style={{ left: `${gateSwimlanes.todayPct.toFixed(1)}%` }}
                      className="absolute top-0 -translate-x-0.5 border-l border-primary pl-1.5 font-semibold text-primary whitespace-nowrap"
                    >
                      Today
                    </span>
                    {gateSwimlanes.monthTicks.map((t) => (
                      <span
                        key={t.label}
                        style={{ left: `${t.leftPct.toFixed(1)}%` }}
                        className="absolute top-0 border-l border-border pl-1.5 whitespace-nowrap"
                      >
                        {t.label}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="divide-y divide-border">
                  {gateSwimlanes.items.map(
                    ({ gate, program, leftPct, overdue, beforeWindow }) => (
                      <button
                        key={gate.id}
                        type="button"
                        onClick={() => {
                          if (program) setActiveProgramId(program.id, program.code);
                          navigate("/lifecycle", { programCode: program?.code });
                        }}
                        className="grid h-11 w-full cursor-pointer grid-cols-[230px_minmax(0,1fr)] items-center gap-3 rounded-lg px-2 text-left transition hover:bg-primary-soft/25"
                      >
                        <span className="min-w-0 truncate text-[13px] font-medium text-foreground">
                          <span className="mr-1.5 font-mono text-xs font-semibold text-primary">
                            {program?.code || gate.program_id}
                          </span>
                          <span className="truncate">{program ? program.name : gate.program_id}</span>
                        </span>
                        <span
                          className="relative h-full min-w-0"
                          style={{
                            backgroundImage: `linear-gradient(var(--primary), var(--primary))`,
                            backgroundRepeat: "no-repeat",
                            backgroundPosition: `${gateSwimlanes.todayPct.toFixed(1)}% 0`,
                            backgroundSize: "1px 100%",
                          }}
                        >
                          {beforeWindow ? (
                            <span className="absolute top-1/2 left-0 -translate-y-1/2 rounded-full border border-danger-border bg-danger-soft px-2.5 py-0.5 text-xs font-medium text-danger whitespace-nowrap">
                              {gate.code} overdue · {formatShortMonthDay(gate.due_date)}
                            </span>
                          ) : (
                            <span
                              style={{ left: `${leftPct.toFixed(1)}%` }}
                              className="absolute top-1/2 inline-flex -translate-x-1.5 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap"
                            >
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
                                  overdue
                                    ? "border-danger-border bg-danger-soft text-danger"
                                    : "border-info-border bg-primary-soft text-primary",
                                )}
                              >
                                <span
                                  className={cn(
                                    "h-1.5 w-1.5 shrink-0 rounded-full",
                                    overdue ? "bg-danger" : "bg-primary",
                                  )}
                                />
                                {gate.code} · {formatShortMonthDay(gate.due_date)}
                              </span>
                            </span>
                          )}
                        </span>
                      </button>
                    ),
                  )}
                </div>
              </div>

              {/* Mobile list */}
              <div className="divide-y divide-border md:hidden">
                {gateSwimlanes.items.map(({ gate, program }) => (
                  <button
                    key={gate.id}
                    type="button"
                    onClick={() => {
                      if (program) setActiveProgramId(program.id, program.code);
                      navigate("/lifecycle", { programCode: program?.code });
                    }}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 py-2.5 text-left hover:bg-accent"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-foreground">
                        {program?.code ? `${program.code} · ` : ""}
                        {gate.code} · {gate.name}
                      </div>
                      <div className="num text-[11.5px] text-muted-foreground">
                        Due {formatShortMonthDay(gate.due_date)}
                      </div>
                    </div>
                    <StatusBadge label={gate.status} />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
              No upcoming lifecycle gates for the active filter.
            </div>
          )}
        </div>
      )}

      <RecordPreviewDrawer target={previewTarget} onClose={() => setPreviewTarget(null)} />
    </div>
  );
}
