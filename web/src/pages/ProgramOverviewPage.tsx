import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Eye,
  FileSpreadsheet,
  History,
  MessageSquare,
  Plus,
  Settings,
  Shield,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { api } from "../api/client";
import { BoundaryArchitectureMap } from "../components/boundary/BoundaryArchitectureMap";
import { SystemDecompositionTree } from "../components/boundary/SystemDecompositionTree";
import { useApp } from "../context/AppContext";
import type { UtilityPaneKey } from "../components/layout/RecordUtilitiesBar";
import { RMF_ROLES, SYSTEM_KINDS, toSelectOptions } from "../lib/vocabulary";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { Dialog } from "../components/primitives/Dialog";
import {
  EditableDate,
  EditableProse,
  EditableSelect,
  EditableText,
} from "../components/primitives/Editable";
import { RecordPageHeader } from "../components/primitives/RecordLayout";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { RowActionsMenu } from "../components/primitives/RowActionsMenu";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "cn";
import type {
  LifecycleGate,
  ProductRecord,
  Program,
  ProgramAdoptionsResp,
  ProgramOverview,
  ProgramRole,
  RecordDetailBundle,
  SystemHubBundle,
  SystemRecord,
} from "../types";

const LIFECYCLE_PHASES = [
  { key: "MSA", title: "1. MSA", sub: "Material Solution Analysis" },
  { key: "TMRR", title: "2. TMRR", sub: "Tech Maturation & Risk" },
  { key: "EMD", title: "3. EMD", sub: "Eng & Mfg Development" },
  { key: "Production & Deployment", title: "4. P&D", sub: "Production & Deployment" },
  { key: "O&S", title: "5. O&S", sub: "Operations & Support" },
] as const;

const CORE_BILLETS = ["AO", "ISSM", "ISSO", "System Owner", "SCA"] as const;

const PROGRAM_STATUSES = ["Active", "In Assessment", "Authorized", "Hold", "Archived"] as const;
const RMF_STEPS = [
  "Prepare",
  "Categorize",
  "Select",
  "Implement",
  "Assess",
  "Authorize",
  "Monitor",
] as const;
const IMPACT_LEVELS = ["Low", "Moderate", "High"] as const;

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

function initialsOf(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "PD"
  );
}

function ProfilePropRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-2.5 text-[12.5px]">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <div className="min-w-0 flex-1 text-right">{children}</div>
    </div>
  );
}

