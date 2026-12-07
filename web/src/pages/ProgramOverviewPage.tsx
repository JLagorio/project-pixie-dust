import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileText,
  Layers,
  Milestone,
  Plus,
  Settings,
  Shield,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { Dialog } from "../components/primitives/Dialog";
import { RecordPageHeader } from "../components/primitives/RecordLayout";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import type { LifecycleGate, ProgramOverview, ProgramRole } from "../types";

const LIFECYCLE_PHASES = [
  { key: "MSA", title: "1. MSA", sub: "Material Solution Analysis" },
  { key: "TMRR", title: "2. TMRR", sub: "Tech Maturation & Risk" },
  { key: "EMD", title: "3. EMD", sub: "Eng & Mfg Development" },
  { key: "Production & Deployment", title: "4. P&D", sub: "Production & Deployment" },
  { key: "O&S", title: "5. O&S", sub: "Operations & Support" },
] as const;

function normalizePhaseKey(phase: string): string {
  const norm = phase.toLowerCase();
  if (norm.includes("msa")) return "MSA";
  if (norm.includes("tmrr")) return "TMRR";
  if (norm.includes("emd")) return "EMD";
  if (norm.includes("prod") || norm.includes("p&d")) return "Production & Deployment";
  if (norm.includes("o&s") || norm.includes("ops") || norm.includes("sustain")) return "O&S";
  return "EMD";
}

function parseCriteria(raw: string | undefined): Array<{ label: string; done: boolean }> {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => {
        if (typeof item === "string") return { label: item, done: false };
        return {
          label: String(item.label ?? item.title ?? item.name ?? "Gate criterion"),
          done: Boolean(item.done ?? item.met ?? item.passed ?? false),
        };
      });
    }
  } catch {
    /* ignore malformed json */
  }
  return [];
}

