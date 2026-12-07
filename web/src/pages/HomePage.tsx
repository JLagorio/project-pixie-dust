import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Layers,
  Milestone,
  Plus,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { AppLink } from "../components/primitives/AppLink";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ComponentRecord, DashboardData, ReviewQueueItem } from "../types";

const PHASE_SHORT = ["MSA", "TMRR", "EMD", "P&D", "Ops"] as const;

function phaseIndex(phase: string): number {
  const norm = phase.toLowerCase();
  if (norm.includes("msa")) return 0;
  if (norm.includes("tmrr")) return 1;
  if (norm.includes("emd")) return 2;
  if (norm.includes("prod") || norm.includes("p&d")) return 3;
  if (norm.includes("o&s") || norm.includes("ops") || norm.includes("sustain")) return 4;
  return 2;
}

export function HomePage() {
  const {
    revision,
    setActiveProgramId,
    toast,
    navigate,
  } = useApp();

  const [data, setData] = useState<DashboardData | null>(null);
  const [components, setComponents] = useState<ComponentRecord[]>([]);
  const [reviewQueue, setReviewQueue] = useState<ReviewQueueItem[]>([]);
  const [progFilter, setProgFilter] = useState<"all" | "attention" | "healthy">("all");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    Promise.all([
      api.dashboard(),
      api.listComponents(),
      api.listReviewQueue(),
    ])
      .then(([dash, comps, rq]) => {
        if (!cancelled) {
          setData(dash);
          setComponents(comps);
          setReviewQueue(rq);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : "Failed to load workspace dashboard";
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
  }, [revision, toast]);

  const metrics = useMemo(() => {
    if (!data) {
      return {
        totalPrograms: 0,
        totalSystems: 0,
        satisfied: 0,
        controlsTotal: 0,
        pct: 0,
        openFindings: 0,
        openPoam: 0,
        pendingReviews: 0,
      };
    }
    const totalPrograms = data.programs.length;
    const totalSystems = data.programs.reduce((acc, r) => acc + r.systems_count, 0);
    const satisfied = data.programs.reduce((acc, r) => acc + r.posture.satisfied, 0);
    const controlsTotal = data.programs.reduce((acc, r) => acc + r.posture.total, 0);
    const openFindings = data.programs.reduce((acc, r) => acc + r.open_findings, 0);
    const openPoam = data.programs.reduce((acc, r) => acc + r.open_poam, 0);
    const rqPending = reviewQueue.length;
    const pendingReviews = Math.max(rqPending, data.pending_evidence.length);
    return {
      totalPrograms,
      totalSystems,
      satisfied,
      controlsTotal,
      pct: controlsTotal > 0 ? Math.round((satisfied / controlsTotal) * 100) : 0,
      openFindings,
      openPoam,
      pendingReviews,
    };
  }, [data, reviewQueue]);

  const filteredPrograms = useMemo(() => {
    if (!data) return [];
    return data.programs.filter((row) => {
      const pct = row.posture.total > 0 ? Math.round((row.posture.satisfied / row.posture.total) * 100) : 0;
      if (progFilter === "attention") return row.open_findings > 0 || row.open_poam > 0 || pct < 75;
      if (progFilter === "healthy") return row.open_findings === 0 && pct >= 75;
      return true;
    });
  }, [data, progFilter]);

  const gateTimeline = useMemo(() => {
    if (!data || data.upcoming_gates.length === 0) return null;
    const progById = new Map(data.programs.map((p) => [p.program.id, p.program]));
    const parsed = data.upcoming_gates
      .slice(0, 6)
      .map((g) => {
        const ts = Date.parse(g.due_date || "");
        return {
          gate: g,
          program: progById.get(g.program_id),
          ts: Number.isFinite(ts) ? ts : Date.now(),
        };
      })
      .sort((a, b) => a.ts - b.ts);

    const now = Date.now();
    const afterTodayIdx = parsed.findIndex((p) => p.ts > now);
    return { items: parsed, todayIdx: afterTodayIdx === -1 ? parsed.length : afterTodayIdx };
  }, [data]);

  const offeredComponents = useMemo(
    () =>
      components.filter(
        (c) => c.status === "Offered" || (c.offered_version && c.offered_version !== c.version),
      ),
    [components],
  );

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} className="py-4">
              <CardContent className="space-y-2.5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-8 w-16" />
                <Skeleton className="h-3 w-36" />
              </CardContent>
            </Card>
          ))}
        </div>
        <Card className="py-5">
          <CardContent className="space-y-3">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-48 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!data) {
    return loadError ? (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>Unable to load workspace dashboard</AlertTitle>
        <AlertDescription>{loadError}</AlertDescription>
      </Alert>
    ) : null;
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Home</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => navigate("/my-work")}>
            <ClipboardCheck className="h-3.5 w-3.5 text-primary" />
            <span>My work ({data.my_tasks.length})</span>
          </Button>
          <Button size="sm" onClick={() => navigate("/programs/new")}>
            <Plus className="h-3.5 w-3.5" />
            <span>New program</span>
          </Button>
        </div>
      </div>

      {/* Quick-launch strip */}
      <Card className="py-3">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 px-4">
          <span className="text-[12.5px] font-semibold text-foreground">
            What do you want to work on?
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: "Controls Register", route: "/controls" },
              { label: "SCTM Workbook", route: "/sctm" },
              { label: "Living SSP", route: "/ssp" },
              { label: "STIG Checklists", route: "/stig" },
              { label: "Assessments & SAR", route: "/assessments" },
              { label: "Risks & POA&M", route: "/risks" },
              { label: "Package Room", route: "/package-room" },
            ].map((tool) => (
              <Button
                key={tool.route}
                variant="outline"
                size="xs"
                onClick={() => navigate(tool.route)}
                className="bg-muted/60 hover:border-primary hover:bg-primary-soft hover:text-primary"
              >
                <span>{tool.label}</span>
                <ArrowRight className="h-3 w-3 opacity-70" />
              </Button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 4 KPI Stat Cards */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <Card
          role="button"
          tabIndex={0}
          onClick={() => navigate("/portfolio")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              navigate("/portfolio");
            }
          }}
          className="cursor-pointer gap-0 py-4 transition hover:border-primary/40"
        >
          <CardContent className="px-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Active programs</span>
              <Layers className="h-4 w-4 text-primary" />
            </div>
            <div className="num mt-2 text-[26px] font-bold tracking-tight text-foreground">
              {metrics.totalPrograms}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Across {metrics.totalSystems} accredited systems
            </div>
          </CardContent>
        </Card>

        <Card
          role="button"
          tabIndex={0}
          onClick={() => navigate("/controls")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              navigate("/controls");
            }
          }}
          className="cursor-pointer gap-0 py-4 transition hover:border-primary/40"
        >
          <CardContent className="px-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Controls satisfied</span>
              <CheckCircle2 className="h-4 w-4 text-success" />
            </div>
            <div className="num mt-2 text-[26px] font-bold tracking-tight text-foreground">
              {metrics.pct}%
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-success" style={{ width: `${metrics.pct}%` }} />
            </div>
            <div className="mt-1.5 text-[11.5px] text-muted-foreground">
              {metrics.satisfied} of {metrics.controlsTotal} baseline controls
            </div>
          </CardContent>
        </Card>

        <Card
          role="button"
          tabIndex={0}
          onClick={() => navigate("/findings")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              navigate("/findings");
            }
          }}
          className="cursor-pointer gap-0 py-4 transition hover:border-primary/40"
        >
          <CardContent className="px-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Open findings &amp; POA&amp;M</span>
              <ShieldAlert className="h-4 w-4 text-warning" />
            </div>
            <div className="num mt-2 text-[26px] font-bold tracking-tight text-foreground">
              {metrics.openFindings + metrics.openPoam}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {metrics.openFindings} findings · {metrics.openPoam} POA&amp;M items
            </div>
          </CardContent>
        </Card>

        <Card
          role="button"
          tabIndex={0}
          onClick={() => navigate("/review-queue")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              navigate("/review-queue");
            }
          }}
          className="cursor-pointer gap-0 py-4 transition hover:border-primary/40"
        >
          <CardContent className="px-4">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Pending reviews</span>
              <Milestone className="h-4 w-4 text-primary" />
            </div>
            <div className="num mt-2 text-[26px] font-bold tracking-tight text-foreground">
              {metrics.pendingReviews}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">Waiting on ISSE / AO sign-off</div>
          </CardContent>
        </Card>
      </div>

      {/* Main Content + Right Rail */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* Left Column */}
        <div className="min-w-0 space-y-5">
          {/* Gates across programs timeline card */}
          <Card className="gap-4 py-5">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-5">
              <div>
                <CardTitle className="text-[15px]">Gates across programs</CardTitle>
                <CardDescription className="mt-0.5 text-xs">
                  Upcoming acquisition &amp; RMF milestones plotted relative to today.
                </CardDescription>
              </div>
              <Button variant="link" size="sm" onClick={() => navigate("/lifecycle")} className="px-0">
                <span>Lifecycle</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </CardHeader>

            <CardContent className="px-5">
              {gateTimeline ? (
                <div>
                  {/* Desktop evenly spaced milestone track with zero label overlap */}
                  <div className="hidden rounded-xl border border-border bg-muted/50 p-4 md:block">
                    <div className="grid grid-cols-6 gap-2.5">
                      {gateTimeline.items.map(({ gate, program }, idx) => {
                        const passed = gate.status === "Passed" || gate.status === "Approved";
                        const review =
                          gate.status === "In Review" ||
                          gate.status === "In review" ||
                          gate.status === "Ready";
                        const dotClass = passed
                          ? "bg-success ring-success-soft"
                          : review
                            ? "bg-warning ring-warning-soft"
                            : "bg-primary ring-primary-soft";
                        const isTodayBoundary = idx === Math.max(0, gateTimeline.todayIdx - 1);
                        return (
                          <button
                            key={gate.id}
                            type="button"
                            onClick={() => {
                              if (program) setActiveProgramId(program.id, program.code);
                              navigate("/lifecycle", { programCode: program?.code });
                            }}
                            title={`${program?.code ?? ""} · ${gate.code} ${gate.name} (${gate.due_date})`}
                            className="group relative flex cursor-pointer flex-col items-start rounded-lg border border-border bg-card p-2.5 text-left transition hover:border-primary"
                          >
                            <div className="flex w-full items-center justify-between gap-1.5">
                              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ring-3 ${dotClass}`} />
                              <span className="num whitespace-nowrap text-[11px] font-medium text-muted-foreground">
                                {gate.due_date.slice(5)}
                              </span>
                            </div>
                            <div className="mt-2 w-full truncate text-xs font-semibold text-foreground group-hover:text-primary">
                              {program?.code ?? ""} · {gate.code}
                            </div>
                            <div className="mt-0.5 w-full truncate text-[11px] text-muted-foreground">
                              {gate.name}
                            </div>
                            {isTodayBoundary && (
                              <Badge
                                variant="secondary"
                                className="mt-2 bg-info-soft text-[10px] font-semibold text-info"
                              >
                                Next · Today
                              </Badge>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Compact list on mobile */}
                  <div className="divide-y divide-border rounded-xl border border-border md:hidden">
                    {gateTimeline.items.slice(0, 5).map(({ gate, program }) => (
                      <button
                        key={gate.id}
                        type="button"
                        onClick={() => {
                          if (program) setActiveProgramId(program.id, program.code);
                          navigate("/lifecycle", { programCode: program?.code });
                        }}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-muted/60"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-[12.5px] font-semibold text-foreground">
                            {program?.code ? `${program.code} · ` : ""}
                            {gate.code} · {gate.name}
                          </div>
                          <div className="num text-[11px] text-muted-foreground">Due {gate.due_date}</div>
                        </div>
                        <StatusBadge label={gate.status} />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-[13px] text-muted-foreground">
                  No upcoming lifecycle gates scheduled.
                </div>
              )}
            </CardContent>
          </Card>

          {/* Programs Register Table Card */}
          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div>
                <CardTitle className="text-[15px]">Programs</CardTitle>
                <CardDescription className="mt-0.5 text-xs">
                  Click any program to open its 5-phase lifecycle and assurance workspace.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "all", label: `All (${data.programs.length})` },
                  { id: "attention", label: "Needs attention" },
                  { id: "healthy", label: "On track" },
                ].map((tab) => {
                  const active = progFilter === tab.id;
                  return (
                    <Button
                      key={tab.id}
                      variant={active ? "secondary" : "ghost"}
                      size="sm"
                      onClick={() => setProgFilter(tab.id as "all" | "attention" | "healthy")}
                      className={active ? "font-semibold" : "text-muted-foreground"}
                    >
                      {tab.label}
                    </Button>
                  );
                })}
              </div>
            </CardHeader>

            {/* Desktop table */}
            <div className="hidden md:block">
              <Table className="text-[13px]">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="px-5 text-xs font-semibold text-muted-foreground">Program</TableHead>
                    <TableHead className="px-4 text-xs font-semibold text-muted-foreground">Host</TableHead>
                    <TableHead className="px-4 text-xs font-semibold text-muted-foreground">Phase</TableHead>
                    <TableHead className="px-4 text-xs font-semibold text-muted-foreground">Satisfied</TableHead>
                    <TableHead className="px-4 text-xs font-semibold text-muted-foreground">Next gate</TableHead>
                    <TableHead className="px-4 text-right text-xs font-semibold text-muted-foreground">Open</TableHead>
                    <TableHead className="px-5 text-xs font-semibold text-muted-foreground">Owner</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredPrograms.map((row) => {
                    const pct =
                      row.posture.total > 0
                        ? Math.round((row.posture.satisfied / row.posture.total) * 100)
                        : 0;
                    const pIdx = phaseIndex(row.program.acq_phase);
                    const programHref = `/p/${encodeURIComponent(row.program.code)}/overview`;
                    return (
                      <TableRow
                        key={row.program.id}
                        onClick={(e) => {
                          if ((e.target as HTMLElement | null)?.closest("a")) return;
                          setActiveProgramId(row.program.id, row.program.code);
                          navigate("/overview", { programCode: row.program.code });
                        }}
                        className="h-10 cursor-pointer"
                      >
                        <TableCell className="max-w-[260px] truncate px-5 py-0">
                          <AppLink
                            to={programHref}
                            onClick={() => setActiveProgramId(row.program.id, row.program.code)}
                            className="font-semibold text-foreground hover:text-primary hover:underline"
                          >
                            {row.program.name}
                          </AppLink>
                        </TableCell>
                        <TableCell className="max-w-[180px] truncate px-4 py-0 text-[12.5px] text-muted-foreground">
                          {row.program.host}
                        </TableCell>
                        <TableCell className="px-4 py-0 text-[12.5px] text-muted-foreground">
                          {PHASE_SHORT[pIdx]} · {row.program.rmf_step}
                        </TableCell>
                        <TableCell className="num px-4 py-0 text-[12.5px] font-semibold text-foreground">
                          {pct}% ({row.posture.satisfied}/{row.posture.total})
                        </TableCell>
                        <TableCell className="max-w-[220px] truncate px-4 py-0">
                          {row.next_gate ? (
                            <span className="inline-flex items-center gap-2 text-[12.5px] text-foreground">
                              <span className="truncate">{row.next_gate.name}</span>
                              <StatusBadge label={row.next_gate.status} />
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">All gates passed</span>
                          )}
                        </TableCell>
                        <TableCell className="num px-4 py-0 text-right text-[12.5px] font-semibold text-foreground">
                          {row.open_findings + row.open_poam}
                        </TableCell>
                        <TableCell className="px-5 py-0 text-[12.5px] text-muted-foreground">
                          {row.program.owner}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                  {filteredPrograms.length === 0 && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell colSpan={7} className="py-8 text-center text-xs text-muted-foreground">
                        No programs match the current filter.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Mobile program cards */}
            <div className="divide-y divide-border md:hidden">
              {filteredPrograms.map((row) => {
                const pct =
                  row.posture.total > 0
                    ? Math.round((row.posture.satisfied / row.posture.total) * 100)
                    : 0;
                return (
                  <button
                    key={row.program.id}
                    type="button"
                    onClick={() => {
                      setActiveProgramId(row.program.id, row.program.code);
                      navigate("/overview", { programCode: row.program.code });
                    }}
                    className="block w-full cursor-pointer px-4 py-3.5 text-left hover:bg-muted/60"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Badge variant="secondary" className="shrink-0 font-semibold">
                          {row.program.code}
                        </Badge>
                        <span className="truncate text-[13.5px] font-semibold text-foreground">
                          {row.program.name}
                        </span>
                      </div>
                      <span className="num shrink-0 whitespace-nowrap text-[12.5px] font-semibold text-success">
                        {pct}%
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
                      <span>
                        {row.program.acq_phase} · {row.systems_count} systems
                      </span>
                      <span>
                        {row.open_findings} findings · {row.open_poam} POA&amp;M
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>
        </div>

        {/* Right Rail */}
        <div className="min-w-0 space-y-5">
          {/* For you card */}
          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-3.5">
              <CardTitle className="text-[14.5px]">For you</CardTitle>
              <Button variant="link" size="xs" onClick={() => navigate("/review-queue")} className="px-0">
                Queue →
              </Button>
            </CardHeader>
            <div className="divide-y divide-border">
              <button
                type="button"
                onClick={() => navigate("/review-queue")}
                className="flex w-full cursor-pointer items-center justify-between px-5 py-3 text-left transition hover:bg-muted/60"
              >
                <span className="flex items-center gap-2.5 text-[13px] font-medium text-foreground">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-warning" />
                  <span>Reviews waiting on sign-off</span>
                </span>
                <Badge variant="secondary" className="num font-semibold">
                  {metrics.pendingReviews}
                </Badge>
              </button>

              <button
                type="button"
                onClick={() => navigate("/findings")}
                className="flex w-full cursor-pointer items-center justify-between px-5 py-3 text-left transition hover:bg-muted/60"
              >
                <span className="flex items-center gap-2.5 text-[13px] font-medium text-foreground">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-danger" />
                  <span>Critical / High findings</span>
                </span>
                <Badge variant="secondary" className="num font-semibold">
                  {data.critical_findings.length}
                </Badge>
              </button>

              <button
                type="button"
                onClick={() => navigate("/my-work")}
                className="flex w-full cursor-pointer items-center justify-between px-5 py-3 text-left transition hover:bg-muted/60"
              >
                <span className="flex items-center gap-2.5 text-[13px] font-medium text-foreground">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />
                  <span>Assigned workspace tasks</span>
                </span>
                <Badge variant="secondary" className="num font-semibold">
                  {data.my_tasks.length}
                </Badge>
              </button>
            </div>
          </Card>

          {/* What's new & component offers card */}
          <Card className="gap-0 overflow-hidden py-0">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-3.5">
              <CardTitle className="flex items-center gap-1.5 text-[14.5px]">
                <Sparkles className="h-4 w-4 text-primary" />
                <span>What&apos;s new</span>
              </CardTitle>
              <Button variant="link" size="xs" onClick={() => navigate("/event-log")} className="px-0">
                Event log →
              </Button>
            </CardHeader>

            {offeredComponents.length > 0 && (
              <div className="border-b border-border bg-primary-soft/60 px-5 py-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-primary">
                  Component baseline offer
                </div>
                <div className="mt-1 text-[13px] font-semibold text-foreground">
                  {offeredComponents[0].name} v{offeredComponents[0].offered_version}
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Updated package ready for adoption across program baselines.
                </p>
                <Button
                  variant="link"
                  size="xs"
                  onClick={() => navigate("/components")}
                  className="mt-1 px-0"
                >
                  <span>Review in Components</span>
                  <ArrowRight className="h-3 w-3" />
                </Button>
              </div>
            )}

            <div className="divide-y divide-border">
              {data.recent_activity.slice(0, 5).map((a) => (
                <div key={a.id} className="px-5 py-3">
                  <div className="text-[12.5px] font-medium text-foreground">{a.summary}</div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">
                    {a.actor} · {a.created_at.slice(0, 16).replace("T", " ")}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