export function ProgramOverviewPage() {
  const {
    activeProgramId,
    setActiveProgramId,
    setActiveRecordBundle,
    setSearchParams,
    revision,
    bump,
    users,
    toast,
    navigate,
  } = useApp();

  const [overview, setOverview] = useState<ProgramOverview | null>(null);
  const [gates, setGates] = useState<LifecycleGate[]>([]);
  const [roles, setRoles] = useState<ProgramRole[]>([]);
  const [adoptionsData, setAdoptionsData] = useState<ProgramAdoptionsResp | null>(null);
  const [systemHub, setSystemHub] = useState<SystemHubBundle | null>(null);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [sysPreview, setSysPreview] = useState<PreviewTarget | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "systems" | "team">("overview");
  const [systemSubView, setSystemSubView] = useState<"tree" | "boundary">("tree");
  const [focusedSystemId, setFocusedSystemId] = useState<string>("all");
  const [selectedPhase, setSelectedPhase] = useState<string>("EMD");

  // Add system modal
  const [sysOpen, setSysOpen] = useState(false);
  const [sysMode, setSysMode] = useState<"product" | "custom">("product");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [seedFromProduct, setSeedFromProduct] = useState(true);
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
      api.getProgramAdoptions(activeProgramId).catch(() => null),
      api.getRecordDetail<Program>("program", activeProgramId).catch(() => null),
      api.getSystemHub(activeProgramId).catch(() => null),
      api.listProducts().catch(() => [] as ProductRecord[]),
    ])
      .then(([ov, gs, rs, adopt, recBundle, hub, prods]) => {
        if (!cancelled) {
          setOverview(ov);
          setGates(gs);
          setRoles(rs);
          setAdoptionsData(adopt);
          setSystemHub(hub);
          setProducts(prods);
          setSelectedPhase(normalizePhaseKey(ov.program.acq_phase));
          const resolvedBundle: RecordDetailBundle<unknown> = recBundle
            ? (recBundle as RecordDetailBundle<unknown>)
            : {
                kind: "program",
                program_id: ov.program.id,
                program_code: ov.program.code,
                record: ov.program,
                controls: [],
                requirements: [],
                evidence: [],
                findings: [],
                poam_items: [],
                risks: [],
                stig_rules: [],
                assessments: [],
                threats: [],
                systems: ov.systems ?? [],
                inventory_assets: [],
                audit_events: ov.recent_activity ?? [],
              };
          setActiveRecordBundle(resolvedBundle);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : "Failed to load program overview";
          setLoadError(msg);
          setActiveRecordBundle(null);
          toast(msg, "error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProgramId, revision, setActiveRecordBundle, toast]);

  useEffect(() => {
    return () => setActiveRecordBundle(null);
  }, [setActiveRecordBundle]);

  useEffect(() => {
    if (users.length > 0 && !users.some((u) => u.name === sysOwner)) {
      setSysOwner(users[0].name);
    }
    if (users.length > 0 && !users.some((u) => u.name === roleUser)) {
      setRoleUser(users[0].name);
    }
  }, [users, sysOwner, roleUser]);

  const openUtilityPane = (pane: UtilityPaneKey) => {
    setSearchParams((prev) => {
      prev.set("panel", pane);
    }, true);
  };

  async function patchProgram(patch: Partial<Program>, label = "Program updated") {
    if (!overview) return;
    try {
      const updated = await api.updateProgram(overview.program.id, patch);
      setOverview((prev) => (prev ? { ...prev, program: updated } : prev));
      if (patch.code) {
        setActiveProgramId(updated.id, updated.code);
      }
      toast(label);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to update program", "error");
    }
  }

  async function addSystem(e: FormEvent) {
    e.preventDefault();
    if (!activeProgramId) return;
    const chosenProduct = products.find((p) => p.id === selectedProductId);
    const finalName =
      sysName.trim() || (sysMode === "product" && chosenProduct ? chosenProduct.name : "");
    if (!finalName) {
      toast("Select a product or enter a system name", "error");
      return;
    }
    try {
      await api.createSystem(activeProgramId, {
        name: finalName,
        code: sysCode.trim() || undefined,
        kind: sysKind,
        owner: sysOwner,
        description: sysDesc.trim(),
        product_id: sysMode === "product" ? selectedProductId || undefined : undefined,
        seed_from_product: sysMode === "product" ? seedFromProduct : false,
        boundary_status: "In Boundary",
      });
      setSysOpen(false);
      setSysName("");
      setSysCode("");
      setSysDesc("");
      toast(
        sysMode === "product" && seedFromProduct
          ? `Added ${finalName} with decomposed subsystems, LRUs & firmware`
          : "System added to boundary",
      );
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

  const userLookup = useMemo(() => new Map(users.map((u) => [u.name, u])), [users]);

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
  } = overview;

  const satisfiedPct = posture.total > 0 ? Math.round((posture.satisfied / posture.total) * 100) : 0;
  const currentPhaseKey = normalizePhaseKey(program.acq_phase);
  const currentPhaseIdx = LIFECYCLE_PHASES.findIndex((p) => p.key === currentPhaseKey);
  const selectedPhaseGates = gatesByPhase.get(selectedPhase) ?? [];
  const nextCriteria = parseCriteria(next_gate?.criteria_json);
  const metCount = nextCriteria.filter((c) => c.done).length;
  const gateReadinessPct =
    nextCriteria.length > 0 ? Math.round((metCount / nextCriteria.length) * 100) : satisfiedPct;

  const ownerOptions = toSelectOptions(
    Array.from(new Set([...(program.owner ? [program.owner] : []), ...users.map((u) => u.name)])),
  );
  const adoptions = adoptionsData?.adoptions ?? [];
  const reuseSummary = adoptionsData?.summary ?? null;

  return (
    <div className="space-y-5">
      <RecordPageHeader
        trail={[{ label: "Home", route: "/home" }]}
        currentTrailLabel={program.code}
        controlCode={program.code}
        title={program.name}
        badges={<StatusBadge label={program.archived ? "Archived" : program.status} />}
        facts={[
          { label: "Phase", value: program.acq_phase },
          { label: "RMF step", value: program.rmf_step },
          {
            label: "Next gate",
            value: next_gate ? `${next_gate.code} · ${next_gate.due_date}` : "All passed",
          },
          { label: "Owner", value: program.owner },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate("/settings")}>
              <Settings className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Baseline &amp; settings</span>
            </Button>
            <Button size="sm" onClick={() => setSysOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              <span>Add system</span>
            </Button>
            <RowActionsMenu
              triggerVariant="header"
              ariaLabel={`Actions for ${program.code}`}
              items={[
                {
                  label: "Open SCTM workbook",
                  icon: <FileSpreadsheet className="h-3.5 w-3.5" />,
                  onClick: () => navigate("/sctm"),
                },
                {
                  label: "Open System Security Plan",
                  icon: <Shield className="h-3.5 w-3.5" />,
                  onClick: () => navigate("/ssp"),
                },
                {
                  label: "Authorization package",
                  icon: <ShieldCheck className="h-3.5 w-3.5" />,
                  onClick: () => navigate("/authorization"),
                },
                {
                  label: "Open comments & notes",
                  icon: <MessageSquare className="h-3.5 w-3.5" />,
                  onClick: () => openUtilityPane("comments"),
                },
                {
                  label: "Open tasks",
                  icon: <ClipboardList className="h-3.5 w-3.5" />,
                  onClick: () => openUtilityPane("tasks"),
                },
                {
                  label: "Open activity history",
                  icon: <History className="h-3.5 w-3.5" />,
                  onClick: () => openUtilityPane("activity"),
                },
              ]}
            />
          </div>
        }
        tabs={[
          { key: "overview", label: "Overview" },
          {
            key: "systems",
            label: "Systems & boundary",
            count:
              overview.system_rollups && overview.system_rollups.length > 0
                ? overview.system_rollups.length
                : systems.filter((s) => !(s.parent_system_id || "").trim()).length || systems.length,
          },
          { key: "team", label: "Team & roles", count: roles.length },
        ]}
        activeTab={activeTab}
        onTabChange={(k) => setActiveTab(k as "overview" | "systems" | "team")}
      />

      {activeTab === "overview" && (
        <>
          {/* Unified Acquisition Lifecycle & Gate Readiness Card */}
          <Card className="gap-4 py-5">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-5">
              <CardTitle className="text-[15px]">
                Acquisition lifecycle &amp; gates
              </CardTitle>
              <div className="flex items-center gap-3">
                {selectedPhase !== currentPhaseKey && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() =>
                      void patchProgram({ acq_phase: selectedPhase }, `Phase set to ${selectedPhase}`)
                    }
                  >
                    Set as current phase
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => navigate("/lifecycle")}
                  className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
                >
                  Full lifecycle →
                </button>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 px-5">
              <div className="grid grid-flow-col auto-cols-[minmax(150px,1fr)] gap-2.5 overflow-x-auto pb-1 lg:grid-flow-row lg:grid-cols-5">
                {LIFECYCLE_PHASES.map((phase, idx) => {
                  const phaseGates = gatesByPhase.get(phase.key) ?? [];
                  const isSelected = selectedPhase === phase.key;
                  const isCurrent = idx === currentPhaseIdx;
                  const passedCount = phaseGates.filter(
                    (g) => g.status === "Passed" || g.status === "Approved",
                  ).length;

                  return (
                    <button
                      key={phase.key}
                      type="button"
                      onClick={() => setSelectedPhase(phase.key)}
                      className={cn(
                        "cursor-pointer rounded-xl border px-3.5 py-2.5 text-left transition",
                        isSelected
                          ? "border-foreground/35 bg-muted/30"
                          : "border-border bg-card hover:bg-muted/20",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="whitespace-nowrap text-[13px] font-semibold text-foreground">
                          {phase.title}
                        </span>
                        <span className="num text-[11.5px] text-muted-foreground">
                          {passedCount}/{phaseGates.length}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground">
                        {isCurrent ? "Current" : idx < currentPhaseIdx ? "Complete" : "Planned"}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Integrated Phase Gates List + Active Next-Gate Readiness Spotlight */}
              <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr]">
                <div className="overflow-hidden rounded-xl border border-border bg-card">
                  <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
                    <span className="text-[12.5px] font-semibold text-foreground">
                      {selectedPhase} gates
                    </span>
                    <span className="num text-[11.5px] text-muted-foreground">
                      {selectedPhaseGates.length} milestone{selectedPhaseGates.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  {selectedPhaseGates.length === 0 ? (
                    <div className="px-4 py-6 text-center text-[12.5px] text-muted-foreground">
                      No gates scheduled for {selectedPhase}.
                    </div>
                  ) : (
                    <div className="divide-y divide-border">
                      {selectedPhaseGates.map((g) => {
                        const isPassed = g.status === "Passed" || g.status === "Approved";
                        return (
                          <div
                            key={g.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-[12.5px]"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="w-10 shrink-0 font-mono text-xs text-muted-foreground">
                                {g.code}
                              </span>
                              <span className="truncate font-medium text-foreground">{g.name}</span>
                              <span className="num shrink-0 whitespace-nowrap text-[11.5px] text-muted-foreground">
                                {g.due_date}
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
                                >
                                  Approve
                                </Button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-border bg-card p-4">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Next decision gate
                        </div>
                        <div className="mt-0.5 truncate text-[14.5px] font-semibold text-foreground">
                          {next_gate
                            ? `${next_gate.code} · ${next_gate.name}`
                            : "All current gates approved"}
                        </div>
                        {next_gate && (
                          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            <span className="num">Due {next_gate.due_date}</span>
                            <span>·</span>
                            <span>{next_gate.owner}</span>
                          </div>
                        )}
                      </div>
                      <span className="num shrink-0 text-xs font-semibold text-muted-foreground">
                        {gateReadinessPct}% ready
                      </span>
                    </div>

                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full rounded-full bg-primary transition-all"
                        style={{ width: `${Math.min(100, Math.max(0, gateReadinessPct))}%` }}
                      />
                    </div>

                    {nextCriteria.length > 0 && (
                      <div className="mt-3 space-y-1.5">
                        {nextCriteria.slice(0, 4).map((c, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-2 text-[12px]"
                          >
                            <span className="flex min-w-0 items-center gap-1.5 text-foreground">
                              <CheckCircle2
                                className={cn(
                                  "h-3.5 w-3.5 shrink-0",
                                  c.done ? "text-success" : "text-muted-foreground/40",
                                )}
                              />
                              <span className="truncate">{c.label}</span>
                            </span>
                            <span
                              className={cn(
                                "shrink-0 text-[11px] font-medium",
                                c.done ? "text-success" : "text-muted-foreground",
                              )}
                            >
                              {c.done ? "Met" : "Pending"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-border pt-2.5">
                    <span className="num text-[11.5px] text-muted-foreground">
                      {nextCriteria.length > 0
                        ? `${metCount} of ${nextCriteria.length} exit criteria met`
                        : "Tracked against control satisfaction"}
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate("/lifecycle")}
                      className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
                    >
                      Gate review →
                    </button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 2-Column Main + Inline-Editable Program Profile Rail */}
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
            {/* Left Column */}
            <div className="min-w-0 space-y-5">
              {/* Assurance Posture + Attention & Remediation */}
              <div className="grid gap-5 md:grid-cols-2">
                <Card className="flex flex-col justify-between gap-4 py-5">
                  <CardContent className="flex flex-1 flex-col justify-between space-y-4 px-5">
                    <div>
                      <div className="flex items-center justify-between">
                        <h2 className="text-[15px] font-semibold text-foreground">
                          Controls readiness
                        </h2>
                        <button
                          type="button"
                          onClick={() => navigate("/controls")}
                          className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
                        >
                          View controls →
                        </button>
                      </div>
                      <div className="mt-3 flex items-baseline justify-between">
                        <span className="num text-[28px] font-bold tracking-tight text-foreground">
                          {satisfiedPct}%
                        </span>
                        <span className="num text-xs text-muted-foreground">
                          {posture.satisfied} of {posture.total} satisfied
                        </span>
                      </div>
                      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-muted">
                        {posture.total > 0 && (
                          <div
                            className="h-full rounded-full bg-success transition-all"
                            style={{ width: `${satisfiedPct}%` }}
                          />
                        )}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-card">
                        <div className="flex flex-col justify-between px-3 py-2.5">
                          <div className="whitespace-nowrap text-[11px] text-muted-foreground">
                            Satisfied
                          </div>
                          <div className="num mt-0.5 text-base font-bold text-foreground">
                            {posture.satisfied}
                          </div>
                        </div>
                        <div className="flex flex-col justify-between px-3 py-2.5">
                          <div className="whitespace-nowrap text-[11px] text-muted-foreground">
                            Partial / Gap
                          </div>
                          <div className="num mt-0.5 text-base font-bold text-foreground">
                            {posture.partial + posture.other_than_satisfied}
                          </div>
                        </div>
                        <div className="flex flex-col justify-between px-3 py-2.5">
                          <div className="whitespace-nowrap text-[11px] text-muted-foreground">
                            No evidence
                          </div>
                          <div className="num mt-0.5 text-base font-bold text-foreground">
                            {posture.no_evidence}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <button
                          type="button"
                          onClick={() => navigate("/sctm")}
                          className="font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
                        >
                          Open SCTM workbook →
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate("/authorization")}
                          className="font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
                        >
                          Authorization →
                        </button>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card className="gap-0 overflow-hidden py-0">
                  <CardHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-3.5">
                    <CardTitle className="text-[15px]">Needs attention</CardTitle>
                    <button
                      type="button"
                      onClick={() => openUtilityPane("issues")}
                      className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
                    >
                      All issues →
                    </button>
                  </CardHeader>
                  <div className="divide-y divide-border">
                    {[
                      { label: "Open findings", count: open_findings, route: "/findings" },
                      { label: "Active POA&M items", count: open_poam, route: "/poam" },
                      { label: "Open program risks", count: open_risks, route: "/risks" },
                      { label: "Pending evidence review", count: pending_evidence, route: "/evidence" },
                      { label: "Open STIG findings", count: stig_open, route: "/stig" },
                    ].map((row) => (
                      <button
                        key={row.route}
                        type="button"
                        onClick={() => navigate(row.route)}
                        className="flex w-full cursor-pointer items-center justify-between px-5 py-2.5 text-left text-[13px] transition hover:bg-muted/30"
                      >
                        <span className="font-medium text-foreground">{row.label}</span>
                        <span
                          className={cn(
                            "num text-[13px] font-semibold",
                            row.count > 0 ? "text-foreground" : "text-muted-foreground",
                          )}
                        >
                          {row.count}
                        </span>
                      </button>
                    ))}
                  </div>
                </Card>
              </div>

              {/* Authorization Boundary Systems Table */}
              <Card className="gap-0 overflow-hidden py-0">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
                  <CardTitle className="text-[15px]">Authorization boundary</CardTitle>
                  <button
                    type="button"
                    onClick={() => {
                      setSystemSubView("tree");
                      setActiveTab("systems");
                    }}
                    className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
                  >
                    View decomposition →
                  </button>
                </CardHeader>

                {overview.system_rollups && overview.system_rollups.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-border bg-muted/30 text-[11.5px] font-medium text-muted-foreground">
                          <th className="py-2 pr-3 pl-5 font-medium">System</th>
                          <th className="px-3 py-2 font-medium">Code</th>
                          <th className="px-3 py-2 text-right font-medium">Subsystems</th>
                          <th className="px-3 py-2 text-right font-medium">LRUs</th>
                          <th className="px-3 py-2 text-right font-medium">Firmware</th>
                          <th className="px-3 py-2 text-right font-medium">CVEs</th>
                          <th className="py-2 pr-5 pl-3 text-right font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {overview.system_rollups.map((r) => (
                          <tr
                            key={r.system_id}
                            onClick={() => {
                              setFocusedSystemId(r.system_id);
                              setSystemSubView("tree");
                              setActiveTab("systems");
                            }}
                            className="cursor-pointer transition-colors hover:bg-muted/25"
                          >
                            <td className="py-2.5 pr-3 pl-5">
                              <span className="text-[13px] font-medium text-foreground">
                                {r.name}
                              </span>
                              {r.product_code && (
                                <span className="ml-2 text-xs text-muted-foreground">
                                  {r.product_code}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground whitespace-nowrap">
                              {r.code}
                            </td>
                            <td className="num px-3 py-2.5 text-right text-xs text-muted-foreground">
                              {r.subsystem_count}
                            </td>
                            <td className="num px-3 py-2.5 text-right text-xs text-muted-foreground">
                              {r.lru_count}
                            </td>
                            <td className="num px-3 py-2.5 text-right text-xs text-muted-foreground">
                              {r.software_count}
                            </td>
                            <td className="num px-3 py-2.5 text-right text-xs whitespace-nowrap">
                              <span
                                className={cn(
                                  r.cve_open_count > 0
                                    ? "font-semibold text-danger"
                                    : "text-muted-foreground",
                                )}
                              >
                                {r.cve_open_count}
                              </span>
                            </td>
                            <td className="py-2.5 pr-5 pl-3 text-right whitespace-nowrap">
                              <StatusBadge label={r.assessment_status || r.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : systems.length === 0 ? (
                  <div className="px-5 py-6 text-center text-[12.5px] text-muted-foreground">
                    No systems recorded yet. Add a system to track boundaries.
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {systems.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-3 px-5 py-3 transition hover:bg-muted/25"
                      >
                        <button
                          type="button"
                          onClick={() => navigate(`/systems/${encodeURIComponent(s.id)}`)}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="font-mono text-xs text-muted-foreground">
                              {s.code}
                            </span>
                            <span className="min-w-0 truncate text-[13px] font-medium text-foreground">
                              {s.name}
                            </span>
                          </div>
                        </button>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <StatusBadge label={s.status} />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            data-preview-btn="true"
                            onClick={() => setSysPreview({ kind: "system", id: s.id })}
                            aria-label={`Preview ${s.name}`}
                            className="rounded-full text-muted-foreground hover:text-foreground"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                          <RowActionsMenu
                            ariaLabel={`Actions for ${s.name}`}
                            items={[
                              {
                                label: "Remove system",
                                icon: <Trash2 className="h-3.5 w-3.5" />,
                                danger: true,
                                onClick: () => setDeleteSystemTarget(s),
                              },
                            ]}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3 text-xs">
                  <span className="text-muted-foreground tabular-nums">
                    {adoptions.length > 0
                      ? `${adoptions.length} adopted product${adoptions.length === 1 ? "" : "s"} & component${adoptions.length === 1 ? "" : "s"}${reuseSummary && reuseSummary.reuse_pct > 0 ? ` · ${reuseSummary.reuse_pct}% inherited` : ""}`
                      : "No adopted products or shared components linked yet."}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate("/reuse")}
                    className="font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
                  >
                    Manage reuse →
                  </button>
                </div>
              </Card>

              {/* Inline-Editable Mission & Description Card */}
              <Card className="gap-3 py-4">
                <CardHeader className="px-5">
                  <CardTitle className="text-[14.5px]">Mission &amp; boundary summary</CardTitle>
                </CardHeader>
                <CardContent className="px-5">
                  <EditableProse
                    value={program.description || ""}
                    placeholder="Add mission description, operational environment, and boundary scope…"
                    ariaLabel="Program description"
                    rows={3}
                    onSave={(next) => patchProgram({ description: next }, "Summary updated")}
                  />
                </CardContent>
              </Card>
            </div>

            {/* Right Column: Inline-Editable Program Profile */}
            <div className="min-w-0 space-y-5">
              <Card className="gap-0 overflow-hidden py-0">
                <CardHeader className="flex flex-row items-center justify-between border-b border-border px-5 py-3.5">
                  <CardTitle className="text-[14.5px]">Program profile</CardTitle>
                  <Button
                    variant="link"
                    size="xs"
                    onClick={() => navigate("/settings")}
                    className="px-0"
                  >
                    Baseline →
                  </Button>
                </CardHeader>
                <div className="divide-y divide-border">
                  <ProfilePropRow label="Status">
                    <EditableSelect
                      ariaLabel="Program status"
                      value={program.status}
                      options={toSelectOptions(PROGRAM_STATUSES)}
                      renderValue={(sel) => <StatusBadge label={sel?.label || program.status} />}
                      onSave={(next) => patchProgram({ status: next }, "Status updated")}
                    />
                  </ProfilePropRow>
                  <ProfilePropRow label="Business line">
                    <EditableText
                      ariaLabel="Business line"
                      value={program.business_line || ""}
                      placeholder="Add line…"
                      onSave={(next) =>
                        patchProgram({ business_line: next }, "Business line updated")
                      }
                    />
                  </ProfilePropRow>
                  <ProfilePropRow label="Phase">
                    <EditableSelect
                      ariaLabel="Acquisition phase"
                      value={program.acq_phase}
                      options={LIFECYCLE_PHASES.map((p) => ({ value: p.key, label: p.key }))}
                      onSave={(next) => patchProgram({ acq_phase: next }, "Phase updated")}
                    />
                  </ProfilePropRow>
                  <ProfilePropRow label="RMF step">
                    <EditableSelect
                      ariaLabel="RMF step"
                      value={program.rmf_step}
                      options={toSelectOptions(RMF_STEPS)}
                      onSave={(next) => patchProgram({ rmf_step: next }, "RMF step updated")}
                    />
                  </ProfilePropRow>
                  <ProfilePropRow label="Host / enclave">
                    <EditableText
                      ariaLabel="Host enclave"
                      value={program.host}
                      onSave={(next) => patchProgram({ host: next }, "Host updated")}
                    />
                  </ProfilePropRow>
                  <ProfilePropRow label="Owner">
                    <EditableSelect
                      ariaLabel="Program owner"
                      value={program.owner}
                      options={ownerOptions}
                      onSave={(next) => patchProgram({ owner: next }, "Owner updated")}
                    />
                  </ProfilePropRow>
                  <ProfilePropRow label="Sponsor">
                    <EditableText
                      ariaLabel="Executive sponsor"
                      value={program.sponsor || ""}
                      placeholder="Add sponsor…"
                      onSave={(next) => patchProgram({ sponsor: next }, "Sponsor updated")}
                    />
                  </ProfilePropRow>
                  <ProfilePropRow label="Start date">
                    <EditableDate
                      ariaLabel="Start date"
                      value={program.start_date || ""}
                      onSave={(next) => patchProgram({ start_date: next }, "Start date updated")}
                    />
                  </ProfilePropRow>
                  <ProfilePropRow label="Target ATO">
                    <EditableDate
                      ariaLabel="Target ATO date"
                      value={program.target_date || ""}
                      onSave={(next) => patchProgram({ target_date: next }, "Target ATO updated")}
                    />
                  </ProfilePropRow>
                  <div className="px-5 py-3">
                    <div className="mb-2 text-[11.5px] font-medium text-muted-foreground">
                      FIPS-199 categorization (C / I / A)
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <div className="mb-0.5 text-[10.5px] text-muted-foreground">Conf</div>
                        <EditableSelect
                          ariaLabel="Confidentiality"
                          value={program.confidentiality}
                          options={toSelectOptions(IMPACT_LEVELS)}
                          onSave={(next) =>
                            patchProgram({ confidentiality: next }, "Confidentiality updated")
                          }
                        />
                      </div>
                      <div>
                        <div className="mb-0.5 text-[10.5px] text-muted-foreground">Integ</div>
                        <EditableSelect
                          ariaLabel="Integrity"
                          value={program.integrity}
                          options={toSelectOptions(IMPACT_LEVELS)}
                          onSave={(next) => patchProgram({ integrity: next }, "Integrity updated")}
                        />
                      </div>
                      <div>
                        <div className="mb-0.5 text-[10.5px] text-muted-foreground">Avail</div>
                        <EditableSelect
                          ariaLabel="Availability"
                          value={program.availability}
                          options={toSelectOptions(IMPACT_LEVELS)}
                          onSave={(next) =>
                            patchProgram({ availability: next }, "Availability updated")
                          }
                        />
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between px-5 py-2.5 text-[12.5px]">
                    <span className="text-muted-foreground">Requirements</span>
                    <Button
                      variant="link"
                      size="xs"
                      onClick={() => navigate("/requirements")}
                      className="num px-0 font-semibold"
                    >
                      {requirements_count} allocated →
                    </Button>
                  </div>
                </div>
              </Card>
            </div>
          </div>
        </>
      )}

      {activeTab === "systems" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-lg bg-muted/60 p-0.5">
              <button
                type="button"
                onClick={() => setSystemSubView("tree")}
                className={cn(
                  "rounded-md px-3 py-1 text-xs transition-colors",
                  systemSubView === "tree"
                    ? "bg-card font-medium text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Decomposition
              </button>
              <button
                type="button"
                onClick={() => setSystemSubView("boundary")}
                className={cn(
                  "rounded-md px-3 py-1 text-xs transition-colors",
                  systemSubView === "boundary"
                    ? "bg-card font-medium text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Boundary map
              </button>
            </div>
            <button
              type="button"
              onClick={() => navigate("/system")}
              className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
            >
              System hub →
            </button>
          </div>

          {systemSubView === "tree" ? (
            <SystemDecompositionTree
              programId={activeProgramId}
              systems={systemHub?.systems ?? systems}
              assets={systemHub?.assets ?? []}
              softwareArtifacts={systemHub?.software_artifacts ?? []}
              systemRollups={overview.system_rollups ?? systemHub?.system_rollups ?? []}
              products={products}
              initialSystemFilter={focusedSystemId}
              embedded
              onRefresh={bump}
            />
          ) : (
            <BoundaryArchitectureMap
              programName={program.name}
              programCode={program.code}
              systems={systemHub?.systems ?? systems}
              assets={systemHub?.assets ?? []}
              softwareArtifacts={systemHub?.software_artifacts ?? []}
              systemRollups={overview.system_rollups ?? systemHub?.system_rollups ?? []}
              interconnections={systemHub?.interconnections ?? []}
              ppsm={systemHub?.ppsm ?? []}
              providers={systemHub?.providers ?? []}
              itcsc={systemHub?.itcsc ?? []}
              onScaApprove={async () => {
                try {
                  await api.reviewBoundary(activeProgramId);
                  toast("Boundary reviewed and marked SCA Approved", "success");
                  bump();
                } catch (err) {
                  toast(err instanceof Error ? err.message : "Failed to approve boundary", "error");
                }
              }}
              onSelectSystem={(sid) => {
                setFocusedSystemId(sid);
                setSystemSubView("tree");
              }}
            />
          )}
        </div>
      )}

      {activeTab === "team" && (
        <div className="space-y-5">
          {/* Core Billet Coverage Strip */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {CORE_BILLETS.map((billet) => {
              const holders = roles.filter(
                (r) => r.rmf_role.toLowerCase() === billet.toLowerCase(),
              );
              return (
                <div
                  key={billet}
                  className={cn(
                    "flex flex-col justify-between rounded-xl border bg-card p-3.5",
                    holders.length > 0 ? "border-info-border/70" : "border-dashed border-border",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-primary">{billet}</span>
                    {holders.length > 0 ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRoleName(billet)}
                        className="cursor-pointer rounded-full border border-border px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground hover:border-info-border hover:bg-primary-soft hover:text-primary"
                      >
                        + Select
                      </button>
                    )}
                  </div>
                  <div className="mt-2 truncate text-[12.5px] font-medium text-foreground">
                    {holders.length > 0
                      ? holders.map((h) => h.user_name).join(", ")
                      : "Unassigned"}
                  </div>
                </div>
              );
            })}
          </div>

          <Card className="gap-4 py-5">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 px-5">
              <CardTitle className="flex items-center gap-2 text-[15px]">
                <Users className="h-4 w-4 text-primary" />
                <span>Program RMF roles ({roles.length})</span>
              </CardTitle>
              <Button variant="link" size="sm" onClick={() => navigate("/people")} className="px-0">
                People &amp; DoD 8140 directory →
              </Button>
            </CardHeader>

            <CardContent className="space-y-4 px-5">
              <form
                onSubmit={handleAssignRole}
                className="grid gap-3 rounded-xl border border-border bg-card p-3.5 sm:grid-cols-[1fr_240px_auto]"
              >
                <Select
                  value={roleUser}
                  onChange={setRoleUser}
                  options={users.map((u) => ({
                    value: u.name,
                    label: `${u.name} · ${u.dod_8140_role || u.workspace_role}`,
                  }))}
                />
                <Select
                  value={roleName}
                  onChange={setRoleName}
                  options={toSelectOptions(RMF_ROLES)}
                />
                <Button type="submit" size="sm" disabled={assigningRole}>
                  <Plus className="h-3.5 w-3.5" />
                  <span>{assigningRole ? "Assigning…" : "Assign role"}</span>
                </Button>
              </form>

              <div className="divide-y divide-border rounded-xl border border-border bg-card">
                {roles.map((r) => {
                  const userMeta = userLookup.get(r.user_name);
                  return (
                    <div key={r.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar size="sm" className="h-8 w-8">
                          <AvatarFallback className="bg-primary-soft text-[11px] font-bold text-primary">
                            {initialsOf(r.user_name)}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="truncate text-[13px] font-semibold text-foreground">
                            {r.user_name}
                          </div>
                          <div className="truncate text-[11.5px] text-muted-foreground">
                            {userMeta
                              ? `${userMeta.title || userMeta.workspace_role}${userMeta.dod_8140_role ? ` · ${userMeta.dod_8140_role}` : ""}`
                              : "Assigned role holder"}{" "}
                            · Assigned {r.assigned_at.slice(0, 10)}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge
                          variant="secondary"
                          className="rounded-full border border-info-border/70 bg-primary-soft px-2.5 py-0.5 font-semibold text-primary"
                        >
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
                              toast(
                                err instanceof Error ? err.message : "Failed to remove role",
                                "error",
                              );
                            }
                          }}
                          aria-label={`Remove ${r.user_name}`}
                          className="rounded-full text-muted-foreground hover:bg-danger-soft hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
                {roles.length === 0 && (
                  <div className="px-4 py-6 text-center text-xs text-muted-foreground">
                    No RMF roles assigned to {program.code} yet.
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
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
          <div className="inline-flex rounded-full border border-border bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => setSysMode("product")}
              className={cn(
                "rounded-full px-3.5 py-1 text-[12px] font-medium transition-colors",
                sysMode === "product"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              From Product Library
            </button>
            <button
              type="button"
              onClick={() => setSysMode("custom")}
              className={cn(
                "rounded-full px-3.5 py-1 text-[12px] font-medium transition-colors",
                sysMode === "custom"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Custom System
            </button>
          </div>

          {sysMode === "product" && (
            <div className="space-y-2.5 rounded-xl border border-info-border bg-primary-soft/20 p-3">
              <div className="space-y-1">
                <Label className="text-xs">Product template</Label>
                <Select
                  value={selectedProductId}
                  onChange={(val) => {
                    setSelectedProductId(val);
                    const prod = products.find((p) => p.id === val);
                    if (prod && !sysName) setSysName(prod.name);
                  }}
                  options={products.map((p) => ({
                    value: p.id,
                    label: `${p.code} · ${p.name}`,
                    hint: p.business_line,
                  }))}
                  placeholder="Select a product…"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-[12px] text-foreground">
                <input
                  type="checkbox"
                  checked={seedFromProduct}
                  onChange={(e) => setSeedFromProduct(e.target.checked)}
                  className="h-4 w-4 rounded border-border text-primary"
                />
                <span>Auto-decompose subsystems, LRUs &amp; firmware</span>
              </label>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sys-name" className="text-xs">
                System name
              </Label>
              <Input
                id="sys-name"
                type="text"
                required={sysMode === "custom" || !selectedProductId}
                value={sysName}
                onChange={(e) => setSysName(e.target.value)}
                placeholder="Airborne Avionics Suite"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sys-code" className="text-xs">
                System code (optional)
              </Label>
              <Input
                id="sys-code"
                type="text"
                value={sysCode}
                onChange={(e) => setSysCode(e.target.value)}
                placeholder="Auto-generated if blank"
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
            <Label htmlFor="sys-desc" className="text-xs">
              Description
            </Label>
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
