import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  AlertCircle,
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
import { RMF_ROLES, SYSTEM_KINDS, toSelectOptions } from "../lib/vocabulary";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { Dialog } from "../components/primitives/Dialog";
import { RecordPageHeader } from "../components/primitives/RecordLayout";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { Select } from "../components/primitives/Select";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { LifecycleGate, ProgramOverview, ProgramRole, SystemRecord } from "../types";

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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "team" | "activity">("overview");
  const [selectedPhase, setSelectedPhase] = useState<string>("EMD");

  // Add system modal
  const [sysOpen, setSysOpen] = useState(false);
  const [sysName, setSysName] = useState("");
  const [sysCode, setSysCode] = useState("");
  const [sysKind, setSysKind] = useState<string>(SYSTEM_KINDS[0]);
  const [sysOwner, setSysOwner] = useState("Ingrid Solberg");
  const [sysDesc, setSysDesc] = useState("");

  // Delete system confirmation
  const [deleteSystemTarget, setDeleteSystemTarget] = useState<SystemRecord | null>(null);
  const [deletingSystem, setDeletingSystem] = useState(false);

  // Assign role form
  const [roleUser, setRoleUser] = useState("Ingrid Solberg");
  const [roleName, setRoleName] = useState<string>("ISSO");
  const [assigningRole, setAssigningRole] = useState(false);

  useEffect(() => {
    if (!activeProgramId) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    Promise.all([
      api.getOverview(activeProgramId),
      api.listGates(activeProgramId),
      api.listProgramRoles(activeProgramId),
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
          const msg = err instanceof Error ? err.message : "Failed to load program overview";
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
  }, [activeProgramId, revision, toast]);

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

  async function confirmDeleteSystem() {
    if (!deleteSystemTarget) return;
    setDeletingSystem(true);
    try {
      await api.deleteSystem(deleteSystemTarget.id);
      if (sysPreview?.id === deleteSystemTarget.id) setSysPreview(null);
      toast(`Removed ${deleteSystemTarget.name}`);
      setDeleteSystemTarget(null);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to remove system", "error");
    } finally {
      setDeletingSystem(false);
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
        <Card className="py-5">
          <CardContent className="space-y-3">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-8 w-80" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
        <Card className="py-5">
          <CardContent className="space-y-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-32 w-full" />
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!overview) {
    return loadError ? (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>Unable to load program overview</AlertTitle>
        <AlertDescription>{loadError}</AlertDescription>
      </Alert>
    ) : (
      <Card className="py-8">
        <CardContent className="text-center text-[13px] text-muted-foreground">
          Select a program to view its RMF overview.
        </CardContent>
      </Card>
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
            <StatusBadge label={`C: ${program.confidentiality}`} tone="info" />
            <StatusBadge label={`I: ${program.integrity}`} tone="info" />
            <StatusBadge label={`A: ${program.availability}`} tone="info" />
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
            <Button variant="outline" size="sm" onClick={() => navigate("/settings")}>
              <Settings className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Configure program</span>
            </Button>
            <Button variant="outline" size="sm" onClick={() => navigate("/documents")}>
              <FileText className="h-3.5 w-3.5 text-muted-foreground" />
              <span>SSP &amp; Docs</span>
            </Button>
            <Button size="sm" onClick={() => navigate("/controls")}>
              <Shield className="h-3.5 w-3.5" />
              <span>Controls ({posture.total})</span>
            </Button>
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
          {/* 5-Phase Horizontal Lifecycle Card */}
          <Card className="gap-4 py-5">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-5">
              <div>
                <CardTitle className="flex items-center gap-1.5 text-[15px]">
                  <Milestone className="h-4 w-4 text-primary" />
                  <span>Lifecycle</span>
                </CardTitle>
                <CardDescription className="mt-0.5 text-xs">
                  5-phase acquisition timeline — click a phase to inspect its RMF gates.
                </CardDescription>
              </div>
              <Button variant="link" size="sm" onClick={() => navigate("/lifecycle")} className="px-0">
                <span>Full lifecycle</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </CardHeader>

            <CardContent className="space-y-4 px-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
                      className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? "border-primary bg-primary-soft/60"
                          : "border-border bg-card hover:border-primary/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`text-[12.5px] font-semibold ${
                            isSelected || isCurrent ? "text-primary" : "text-foreground"
                          }`}
                        >
                          <span className="whitespace-nowrap">{phase.title}</span>
                        </span>
                        {isCurrent && (
                          <Badge
                            variant="secondary"
                            className="bg-info-soft text-[10px] font-semibold text-info"
                          >
                            Current
                          </Badge>
                        )}
                        {isPast && (
                          <Badge
                            variant="secondary"
                            className="bg-success-soft text-[10px] font-semibold text-success"
                          >
                            Done
                          </Badge>
                        )}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {phase.sub}
                      </div>
                      <div className="mt-2.5 flex items-center gap-1.5">
                        {phaseGates.length === 0 ? (
                          <span className="h-2 w-2 rounded-full bg-border" />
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
                                    ? "bg-success"
                                    : review
                                      ? "bg-warning"
                                      : "bg-muted-foreground/40"
                                }`}
                              />
                            );
                          })
                        )}
                        <span className="num ml-auto text-[11px] font-medium text-muted-foreground">
                          {passedCount}/{phaseGates.length}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedPhaseGates.length > 0 && (
                <div className="overflow-hidden rounded-xl border border-border">
                  <div className="divide-y divide-border">
                    {selectedPhaseGates.map((g) => {
                      const isPassed = g.status === "Passed" || g.status === "Approved";
                      return (
                        <div
                          key={g.id}
                          className="flex flex-wrap items-center justify-between gap-3 bg-card px-4 py-2.5 text-[12.5px]"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <Badge variant="secondary" className="shrink-0 font-semibold">
                              {g.code}
                            </Badge>
                            <span className="truncate font-semibold text-foreground">{g.name}</span>
                            <span className="num shrink-0 whitespace-nowrap text-[11.5px] text-muted-foreground">
                              Due {g.due_date}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <StatusBadge label={g.status} />
                            {!isPassed && (
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() => void handlePassGate(g)}
                                className="text-primary hover:bg-primary-soft hover:text-primary"
                              >
                                Approve gate
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* 2-Column Main + Right Rail */}
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
            {/* Left Column */}
            <div className="min-w-0 space-y-5">
              {/* Next Gate Card */}
              <Card className="gap-4 py-5">
                <CardContent className="space-y-4 px-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex min-w-0 items-center gap-4">
                      <div className="relative h-14 w-14 shrink-0">
                        <svg className="h-14 w-14 -rotate-90" viewBox="0 0 56 56">
                          <circle
                            cx="28"
                            cy="28"
                            r="24"
                            className="stroke-muted"
                            strokeWidth="4.5"
                            fill="none"
                          />
                          <circle
                            cx="28"
                            cy="28"
                            r="24"
                            className="stroke-primary"
                            strokeWidth="4.5"
                            strokeLinecap="round"
                            strokeDasharray={circumference}
                            strokeDashoffset={strokeDashoffset}
                            fill="none"
                          />
                        </svg>
                        <span className="num absolute inset-0 flex items-center justify-center text-xs font-bold text-foreground">
                          {gateReadinessPct}%
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Next gate
                        </div>
                        <h2 className="mt-0.5 truncate text-base font-semibold text-foreground">
                          {next_gate
                            ? `${next_gate.code} · ${next_gate.name}`
                            : "All current phase gates passed"}
                        </h2>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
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

                    <Button variant="outline" size="sm" onClick={() => navigate("/lifecycle")}>
                      Gate review →
                    </Button>
                  </div>

                  {nextCriteria.length > 0 && (
                    <div className="divide-y divide-border rounded-xl border border-border">
                      {nextCriteria.map((c, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-[12.5px]"
                        >
                          <span className="flex items-center gap-2 text-foreground">
                            <CheckCircle2
                              className={`h-4 w-4 shrink-0 ${
                                c.done ? "text-success" : "text-muted-foreground/40"
                              }`}
                            />
                            <span>{c.label}</span>
                          </span>
                          <span
                            className={`text-[11px] font-semibold ${
                              c.done ? "text-success" : "text-muted-foreground"
                            }`}
                          >
                            {c.done ? "Met" : "Pending"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Standing Pair: Controls + Needs Attention */}
              <div className="grid gap-5 md:grid-cols-2">
                {/* Controls Posture Card */}
                <Card className="flex flex-col justify-between gap-5 py-5">
                  <CardContent className="flex flex-1 flex-col justify-between space-y-5 px-5">
                    <div>
                      <div className="flex items-center justify-between">
                        <h2 className="text-[15px] font-semibold text-foreground">Controls</h2>
                        <Button
                          variant="link"
                          size="xs"
                          onClick={() => navigate("/controls")}
                          className="px-0"
                        >
                          Register →
                        </Button>
                      </div>
                      <div className="mt-3 flex items-baseline justify-between">
                        <span className="num text-[28px] font-bold tracking-tight text-foreground">
                          {satisfiedPct}%
                        </span>
                        <span className="num text-xs text-muted-foreground">
                          {posture.satisfied} of {posture.total} satisfied
                        </span>
                      </div>
                      <div className="mt-2.5 flex h-2 overflow-hidden rounded-full bg-muted">
                        {posture.total > 0 && (
                          <>
                            <div
                              className="bg-success"
                              style={{ width: `${(posture.satisfied / posture.total) * 100}%` }}
                            />
                            <div
                              className="bg-warning"
                              style={{ width: `${(posture.partial / posture.total) * 100}%` }}
                            />
                            <div
                              className="bg-danger"
                              style={{
                                width: `${(posture.other_than_satisfied / posture.total) * 100}%`,
                              }}
                            />
                          </>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-muted/50">
                      <div className="flex flex-col justify-between px-2.5 py-2.5">
                        <div className="whitespace-nowrap text-[11px] text-muted-foreground">
                          Satisfied
                        </div>
                        <div className="num mt-0.5 text-base font-bold text-success">
                          {posture.satisfied}
                        </div>
                      </div>
                      <div className="flex flex-col justify-between px-2.5 py-2.5">
                        <div className="whitespace-nowrap text-[11px] text-muted-foreground">
                          Partial / Gap
                        </div>
                        <div className="num mt-0.5 text-base font-bold text-warning">
                          {posture.partial + posture.other_than_satisfied}
                        </div>
                      </div>
                      <div className="flex flex-col justify-between px-2.5 py-2.5">
                        <div className="whitespace-nowrap text-[11px] text-muted-foreground">
                          No evidence
                        </div>
                        <div className="num mt-0.5 text-base font-bold text-foreground">
                          {posture.no_evidence}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Needs Attention Card */}
                <Card className="gap-0 overflow-hidden py-0">
                  <CardHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-3.5">
                    <CardTitle className="flex items-center gap-1.5 text-[15px]">
                      <ShieldAlert className="h-4 w-4 text-warning" />
                      <span>Needs attention</span>
                    </CardTitle>
                    <Button
                      variant="link"
                      size="xs"
                      onClick={() => navigate("/authorization")}
                      className="px-0"
                    >
                      Package →
                    </Button>
                  </CardHeader>
                  <div className="divide-y divide-border">
                    {[
                      {
                        label: "Open findings",
                        count: open_findings,
                        route: "/findings",
                        dot: open_findings > 0 ? "bg-danger" : "bg-success",
                      },
                      {
                        label: "Active POA&M items",
                        count: open_poam,
                        route: "/poam",
                        dot: open_poam > 0 ? "bg-warning" : "bg-success",
                      },
                      {
                        label: "Open program risks",
                        count: open_risks,
                        route: "/risks",
                        dot: open_risks > 0 ? "bg-warning" : "bg-success",
                      },
                      {
                        label: "Pending evidence review",
                        count: pending_evidence,
                        route: "/evidence",
                        dot: pending_evidence > 0 ? "bg-primary" : "bg-success",
                      },
                      {
                        label: "Open STIG findings",
                        count: stig_open,
                        route: "/stig",
                        dot: stig_open > 0 ? "bg-danger" : "bg-success",
                      },
                    ].map((row) => (
                      <button
                        key={row.route}
                        type="button"
                        onClick={() => navigate(row.route)}
                        className="flex w-full cursor-pointer items-center justify-between px-5 py-2.5 text-left text-[13px] transition hover:bg-muted/60"
                      >
                        <span className="flex items-center gap-2.5 font-medium text-foreground">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${row.dot}`} />
                          <span>{row.label}</span>
                        </span>
                        <Badge variant="secondary" className="num font-semibold">
                          {row.count}
                        </Badge>
                      </button>
                    ))}
                  </div>
                </Card>
              </div>
            </div>

            {/* Right Rail */}
            <div className="min-w-0 space-y-5">
              {/* Systems Card */}
              <Card className="gap-0 overflow-hidden py-0">
                <CardHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-3.5">
                  <CardTitle className="flex items-center gap-1.5 text-[14.5px]">
                    <Layers className="h-4 w-4 text-primary" />
                    <span>Systems ({systems.length})</span>
                  </CardTitle>
                  <Button variant="link" size="xs" onClick={() => setSysOpen(true)} className="px-0">
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add system</span>
                  </Button>
                </CardHeader>

                {systems.length === 0 ? (
                  <div className="px-5 py-6 text-center text-[12.5px] text-muted-foreground">
                    No subsystems recorded yet. Add the first system to track baselines.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {systems.map((s) => (
                      <div key={s.id} className="flex items-start justify-between gap-2 px-5 py-3">
                        <button
                          type="button"
                          onClick={() => navigate(`/systems/${encodeURIComponent(s.id)}`)}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <div className="flex min-w-0 items-center gap-1.5">
                            <Badge variant="secondary" className="shrink-0 text-[10.5px] font-semibold">
                              {s.code}
                            </Badge>
                            <span className="min-w-0 truncate text-[13px] font-semibold text-foreground hover:text-primary">
                              {s.name}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-[11.5px] text-muted-foreground">
                            {s.kind} · {s.owner}
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center gap-1">
                          <StatusBadge label={s.status} />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            data-preview-btn="true"
                            onClick={() => setSysPreview({ kind: "system", id: s.id })}
                            aria-label={`Preview ${s.name}`}
                            className="rounded-full text-muted-foreground hover:bg-primary-soft hover:text-primary"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => setDeleteSystemTarget(s)}
                            aria-label={`Remove ${s.name}`}
                            className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              {/* Details Card */}
              <Card className="gap-0 overflow-hidden py-0">
                <CardHeader className="border-b border-border px-5 py-3.5">
                  <CardTitle className="flex items-center gap-1.5 text-[14.5px]">
                    <ClipboardCheck className="h-4 w-4 text-primary" />
                    <span>Details</span>
                  </CardTitle>
                </CardHeader>
                <div className="divide-y divide-border text-[12.5px]">
                  <div className="flex items-center justify-between px-5 py-2.5">
                    <span className="text-muted-foreground">Requirements</span>
                    <Button
                      variant="link"
                      size="xs"
                      onClick={() => navigate("/requirements")}
                      className="num px-0 font-semibold"
                    >
                      {requirements_count} allocated
                    </Button>
                  </div>
                  <div className="flex items-center justify-between px-5 py-2.5">
                    <span className="text-muted-foreground">RMF Step</span>
                    <span className="font-semibold text-foreground">{program.rmf_step}</span>
                  </div>
                  <div className="flex items-center justify-between px-5 py-2.5">
                    <span className="text-muted-foreground">Impact triad</span>
                    <span className="font-semibold text-foreground">
                      {program.confidentiality} / {program.integrity} / {program.availability}
                    </span>
                  </div>
                </div>
              </Card>

              {/* Team Snapshot Card */}
              <Card className="gap-0 overflow-hidden py-0">
                <CardHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-3.5">
                  <CardTitle className="flex items-center gap-1.5 text-[14.5px]">
                    <Users className="h-4 w-4 text-primary" />
                    <span>Team ({roles.length})</span>
                  </CardTitle>
                  <Button
                    variant="link"
                    size="xs"
                    onClick={() => setActiveTab("team")}
                    className="px-0"
                  >
                    Manage →
                  </Button>
                </CardHeader>
                <div className="divide-y divide-border">
                  {roles.slice(0, 4).map((r) => (
                    <div
                      key={r.id}
                      className="flex items-center justify-between gap-2 px-5 py-2.5 text-[12.5px]"
                    >
                      <span className="min-w-0 truncate font-medium text-foreground">
                        {r.user_name}
                      </span>
                      <Badge variant="secondary" className="shrink-0 text-[11px] font-semibold">
                        {r.rmf_role}
                      </Badge>
                    </div>
                  ))}
                  {roles.length === 0 && (
                    <div className="px-5 py-4 text-xs text-muted-foreground">
                      No RMF roles assigned yet.
                    </div>
                  )}
                </div>
              </Card>
            </div>
          </div>
        </>
      )}

      {activeTab === "team" && (
        <Card className="gap-4 py-5">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-5">
            <div>
              <CardTitle className="text-[15px]">Program RMF roles</CardTitle>
              <CardDescription className="text-xs">
                Assign ISSO, ISSE, SCA, and Authorizing Official responsibilities for {program.code}.
              </CardDescription>
            </div>
            <Button variant="link" size="sm" onClick={() => navigate("/people")} className="px-0">
              People &amp; DoD 8140 directory →
            </Button>
          </CardHeader>

          <CardContent className="space-y-4 px-5">
            <form
              onSubmit={handleAssignRole}
              className="grid gap-3 rounded-xl border border-border bg-muted/50 p-3.5 sm:grid-cols-[1fr_240px_auto]"
            >
              <Select
                value={roleUser}
                onChange={setRoleUser}
                options={users.map((u) => ({
                  value: u.name,
                  label: `${u.name} · ${u.workspace_role}`,
                }))}
              />
              <Select
                value={roleName}
                onChange={setRoleName}
                options={toSelectOptions(RMF_ROLES)}
              />
              <Button type="submit" size="sm" disabled={assigningRole}>
                {assigningRole ? "Assigning…" : "Assign role"}
              </Button>
            </form>

            <div className="divide-y divide-border rounded-xl border border-border">
              {roles.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold text-foreground">
                      {r.user_name}
                    </div>
                    <div className="text-[11.5px] text-muted-foreground">
                      Assigned {r.assigned_at.slice(0, 10)}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="secondary" className="bg-info-soft font-semibold text-info">
                      {r.rmf_role}
                    </Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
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
                      className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
              {roles.length === 0 && (
                <div className="px-4 py-6 text-center text-xs text-muted-foreground">
                  No RMF roles assigned to {program.code} yet.
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {activeTab === "activity" && (
        <Card className="gap-0 overflow-hidden py-0">
          <CardHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-3.5">
            <CardTitle className="flex items-center gap-1.5 text-[15px]">
              <Activity className="h-4 w-4 text-primary" />
              <span>Program audit trail</span>
            </CardTitle>
            <Button
              variant="link"
              size="xs"
              onClick={() => navigate("/event-log")}
              className="px-0"
            >
              Full event log →
            </Button>
          </CardHeader>
          <div className="divide-y divide-border">
            {recent_activity.map((a) => (
              <div key={a.id} className="px-5 py-3">
                <div className="text-[13px] font-medium text-foreground">{a.summary}</div>
                <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                  {a.actor} · {a.action} · {a.created_at.slice(0, 16).replace("T", " ")}
                </div>
              </div>
            ))}
            {recent_activity.length === 0 && (
              <div className="px-5 py-6 text-center text-xs text-muted-foreground">
                No recent audit events recorded for {program.code}.
              </div>
            )}
          </div>
        </Card>
      )}

      {/* Add system modal */}
      <Dialog
        open={sysOpen}
        onClose={() => setSysOpen(false)}
        title="Add system"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setSysOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="add-sys-form">
              Add system
            </Button>
          </>
        }
      >
        <form id="add-sys-form" onSubmit={addSystem} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sys-name" className="text-xs">System name</Label>
              <Input
                id="sys-name"
                type="text"
                required
                value={sysName}
                onChange={(e) => setSysName(e.target.value)}
                placeholder="Telemetry Gateway"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sys-code" className="text-xs">Code / LRU</Label>
              <Input
                id="sys-code"
                type="text"
                value={sysCode}
                onChange={(e) => setSysCode(e.target.value)}
                placeholder="LRU-021"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Kind</Label>
              <Select
                value={sysKind}
                onChange={setSysKind}
                options={toSelectOptions(SYSTEM_KINDS)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Owner</Label>
              <Select
                value={sysOwner}
                onChange={setSysOwner}
                options={users.map((u) => ({ value: u.name, label: u.name }))}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sys-desc" className="text-xs">Description</Label>
            <Textarea
              id="sys-desc"
              rows={2}
              value={sysDesc}
              onChange={(e) => setSysDesc(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteSystemTarget)}
        title="Remove system from boundary?"
        message={
          deleteSystemTarget
            ? `Remove system "${deleteSystemTarget.name}" (${deleteSystemTarget.code}) from ${program.code}?`
            : ""
        }
        confirmLabel="Remove system"
        tone="danger"
        busy={deletingSystem}
        onConfirm={() => void confirmDeleteSystem()}
        onCancel={() => setDeleteSystemTarget(null)}
      />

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
