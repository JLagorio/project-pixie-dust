import { useEffect, useMemo, useState } from "react";
import {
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
import { StatusBadge } from "../components/primitives/StatusBadge";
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
      api.listComponents().catch(() => [] as ComponentRecord[]),
      api.listReviewQueue().catch(() => [] as ReviewQueueItem[]),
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
        <div className="h-8 w-52 animate-pulse rounded-[10px] bg-[#e3e5e9]" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-[14px] border border-[#e3e5e9] bg-white" />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-[14px] border border-[#e3e5e9] bg-white" />
      </div>
    );
  }

  if (!data) {
    return loadError ? (
      <div className="rounded-[14px] border border-[#f5c2c0] bg-[#ffefec] p-6 text-sm text-[#d33b39]">
        Unable to load workspace data: {loadError}
      </div>
    ) : null;
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Home</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate("/my-work")}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d6dae2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] transition hover:border-[#bcc2cf] hover:bg-[#fafbfc] cursor-pointer"
          >
            <ClipboardCheck className="h-3.5 w-3.5 text-[#0b5cff]" />
            <span>My work ({data.my_tasks.length})</span>
          </button>
          <button
            type="button"
            onClick={() => navigate("/programs/new")}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white transition hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New program</span>
          </button>
        </div>
      </div>

      {/* Quick-launch strip */}
      <div className="rounded-[14px] border border-[#e3e5e9] bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <span className="text-[12.5px] font-semibold text-[#1f2128]">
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
            <button
              key={tool.route}
              type="button"
              onClick={() => navigate(tool.route)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#e3e5e9] bg-[#f8f9fb] px-3 py-1 text-[12px] font-medium text-[#1f2128] transition hover:border-[#0b5cff] hover:bg-[#eef4ff] hover:text-[#0b5cff] cursor-pointer"
            >
              <span>{tool.label}</span>
              <ArrowRight className="h-3 w-3 opacity-70" />
            </button>
          ))}
        </div>
      </div>

      {/* 4 KPI Stat Cards */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <button
          type="button"
          onClick={() => navigate("/portfolio")}
          className="rounded-xl border border-[#d5d9e2] bg-white p-4 text-left transition hover:border-[#b3bac8] cursor-pointer"
        >
          <div className="flex items-center justify-between text-[12px] font-medium text-[#5e6370]">
            <span>Active programs</span>
            <Layers className="h-4 w-4 text-[#0b5cff]" />
          </div>
          <div className="num mt-2 text-[26px] font-bold tracking-[-0.02em] text-[#1f2128]">
            {metrics.totalPrograms}
          </div>
          <div className="mt-1 text-[12px] text-[#6e7380]">
            Across {metrics.totalSystems} accredited systems
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate("/controls")}
          className="rounded-xl border border-[#d5d9e2] bg-white p-4 text-left transition hover:border-[#b3bac8] cursor-pointer"
        >
          <div className="flex items-center justify-between text-[12px] font-medium text-[#5e6370]">
            <span>Controls satisfied</span>
            <CheckCircle2 className="h-4 w-4 text-[#0b9163]" />
          </div>
          <div className="num mt-2 text-[26px] font-bold tracking-[-0.02em] text-[#1f2128]">
            {metrics.pct}%
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#eaedf2]">
            <div className="h-full rounded-full bg-[#109868]" style={{ width: `${metrics.pct}%` }} />
          </div>
          <div className="mt-1.5 text-[11.5px] text-[#6e7380]">
            {metrics.satisfied} of {metrics.controlsTotal} baseline controls
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate("/findings")}
          className="rounded-xl border border-[#d5d9e2] bg-white p-4 text-left transition hover:border-[#b3bac8] cursor-pointer"
        >
          <div className="flex items-center justify-between text-[12px] font-medium text-[#5e6370]">
            <span>Open findings &amp; POA&amp;M</span>
            <ShieldAlert className="h-4 w-4 text-[#c87600]" />
          </div>
          <div className="num mt-2 text-[26px] font-bold tracking-[-0.02em] text-[#1f2128]">
            {metrics.openFindings + metrics.openPoam}
          </div>
          <div className="mt-1 text-[12px] text-[#6e7380]">
            {metrics.openFindings} findings · {metrics.openPoam} POA&amp;M items
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate("/review-queue")}
          className="rounded-xl border border-[#d5d9e2] bg-white p-4 text-left transition hover:border-[#b3bac8] cursor-pointer"
        >
          <div className="flex items-center justify-between text-[12px] font-medium text-[#5e6370]">
            <span>Pending reviews</span>
            <Milestone className="h-4 w-4 text-[#0b5cff]" />
          </div>
          <div className="num mt-2 text-[26px] font-bold tracking-[-0.02em] text-[#1f2128]">
            {metrics.pendingReviews}
          </div>
          <div className="mt-1 text-[12px] text-[#6e7380]">Waiting on ISSE / AO sign-off</div>
        </button>
      </div>

      {/* Main Content + Right Rail */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* Left Column */}
        <div className="min-w-0 space-y-5">
          {/* Gates across programs timeline card */}
          <section className="rounded-[14px] border border-[#e3e5e9] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#1f2128]">
                  Gates across programs
                </h2>
                <p className="mt-0.5 text-[12px] text-[#6e7380]">
                  Upcoming acquisition &amp; RMF milestones plotted relative to today.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("/lifecycle")}
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#0b5cff] hover:underline cursor-pointer"
              >
                <span>Lifecycle</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {gateTimeline ? (
              <div className="mt-5">
                {/* Desktop evenly spaced milestone track with zero label overlap */}
                <div className="hidden md:block rounded-[12px] border border-[#ebedf0] bg-[#fafbfc] p-4">
                  <div className="relative">
                    <div className="grid grid-cols-6 gap-2.5">
                      {gateTimeline.items.map(({ gate, program }, idx) => {
                        const passed = gate.status === "Passed" || gate.status === "Approved";
                        const review =
                          gate.status === "In Review" ||
                          gate.status === "In review" ||
                          gate.status === "Ready";
                        const dotClass = passed
                          ? "bg-[#0b9163] ring-[#e8f8ef]"
                          : review
                            ? "bg-[#c87600] ring-[#fff3df]"
                            : "bg-[#0b5cff] ring-[#e8efff]";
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
                            className="group relative flex flex-col items-start rounded-[10px] border border-[#e3e5e9] bg-white p-2.5 text-left transition hover:border-[#0b5cff] cursor-pointer"
                          >
                            <div className="flex w-full items-center justify-between gap-1.5">
                              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ring-3 ${dotClass}`} />
                              <span className="num whitespace-nowrap text-[11px] font-medium text-[#6e7380]">
                                {gate.due_date.slice(5)}
                              </span>
                            </div>
                            <div className="mt-2 w-full truncate text-[12px] font-semibold text-[#1f2128] group-hover:text-[#0b5cff]">
                              {program?.code ?? ""} · {gate.code}
                            </div>
                            <div className="mt-0.5 w-full truncate text-[11px] text-[#6e7380]">
                              {gate.name}
                            </div>
                            {isTodayBoundary && (
                              <span className="mt-2 shrink-0 whitespace-nowrap rounded-full bg-[#e8efff] px-2 py-0.5 text-[10px] font-semibold text-[#0b5cff]">
                                Next · Today
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Compact list on mobile */}
                <div className="divide-y divide-[#ebedf0] rounded-[12px] border border-[#ebedf0] md:hidden">
                  {gateTimeline.items.slice(0, 5).map(({ gate, program }) => (
                    <button
                      key={gate.id}
                      type="button"
                      onClick={() => {
                        if (program) setActiveProgramId(program.id, program.code);
                        navigate("/lifecycle", { programCode: program?.code });
                      }}
                      className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left hover:bg-[#f6f7f8] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[12.5px] font-semibold text-[#1f2128]">
                          {program?.code ? `${program.code} · ` : ""}
                          {gate.code} · {gate.name}
                        </div>
                        <div className="num text-[11px] text-[#6e7380]">Due {gate.due_date}</div>
                      </div>
                      <StatusBadge label={gate.status} />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-[12px] border border-dashed border-[#e3e5e9] px-4 py-6 text-center text-[13px] text-[#6e7380]">
                No upcoming lifecycle gates scheduled.
              </div>
            )}
          </section>

          {/* Programs Register Table Card */}
          <section className="overflow-hidden rounded-[14px] border border-[#e3e5e9] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ebedf0] px-5 py-4">
              <div>
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[#1f2128]">
                  Programs
                </h2>
                <p className="mt-0.5 text-[12px] text-[#6e7380]">
                  Click any program to open its 5-phase lifecycle and assurance workspace.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "all", label: `All (${data.programs.length})` },
                  { id: "attention", label: "Needs attention" },
                  { id: "healthy", label: "On track" },
                ].map((tab) => {
                  const active = progFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setProgFilter(tab.id as "all" | "attention" | "healthy")}
                      className={`shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[12px] font-medium transition cursor-pointer ${
                        active
                          ? "bg-[#e3e6ea] font-semibold text-[#1f2128]"
                          : "bg-transparent text-[#5e6370] hover:bg-[#f2f3f5] hover:text-[#1f2128]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="border-b border-[#ebedf0] bg-white text-[12px] font-semibold text-[#4a4f5c]">
                  <tr>
                    <th className="h-10 px-5 whitespace-nowrap">Program</th>
                    <th className="h-10 px-4 whitespace-nowrap">Host</th>
                    <th className="h-10 px-4 whitespace-nowrap">Phase</th>
                    <th className="h-10 px-4 whitespace-nowrap">Satisfied</th>
                    <th className="h-10 px-4 whitespace-nowrap">Next gate</th>
                    <th className="h-10 px-4 text-right whitespace-nowrap">Open</th>
                    <th className="h-10 px-5 whitespace-nowrap">Owner</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ebedf0]">
                  {filteredPrograms.map((row) => {
                    const pct =
                      row.posture.total > 0
                        ? Math.round((row.posture.satisfied / row.posture.total) * 100)
                        : 0;
                    const pIdx = phaseIndex(row.program.acq_phase);
                    return (
                      <tr
                        key={row.program.id}
                        onClick={() => {
                          setActiveProgramId(row.program.id, row.program.code);
                          navigate("/overview", { programCode: row.program.code });
                        }}
                        className="h-[40px] cursor-pointer transition hover:bg-[#f6f7f8]"
                      >
                        <td className="h-[40px] px-5 py-0 whitespace-nowrap max-w-[260px] truncate">
                          <span className="font-semibold text-[#1f2128]">{row.program.name}</span>
                        </td>
                        <td className="h-[40px] px-4 py-0 whitespace-nowrap text-[12.5px] text-[#6e7380] max-w-[180px] truncate">
                          {row.program.host}
                        </td>
                        <td className="h-[40px] px-4 py-0 whitespace-nowrap text-[12.5px] text-[#4a4f5c]">
                          {PHASE_SHORT[pIdx]} · {row.program.rmf_step}
                        </td>
                        <td className="num h-[40px] px-4 py-0 whitespace-nowrap text-[12.5px] font-semibold text-[#1f2128]">
                          {pct}% ({row.posture.satisfied}/{row.posture.total})
                        </td>
                        <td className="h-[40px] px-4 py-0 whitespace-nowrap max-w-[220px] truncate">
                          {row.next_gate ? (
                            <span className="inline-flex items-center gap-2 text-[12.5px] text-[#1f2128]">
                              <span className="truncate">{row.next_gate.name}</span>
                              <StatusBadge label={row.next_gate.status} />
                            </span>
                          ) : (
                            <span className="text-[12px] text-[#8c92a0]">All gates passed</span>
                          )}
                        </td>
                        <td className="num h-[40px] px-4 py-0 text-right whitespace-nowrap text-[12.5px] font-semibold text-[#1f2128]">
                          {row.open_findings + row.open_poam}
                        </td>
                        <td className="h-[40px] px-5 py-0 whitespace-nowrap text-[12.5px] text-[#4a4f5c]">
                          {row.program.owner}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile program cards */}
            <div className="divide-y divide-[#ebedf0] md:hidden">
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
                    className="block w-full px-4 py-3.5 text-left hover:bg-[#f6f7f8] cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[11px] font-semibold text-[#4a4f5c]">
                          {row.program.code}
                        </span>
                        <span className="truncate text-[13.5px] font-semibold text-[#1f2128]">
                          {row.program.name}
                        </span>
                      </div>
                      <span className="num shrink-0 whitespace-nowrap text-[12.5px] font-semibold text-[#0b9163]">{pct}%</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-[#6e7380]">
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
          </section>
        </div>

        {/* Right Rail */}
        <div className="min-w-0 space-y-5">
          {/* For you card */}
          <section className="rounded-[14px] border border-[#e3e5e9] bg-white">
            <div className="flex items-center justify-between border-b border-[#ebedf0] px-5 py-3.5">
              <h2 className="text-[14.5px] font-semibold text-[#1f2128]">For you</h2>
              <button
                type="button"
                onClick={() => navigate("/review-queue")}
                className="text-[12px] font-semibold text-[#0b5cff] hover:underline cursor-pointer"
              >
                Queue →
              </button>
            </div>
            <div className="divide-y divide-[#ebedf0]">
              <button
                type="button"
                onClick={() => navigate("/review-queue")}
                className="flex w-full items-center justify-between px-5 py-3 text-left transition hover:bg-[#f6f7f8] cursor-pointer"
              >
                <span className="flex items-center gap-2.5 text-[13px] font-medium text-[#1f2128]">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#c87600]" />
                  <span>Reviews waiting on sign-off</span>
                </span>
                <span className="num shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[11.5px] font-semibold text-[#1f2128]">
                  {metrics.pendingReviews}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigate("/findings")}
                className="flex w-full items-center justify-between px-5 py-3 text-left transition hover:bg-[#f6f7f8] cursor-pointer"
              >
                <span className="flex items-center gap-2.5 text-[13px] font-medium text-[#1f2128]">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#d33b39]" />
                  <span>Critical / High findings</span>
                </span>
                <span className="num shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[11.5px] font-semibold text-[#1f2128]">
                  {data.critical_findings.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigate("/my-work")}
                className="flex w-full items-center justify-between px-5 py-3 text-left transition hover:bg-[#f6f7f8] cursor-pointer"
              >
                <span className="flex items-center gap-2.5 text-[13px] font-medium text-[#1f2128]">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#0b5cff]" />
                  <span>Assigned workspace tasks</span>
                </span>
                <span className="num shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[11.5px] font-semibold text-[#1f2128]">
                  {data.my_tasks.length}
                </span>
              </button>
            </div>
          </section>

          {/* What's new & component offers card */}
          <section className="rounded-[14px] border border-[#e3e5e9] bg-white">
            <div className="flex items-center justify-between border-b border-[#ebedf0] px-5 py-3.5">
              <h2 className="flex items-center gap-1.5 text-[14.5px] font-semibold text-[#1f2128]">
                <Sparkles className="h-4 w-4 text-[#0b5cff]" />
                <span>What&apos;s new</span>
              </h2>
              <button
                type="button"
                onClick={() => navigate("/event-log")}
                className="text-[12px] font-semibold text-[#0b5cff] hover:underline cursor-pointer"
              >
                Event log →
              </button>
            </div>

            {offeredComponents.length > 0 && (
              <div className="border-b border-[#ebedf0] bg-[#fafbff] px-5 py-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#0b5cff]">
                  Component baseline offer
                </div>
                <div className="mt-1 text-[13px] font-semibold text-[#1f2128]">
                  {offeredComponents[0].name} v{offeredComponents[0].offered_version}
                </div>
                <p className="mt-0.5 text-[12px] text-[#5e6370]">
                  Updated package ready for adoption across program baselines.
                </p>
                <button
                  type="button"
                  onClick={() => navigate("/components")}
                  className="mt-2 inline-flex items-center gap-1 text-[12px] font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                >
                  <span>Review in Components</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            )}

            <div className="divide-y divide-[#ebedf0]">
              {data.recent_activity.slice(0, 5).map((a) => (
                <div key={a.id} className="px-5 py-3">
                  <div className="text-[12.5px] font-medium text-[#1f2128]">{a.summary}</div>
                  <div className="mt-0.5 text-[11px] text-[#8c92a0]">
                    {a.actor} · {a.created_at.slice(0, 16).replace("T", " ")}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