export function ProgramOverviewPage() {
  const { activeProgramId, revision, bump, users, toast, navigate } = useApp();

  const [overview, setOverview] = useState<ProgramOverview | null>(null);
  const [gates, setGates] = useState<LifecycleGate[]>([]);
  const [roles, setRoles] = useState<ProgramRole[]>([]);
  const [sysPreview, setSysPreview] = useState<PreviewTarget | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"overview" | "team" | "activity">("overview");
  const [selectedPhase, setSelectedPhase] = useState<string>("EMD");

  // Add system modal
  const [sysOpen, setSysOpen] = useState(false);
  const [sysName, setSysName] = useState("");
  const [sysCode, setSysCode] = useState("");
  const [sysKind, setSysKind] = useState("Subsystem");
  const [sysOwner, setSysOwner] = useState("Ingrid Solberg");
  const [sysDesc, setSysDesc] = useState("");

  // Assign role form
  const [roleUser, setRoleUser] = useState("Ingrid Solberg");
  const [roleName, setRoleName] = useState("ISSO");
  const [assigningRole, setAssigningRole] = useState(false);

  useEffect(() => {
    if (!activeProgramId) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      api.getOverview(activeProgramId),
      api.listGates(activeProgramId).catch(() => [] as LifecycleGate[]),
      api.listProgramRoles(activeProgramId).catch(() => [] as ProgramRole[]),
    ])
      .then(([ov, gs, rs]) => {
        if (!cancelled) {
          setOverview(ov);
          setGates(gs);
          setRoles(rs);
          setSelectedPhase(normalizePhaseKey(ov.program.acq_phase));
        }
      })
      .catch((err) => {
        if (!cancelled) {
          toast(err instanceof Error ? err.message : "Failed to load program overview", "error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProgramId, revision]);

  useEffect(() => {
    if (users.length > 0 && !users.some((u) => u.name === sysOwner)) {
      setSysOwner(users[0].name);
    }
    if (users.length > 0 && !users.some((u) => u.name === roleUser)) {
      setRoleUser(users[0].name);
    }
  }, [users, sysOwner, roleUser]);

  async function addSystem(e: FormEvent) {
    e.preventDefault();
    if (!activeProgramId || !sysName.trim()) return;
    try {
      await api.createSystem(activeProgramId, {
        name: sysName.trim(),
        code: sysCode.trim() || "SYS-NEW",
        kind: sysKind,
        owner: sysOwner,
        description: sysDesc.trim(),
      });
      setSysOpen(false);
      setSysName("");
      setSysCode("");
      setSysDesc("");
      toast("System added to boundary");
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to add system", "error");
    }
  }

  async function handleAssignRole(e: FormEvent) {
    e.preventDefault();
    if (!activeProgramId) return;
    setAssigningRole(true);
    try {
      await api.assignProgramRole(activeProgramId, { user_name: roleUser, rmf_role: roleName });
      toast(`Assigned ${roleUser} as ${roleName}`);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to assign role", "error");
    } finally {
      setAssigningRole(false);
    }
  }

  async function handlePassGate(gate: LifecycleGate) {
    try {
      await api.decideGate(gate.id, {
        status: "Approved",
        decision_type: "Approved",
        conditions: gate.conditions || "Verified readiness criteria on Program Overview",
      });
      toast(`Gate ${gate.code} approved`);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to update gate", "error");
    }
  }

  const gatesByPhase = useMemo(() => {
    const map = new Map<string, LifecycleGate[]>();
    for (const p of LIFECYCLE_PHASES) map.set(p.key, []);
    for (const g of gates) {
      const key = normalizePhaseKey(g.phase);
      const list = map.get(key) ?? [];
      list.push(g);
      map.set(key, list);
    }
    return map;
  }, [gates]);

  if (loading && !overview) {
    return (
      <div className="space-y-4">
        <div className="h-36 animate-pulse rounded-[14px] border border-[#e3e5e9] bg-white" />
        <div className="h-40 animate-pulse rounded-[14px] border border-[#e3e5e9] bg-white" />
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="rounded-[14px] border border-[#e3e5e9] bg-white p-8 text-center text-[13px] text-[#6e7380]">
        Select a program to view its RMF overview.
      </div>
    );
  }

  const {
    program,
    posture,
    systems,
    next_gate,
    open_findings,
    open_poam,
    open_risks,
    pending_evidence,
    requirements_count,
    stig_open,
    recent_activity,
  } = overview;

  const satisfiedPct = posture.total > 0 ? Math.round((posture.satisfied / posture.total) * 100) : 0;
  const currentPhaseKey = normalizePhaseKey(program.acq_phase);
  const currentPhaseIdx = LIFECYCLE_PHASES.findIndex((p) => p.key === currentPhaseKey);
  const selectedPhaseGates = gatesByPhase.get(selectedPhase) ?? [];
  const nextCriteria = parseCriteria(next_gate?.criteria_json);
  const metCount = nextCriteria.filter((c) => c.done).length;
  const gateReadinessPct =
    nextCriteria.length > 0 ? Math.round((metCount / nextCriteria.length) * 100) : satisfiedPct;

  const circumference = 2 * Math.PI * 24;
  const strokeDashoffset = circumference - (gateReadinessPct / 100) * circumference;

  return (
    <div className="space-y-5">
      <RecordPageHeader
        trail={[{ label: "Portfolio", route: "/portfolio" }]}
        currentTrailLabel={program.code}
        controlCode={program.code}
        title={program.name}
        subtitle={
          program.description ||
          "Defense system RMF accreditation and continuous monitoring workspace."
        }
        badges={
          <>
            <StatusBadge label={program.status} />
            <span className="shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2.5 py-0.5 text-[11px] font-medium text-[#4a4f5c]">
              FIPS {program.confidentiality}/{program.integrity}/{program.availability}
            </span>
          </>
        }
        facts={[
          { label: "Acq phase", value: program.acq_phase },
          { label: "RMF step", value: program.rmf_step },
          { label: "Host", value: program.host },
          { label: "Owner", value: program.owner },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/settings")}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#e3e5e9] bg-white px-3 text-[12px] font-medium text-[#1f2128] hover:bg-[#f2f3f5] cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5 text-[#5e6370]" />
              <span>Configure program</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/documents")}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#e3e5e9] bg-white px-3 text-[12px] font-medium text-[#1f2128] hover:bg-[#f2f3f5] cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-[#5e6370]" />
              <span>SSP &amp; Docs</span>
            </button>
            <button
              type="button"
              onClick={() => navigate("/controls")}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3.5 text-[12px] font-semibold text-white hover:bg-[#094ed6] cursor-pointer"
            >
              <Shield className="h-3.5 w-3.5" />
              <span>Controls ({posture.total})</span>
            </button>
          </div>
        }
        tabs={[
          { key: "overview", label: "Overview" },
          { key: "team", label: "Team", count: roles.length },
          { key: "activity", label: "Activity", count: recent_activity.length },
        ]}
        activeTab={activeTab}
        onTabChange={(k) => setActiveTab(k as "overview" | "team" | "activity")}
      />

      {activeTab === "overview" && (
        <>
          {/* 5-Phase Horizontal Lifecycle .k3o-strip Card */}
          <section className="rounded-[14px] border border-[#e3e5e9] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-1.5 text-[15px] font-semibold text-[#1f2128]">
                  <Milestone className="h-4 w-4 text-[#0b5cff]" />
                  <span>Lifecycle</span>
                </h2>
                <p className="mt-0.5 text-[12px] text-[#6e7380]">
                  5-phase acquisition timeline — click a phase to inspect its RMF gates.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate("/lifecycle")}
                className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#0b5cff] hover:underline cursor-pointer"
              >
                <span>Full lifecycle</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="k3o-strip mt-4">
              {LIFECYCLE_PHASES.map((phase, idx) => {
                const phaseGates = gatesByPhase.get(phase.key) ?? [];
                const isSelected = selectedPhase === phase.key;
                const isCurrent = idx === currentPhaseIdx;
                const isPast = idx < currentPhaseIdx;
                const passedCount = phaseGates.filter(
                  (g) => g.status === "Passed" || g.status === "Approved",
                ).length;

                return (
                  <button
                    key={phase.key}
                    type="button"
                    onClick={() => setSelectedPhase(phase.key)}
                    className={`rounded-[12px] border p-3 text-left transition cursor-pointer ${
                      isSelected
                        ? "border-[#0b5cff] bg-[#f4f8ff]"
                        : "border-[#ebedf0] bg-white hover:border-[#cfd4dc]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[12.5px] font-semibold ${
                          isSelected || isCurrent ? "text-[#0b5cff]" : "text-[#1f2128]"
                        }`}
                      >
                        <span className="whitespace-nowrap">{phase.title}</span>
                      </span>
                      {isCurrent && (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-[#e8efff] px-2 py-0.5 text-[10px] font-semibold text-[#0b5cff]">
                          Current
                        </span>
                      )}
                      {isPast && (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-[#e8f8ef] px-2 py-0.5 text-[10px] font-semibold text-[#0b9163]">
                          Done
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-[#6e7380]">{phase.sub}</div>
                    <div className="k3o-marks mt-2.5 flex items-center gap-1.5">
                      {phaseGates.length === 0 ? (
                        <span className="h-2 w-2 rounded-full bg-[#e3e5e9]" />
                      ) : (
                        phaseGates.map((g) => {
                          const passed = g.status === "Passed" || g.status === "Approved";
                          const review =
                            g.status.toLowerCase() === "in review" || g.status === "Ready";
                          return (
                            <span
                              key={g.id}
                              title={`${g.code} · ${g.status}`}
                              className={`h-2.5 w-2.5 rounded-full ${
                                passed
                                  ? "bg-[#0b9163]"
                                  : review
                                    ? "bg-[#c87600]"
                                    : "bg-[#cfd4dc]"
                              }`}
                            />
                          );
                        })
                      )}
                      <span className="num ml-auto text-[11px] font-medium text-[#6e7380]">
                        {passedCount}/{phaseGates.length}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedPhaseGates.length > 0 && (
              <div className="mt-4 overflow-hidden rounded-[12px] border border-[#ebedf0]">
                <div className="divide-y divide-[#ebedf0]">
                  {selectedPhaseGates.map((g) => {
                    const isPassed = g.status === "Passed" || g.status === "Approved";
                    return (
                      <div
                        key={g.id}
                        className="flex flex-wrap items-center justify-between gap-3 bg-white px-4 py-2.5 text-[12.5px]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[11px] font-semibold text-[#4a4f5c]">
                            {g.code}
                          </span>
                          <span className="truncate font-semibold text-[#1f2128]">{g.name}</span>
                          <span className="num shrink-0 whitespace-nowrap text-[11.5px] text-[#6e7380]">Due {g.due_date}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <StatusBadge label={g.status} />
                          {!isPassed && (
                            <button
                              type="button"
                              onClick={() => handlePassGate(g)}
                              className="shrink-0 whitespace-nowrap rounded-lg border border-[#e3e5e9] bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#0b5cff] hover:bg-[#e8efff] cursor-pointer"
                            >
                              Approve gate
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>

          {/* 2-Column Main + Right Rail */}
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
            {/* Left Column */}
            <div className="min-w-0 space-y-5">
              {/* Next Gate Card */}
              <section className="rounded-[14px] border border-[#e3e5e9] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="relative h-14 w-14 shrink-0">
                      <svg className="h-14 w-14 -rotate-90" viewBox="0 0 56 56">
                        <circle
                          cx="28"
                          cy="28"
                          r="24"
                          stroke="#ebedf0"
                          strokeWidth="4.5"
                          fill="none"
                        />
                        <circle
                          cx="28"
                          cy="28"
                          r="24"
                          stroke="#0b5cff"
                          strokeWidth="4.5"
                          strokeLinecap="round"
                          strokeDasharray={circumference}
                          strokeDashoffset={strokeDashoffset}
                          fill="none"
                        />
                      </svg>
                      <span className="num absolute inset-0 flex items-center justify-center text-[12px] font-bold text-[#1f2128]">
                        {gateReadinessPct}%
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6e7380]">
                        Next gate
                      </div>
                      <h2 className="mt-0.5 truncate text-[16px] font-semibold text-[#1f2128]">
                        {next_gate
                          ? `${next_gate.code} · ${next_gate.name}`
                          : "All current phase gates passed"}
                      </h2>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-[#6e7380]">
                        {next_gate && (
                          <>
                            <span className="num">Due {next_gate.due_date}</span>
                            <span>·</span>
                            <span>Owner {next_gate.owner}</span>
                            <StatusBadge label={next_gate.status} />
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate("/lifecycle")}
                    className="rounded-lg border border-[#e3e5e9] bg-white px-3.5 py-1.5 text-[12px] font-semibold text-[#1f2128] hover:bg-[#f2f3f5] cursor-pointer"
                  >
                    Gate review →
                  </button>
                </div>

                {nextCriteria.length > 0 && (
                  <div className="mt-4 divide-y divide-[#ebedf0] rounded-[12px] border border-[#ebedf0]">
                    {nextCriteria.map((c, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-[12.5px]">
                        <span className="flex items-center gap-2 text-[#1f2128]">
                          <CheckCircle2
                            className={`h-4 w-4 shrink-0 ${
                              c.done ? "text-[#0b9163]" : "text-[#cfd4dc]"
                            }`}
                          />
                          <span>{c.label}</span>
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            c.done ? "text-[#0b9163]" : "text-[#6e7380]"
                          }`}
                        >
                          {c.done ? "Met" : "Pending"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Standing Pair: Controls + Needs Attention */}
              <div className="grid gap-5 md:grid-cols-2">
                {/* Controls Posture Card with .k3-minis */}
                <section className="flex flex-col justify-between rounded-[14px] border border-[#e3e5e9] bg-white p-5">
                  <div>
                    <div className="flex items-center justify-between">
                      <h2 className="text-[15px] font-semibold text-[#1f2128]">Controls</h2>
                      <button
                        type="button"
                        onClick={() => navigate("/controls")}
                        className="text-[12px] font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                      >
                        Register →
                      </button>
                    </div>
                    <div className="mt-3 flex items-baseline justify-between">
                      <span className="num text-[28px] font-bold tracking-[-0.02em] text-[#1f2128]">
                        {satisfiedPct}%
                      </span>
                      <span className="num text-[12px] text-[#6e7380]">
                        {posture.satisfied} of {posture.total} satisfied
                      </span>
                    </div>
                    <div className="mt-2.5 flex h-2 overflow-hidden rounded-full bg-[#ebedf0]">
                      {posture.total > 0 && (
                        <>
                          <div
                            className="bg-[#0b9163]"
                            style={{ width: `${(posture.satisfied / posture.total) * 100}%` }}
                          />
                          <div
                            className="bg-[#f59e0b]"
                            style={{ width: `${(posture.partial / posture.total) * 100}%` }}
                          />
                          <div
                            className="bg-[#d33b39]"
                            style={{
                              width: `${(posture.other_than_satisfied / posture.total) * 100}%`,
                            }}
                          />
                        </>
                      )}
                    </div>
                  </div>

                  <div className="k3-minis mt-5 grid grid-cols-3 divide-x divide-[#ebedf0] rounded-[10px] border border-[#ebedf0] bg-[#fafbfc]">
                    <div className="flex flex-col justify-between px-2.5 py-2.5">
                      <div className="whitespace-nowrap text-[11px] text-[#6e7380]">Satisfied</div>
                      <div className="num mt-0.5 text-[16px] font-bold text-[#0b9163]">
                        {posture.satisfied}
                      </div>
                    </div>
                    <div className="flex flex-col justify-between px-2.5 py-2.5">
                      <div className="whitespace-nowrap text-[11px] text-[#6e7380]">Partial / Gap</div>
                      <div className="num mt-0.5 text-[16px] font-bold text-[#c87600]">
                        {posture.partial + posture.other_than_satisfied}
                      </div>
                    </div>
                    <div className="flex flex-col justify-between px-2.5 py-2.5">
                      <div className="whitespace-nowrap text-[11px] text-[#6e7380]">No evidence</div>
                      <div className="num mt-0.5 text-[16px] font-bold text-[#1f2128]">
                        {posture.no_evidence}
                      </div>
                    </div>
                  </div>
                </section>

                {/* Needs Attention Card */}
                <section className="rounded-[14px] border border-[#e3e5e9] bg-white">
                  <div className="flex items-center justify-between border-b border-[#ebedf0] px-5 py-3.5">
                    <h2 className="flex items-center gap-1.5 text-[15px] font-semibold text-[#1f2128]">
                      <ShieldAlert className="h-4 w-4 text-[#c87600]" />
                      <span>Needs attention</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigate("/authorization")}
                      className="text-[12px] font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                    >
                      Package →
                    </button>
                  </div>
                  <div className="divide-y divide-[#ebedf0]">
                    {[
                      {
                        label: "Open findings",
                        count: open_findings,
                        route: "/findings",
                        dot: open_findings > 0 ? "bg-[#d33b39]" : "bg-[#0b9163]",
                      },
                      {
                        label: "Active POA&M items",
                        count: open_poam,
                        route: "/poam",
                        dot: open_poam > 0 ? "bg-[#c87600]" : "bg-[#0b9163]",
                      },
                      {
                        label: "Open program risks",
                        count: open_risks,
                        route: "/risks",
                        dot: open_risks > 0 ? "bg-[#c87600]" : "bg-[#0b9163]",
                      },
                      {
                        label: "Pending evidence review",
                        count: pending_evidence,
                        route: "/evidence",
                        dot: pending_evidence > 0 ? "bg-[#0b5cff]" : "bg-[#0b9163]",
                      },
                      {
                        label: "Open STIG findings",
                        count: stig_open,
                        route: "/stig",
                        dot: stig_open > 0 ? "bg-[#d33b39]" : "bg-[#0b9163]",
                      },
                    ].map((row) => (
                      <button
                        key={row.route}
                        type="button"
                        onClick={() => navigate(row.route)}
                        className="flex w-full items-center justify-between px-5 py-2.5 text-left text-[13px] transition hover:bg-[#f6f7f8] cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5 font-medium text-[#1f2128]">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${row.dot}`} />
                          <span>{row.label}</span>
                        </span>
                        <span className="num shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#1f2128]">
                          {row.count}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            </div>

            {/* Right Rail */}
            <div className="min-w-0 space-y-5">
              {/* Systems Card */}
              <section className="rounded-[14px] border border-[#e3e5e9] bg-white">
                <div className="flex items-center justify-between border-b border-[#ebedf0] px-5 py-3.5">
                  <h2 className="flex items-center gap-1.5 text-[14.5px] font-semibold text-[#1f2128]">
                    <Layers className="h-4 w-4 text-[#0b5cff]" />
                    <span>Systems ({systems.length})</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSysOpen(true)}
                    className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add system</span>
                  </button>
                </div>

                {systems.length === 0 ? (
                  <div className="px-5 py-6 text-center text-[12.5px] text-[#6e7380]">
                    No subsystems recorded yet. Add the first system to track baselines.
                  </div>
                ) : (
                  <div className="divide-y divide-[#ebedf0]">
                    {systems.map((s) => (
                      <div key={s.id} className="flex items-start justify-between gap-2 px-5 py-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/systems/${encodeURIComponent(s.id)}`)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span className="shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[10.5px] font-semibold text-[#4a4f5c]">
                              {s.code}
                            </span>
                            <span className="min-w-0 truncate text-[13px] font-semibold text-[#1f2128] hover:text-[#0b5cff]">
                              {s.name}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-[11.5px] text-[#6e7380]">
                            {s.kind} · {s.owner}
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <StatusBadge label={s.status} />
                          <button
                            type="button"
                            data-preview-btn="true"
                            onClick={() => setSysPreview({ kind: "system", id: s.id })}
                            aria-label={`Preview ${s.name}`}
                            className="inline-grid h-7 w-7 place-items-center rounded-full text-[#6e7380] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await api.deleteSystem(s.id);
                                toast(`Removed ${s.name}`);
                                bump();
                              } catch (err) {
                                toast(err instanceof Error ? err.message : "Failed to remove system", "error");
                              }
                            }}
                            aria-label={`Remove ${s.name}`}
                            className="rounded-lg p-1 text-[#8c92a0] hover:bg-[#ffefec] hover:text-[#d33b39] cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Details Card */}
              <section className="rounded-[14px] border border-[#e3e5e9] bg-white">
                <div className="border-b border-[#ebedf0] px-5 py-3.5">
                  <h2 className="flex items-center gap-1.5 text-[14.5px] font-semibold text-[#1f2128]">
                    <ClipboardCheck className="h-4 w-4 text-[#0b5cff]" />
                    <span>Details</span>
                  </h2>
                </div>
                <div className="divide-y divide-[#ebedf0] text-[12.5px]">
                  <div className="flex items-center justify-between px-5 py-2.5">
                    <span className="text-[#6e7380]">Requirements</span>
                    <button
                      type="button"
                      onClick={() => navigate("/requirements")}
                      className="num font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                    >
                      {requirements_count} allocated
                    </button>
                  </div>
                  <div className="flex items-center justify-between px-5 py-2.5">
                    <span className="text-[#6e7380]">RMF Step</span>
                    <span className="font-semibold text-[#1f2128]">{program.rmf_step}</span>
                  </div>
                  <div className="flex items-center justify-between px-5 py-2.5">
                    <span className="text-[#6e7380]">Impact triad</span>
                    <span className="font-semibold text-[#1f2128]">
                      {program.confidentiality} / {program.integrity} / {program.availability}
                    </span>
                  </div>
                </div>
              </section>

              {/* Team Snapshot Card */}
              <section className="rounded-[14px] border border-[#e3e5e9] bg-white">
                <div className="flex items-center justify-between border-b border-[#ebedf0] px-5 py-3.5">
                  <h2 className="flex items-center gap-1.5 text-[14.5px] font-semibold text-[#1f2128]">
                    <Users className="h-4 w-4 text-[#0b5cff]" />
                    <span>Team ({roles.length})</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab("team")}
                    className="text-[12px] font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                  >
                    Manage →
                  </button>
                </div>
                <div className="divide-y divide-[#ebedf0]">
                  {roles.slice(0, 4).map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-[12.5px]">
                      <span className="min-w-0 truncate font-medium text-[#1f2128]">{r.user_name}</span>
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[11px] font-semibold text-[#4a4f5c]">
                        {r.rmf_role}
                      </span>
                    </div>
                  ))}
                  {roles.length === 0 && (
                    <div className="px-5 py-4 text-[12px] text-[#6e7380]">
                      No RMF roles assigned yet.
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>
        </>
      )}

      {activeTab === "team" && (
        <section className="rounded-[14px] border border-[#e3e5e9] bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15px] font-semibold text-[#1f2128]">Program RMF roles</h2>
              <p className="text-[12px] text-[#6e7380]">
                Assign ISSO, ISSE, SCA, and Authorizing Official responsibilities for {program.code}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("/people")}
              className="text-[12px] font-semibold text-[#0b5cff] hover:underline cursor-pointer"
            >
              People &amp; DoD 8140 directory →
            </button>
          </div>

          <form
            onSubmit={handleAssignRole}
            className="grid gap-3 rounded-[12px] border border-[#ebedf0] bg-[#fafbfc] p-3.5 sm:grid-cols-[1fr_200px_auto]"
          >
            <Select
              value={roleUser}
              onChange={setRoleUser}
              options={users.map((u) => ({ value: u.name, label: `${u.name} · ${u.workspace_role}` }))}
            />
            <Select
              value={roleName}
              onChange={setRoleName}
              options={[
                { value: "ISSO", label: "ISSO" },
                { value: "ISSE", label: "ISSE" },
                { value: "ISSM", label: "ISSM" },
                { value: "SCA", label: "SCA" },
                { value: "Authorizing Official", label: "Authorizing Official" },
                { value: "Program Manager", label: "Program Manager" },
              ]}
            />
            <button
              type="submit"
              disabled={assigningRole}
              className="shrink-0 whitespace-nowrap rounded-lg bg-[#0b5cff] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#094ed6] disabled:opacity-60 cursor-pointer"
            >
              {assigningRole ? "Assigning…" : "Assign role"}
            </button>
          </form>

          <div className="divide-y divide-[#ebedf0] rounded-[12px] border border-[#ebedf0]">
            {roles.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-[#1f2128]">{r.user_name}</div>
                  <div className="text-[11.5px] text-[#6e7380]">Assigned {r.assigned_at.slice(0, 10)}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-[#e8efff] px-2.5 py-0.5 text-[11.5px] font-semibold text-[#0b5cff]">
                    {r.rmf_role}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.removeProgramRole(r.id);
                        toast(`Removed ${r.user_name}`);
                        bump();
                      } catch (err) {
                        toast(err instanceof Error ? err.message : "Failed to remove role", "error");
                      }
                    }}
                    aria-label={`Remove ${r.user_name}`}
                    className="rounded-lg p-1.5 text-[#8c92a0] hover:bg-[#ffefec] hover:text-[#d33b39] cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeTab === "activity" && (
        <section className="overflow-hidden rounded-[14px] border border-[#e3e5e9] bg-white">
          <div className="flex items-center justify-between border-b border-[#ebedf0] px-5 py-3.5">
            <h2 className="flex items-center gap-1.5 text-[15px] font-semibold text-[#1f2128]">
              <Activity className="h-4 w-4 text-[#0b5cff]" />
              <span>Program audit trail</span>
            </h2>
            <button
              type="button"
              onClick={() => navigate("/event-log")}
              className="text-[12px] font-semibold text-[#0b5cff] hover:underline cursor-pointer"
            >
              Full event log →
            </button>
          </div>
          <div className="divide-y divide-[#ebedf0]">
            {recent_activity.map((a) => (
              <div key={a.id} className="px-5 py-3">
                <div className="text-[13px] font-medium text-[#1f2128]">{a.summary}</div>
                <div className="mt-0.5 text-[11.5px] text-[#6e7380]">
                  {a.actor} · {a.action} · {a.created_at.slice(0, 16).replace("T", " ")}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Add system modal */}
      <Dialog
        open={sysOpen}
        onClose={() => setSysOpen(false)}
        title="Add system"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSysOpen(false)}
              className="rounded-lg border border-[#e3e5e9] bg-white px-4 py-2 text-[12.5px] font-medium text-[#1f2128] hover:bg-[#f2f3f5] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-sys-form"
              className="rounded-lg bg-[#0b5cff] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#094ed6] cursor-pointer"
            >
              Add system
            </button>
          </>
        }
      >
        <form id="add-sys-form" onSubmit={addSystem} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">System name</label>
              <input
                type="text"
                required
                value={sysName}
                onChange={(e) => setSysName(e.target.value)}
                placeholder="Telemetry Gateway"
                className="w-full rounded-[10px] border border-[#e3e5e9] bg-white px-3 py-2 text-[13px] text-[#1f2128] focus:border-[#0b5cff] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">Code / LRU</label>
              <input
                type="text"
                value={sysCode}
                onChange={(e) => setSysCode(e.target.value)}
                placeholder="LRU-021"
                className="w-full rounded-[10px] border border-[#e3e5e9] bg-white px-3 py-2 text-[13px] text-[#1f2128] focus:border-[#0b5cff] focus:outline-none"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">Kind</label>
              <Select
                value={sysKind}
                onChange={setSysKind}
                options={["Subsystem", "Primary Avionics", "Cross-Domain / Maint", "Infrastructure"].map(
                  (v) => ({ value: v, label: v }),
                )}
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">Owner</label>
              <Select
                value={sysOwner}
                onChange={setSysOwner}
                options={users.map((u) => ({ value: u.name, label: u.name }))}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">Description</label>
            <textarea
              rows={2}
              value={sysDesc}
              onChange={(e) => setSysDesc(e.target.value)}
              className="w-full rounded-[10px] border border-[#e3e5e9] bg-white px-3 py-2 text-[13px] text-[#1f2128] focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
        </form>
      </Dialog>

      <RecordPreviewDrawer
        target={sysPreview}
        onClose={() => setSysPreview(null)}
        positionLabel={
          sysPreview
            ? `${systems.findIndex((x) => x.id === sysPreview.id) + 1} of ${systems.length}`
            : undefined
        }
        onPrev={(() => {
          if (!sysPreview) return undefined;
          const idx = systems.findIndex((x) => x.id === sysPreview.id);
          return idx > 0 ? () => setSysPreview({ kind: "system", id: systems[idx - 1].id }) : undefined;
        })()}
        onNext={(() => {
          if (!sysPreview) return undefined;
          const idx = systems.findIndex((x) => x.id === sysPreview.id);
          return idx >= 0 && idx < systems.length - 1
            ? () => setSysPreview({ kind: "system", id: systems[idx + 1].id })
            : undefined;
        })()}
      />
    </div>
  );
}
