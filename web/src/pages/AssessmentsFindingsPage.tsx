import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, AlertTriangle, PauseCircle, Play, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { cn } from "cn";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { Assessment, ConMonCheck, CyberTeCampaign, Finding, SystemRecord } from "../types";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import { LineTabs } from "../components/primitives/LineTabs";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { RowActionsMenu } from "../components/primitives/RowActionsMenu";
import { Select } from "../components/primitives/Select";
import { DueDate, formatShortDate, StatusBadge } from "../components/primitives/StatusBadge";
import {
  DonutSummaryCard,
  OwnerCell,
  ProgressSummaryCard,
} from "../components/primitives/Visualizations";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  FINDING_KINDS,
  FINDING_SEVERITIES,
  FINDING_STATUSES,
  toSelectOptions,
} from "../lib/vocabulary";

type AsmtTab = "findings" | "assessments" | "cyber-te" | "conmon";

const DEFAULT_CSA_CHECKED: Record<string, boolean> = {
  "CSA-1": true,
  "CSA-2": true,
  "CSA-3": true,
  "CSA-4": false,
  "CSA-5": true,
  "CSA-6": false,
  "CSA-7": false,
  "CSA-8": false,
  "CSA-9": false,
  "CSA-10": false,
};

export function AssessmentsFindingsPage({
  initialTab = "findings",
}: {
  initialTab?: AsmtTab;
}) {
  const { activeProgramId, activeProgram, actor, users, toast, bump, revision, navigate } = useApp();
  const [tab, setTab] = useState<AsmtTab>(initialTab);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [systems, setSystems] = useState<SystemRecord[]>([]);
  const [systemFilter, setSystemFilter] = useState<string>("all");
  const [cyberTe, setCyberTe] = useState<CyberTeCampaign[]>([]);
  const [conmon, setConmon] = useState<ConMonCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [findingFilters, setFindingFilters] = useState<Record<string, string>>({});

  const [newFndOpen, setNewFndOpen] = useState(false);
  const [fTitle, setFTitle] = useState("");
  const [fKind, setFKind] = useState<string>(FINDING_KINDS[0]);
  const [fSev, setFSev] = useState<string>("High");
  const [fCtl, setFCtl] = useState("SI-2");
  const [fAsset, setFAsset] = useState("Mission Computer (LRU-001)");
  const [fOwner, setFOwner] = useState(actor);
  const [fDue, setFDue] = useState("");
  const [fDesc, setFDesc] = useState("");
  const [fAssessmentId, setFAssessmentId] = useState("");
  const [fSystemId, setFSystemId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Finding | null>(null);
  const [conmonModal, setConmonModal] = useState<ConMonCheck | null>(null);
  const [conmonResult, setConmonResult] = useState<"Pass" | "Fail">("Pass");
  const [conmonRuns, setConmonRuns] = useState<
    Array<{
      id: string;
      check_id: string;
      check_code: string;
      check_title: string;
      run_date: string;
      result: string;
      summary: string;
      recorded_by: string;
    }>
  >([]);
  const [deactivateTarget, setDeactivateTarget] = useState<Finding | null>(null);
  const [deactReason, setDeactReason] = useState("");
  const [reactivateOn, setReactivateOn] = useState("");
  const [csaChecked, setCsaChecked] = useState<Record<string, boolean>>(DEFAULT_CSA_CHECKED);

  const [newAsmtOpen, setNewAsmtOpen] = useState(false);
  const [aTitle, setATitle] = useState("");
  const [aKind, setAKind] = useState("SCA Assessment");
  const [aLead, setALead] = useState("D. Okafor");
  const [aStart, setAStart] = useState("");
  const [aEnd, setAEnd] = useState("");
  const [aSystemIds, setASystemIds] = useState<string[]>([]);

  // Add ConMon Check dialog state
  const [newConmonOpen, setNewConmonOpen] = useState(false);
  const [cmCode, setCmCode] = useState("");
  const [cmTitle, setCmTitle] = useState("");
  const [cmFreq, setCmFreq] = useState("Monthly");
  const [cmCtl, setCmCtl] = useState("CA-7");
  const [cmSource, setCmSource] = useState("ACAS / Tenable");
  const [cmNextDue, setCmNextDue] = useState("");
  const [cmBusy, setCmBusy] = useState(false);

  // Add Cyber T&E Campaign dialog state
  const [newCteOpen, setNewCteOpen] = useState(false);
  const [cteCode, setCteCode] = useState("");
  const [ctePhase, setCtePhase] = useState("Phase 4 · Adv DT&E");
  const [cteType, setCteType] = useState("Adversarial Cyber DT&E");
  const [cteTitle, setCteTitle] = useState("");
  const [cteLead, setCteLead] = useState(actor);
  const [cteWindow, setCteWindow] = useState("");
  const [cteSummary, setCteSummary] = useState("");
  const [cteBusy, setCteBusy] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void Promise.all([
      api.listAssessments(activeProgramId),
      api.listFindings(activeProgramId),
      api.listSystems(activeProgramId).catch(() => [] as SystemRecord[]),
      api.listCyberTe(activeProgramId),
      api.listConMon(activeProgramId),
      api.listConMonRuns(activeProgramId),
      api.getPref<Record<string, boolean>>(`csa_${activeProgramId}`).catch(() => ({ value: null })),
    ])
      .then(([a, f, sysList, cte, cm, runs, csaPref]) => {
        if (cancelled) return;
        setAssessments(a);
        setFindings(f);
        setSystems(sysList);
        setCyberTe(cte);
        setConmon(cm);
        setConmonRuns(runs);
        if (csaPref?.value && typeof csaPref.value === "object") {
          setCsaChecked({ ...DEFAULT_CSA_CHECKED, ...csaPref.value });
        } else {
          setCsaChecked(DEFAULT_CSA_CHECKED);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error ? err.message : "Failed to load assessments & findings",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProgramId, revision]);

  const handleToggleCsa = async (id: string) => {
    const next = { ...csaChecked, [id]: !csaChecked[id] };
    setCsaChecked(next);
    try {
      await api.setPref(`csa_${activeProgramId}`, next);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save CSA verification state", "error");
    }
  };

  const handleCreateFinding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fTitle.trim()) return;
    try {
      await api.createFinding(activeProgramId, {
        title: fTitle.trim(),
        kind: fKind,
        severity: fSev,
        control_code: fCtl.trim(),
        asset: fAsset.trim(),
        owner: fOwner,
        due_date: fDue,
        description: fDesc.trim(),
        assessment_id: fAssessmentId || undefined,
        system_id: fSystemId || undefined,
      });
      setNewFndOpen(false);
      setFTitle("");
      setFDesc("");
      setFSystemId("");
      toast("Finding recorded");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleCreateAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aTitle.trim()) return;
    try {
      await api.createAssessment(activeProgramId, {
        title: aTitle.trim(),
        kind: aKind,
        lead_assessor: aLead,
        window_start: aStart,
        window_end: aEnd,
        system_ids: aSystemIds.length > 0 ? aSystemIds : undefined,
      });
      setNewAsmtOpen(false);
      setATitle("");
      toast("Assessment campaign scheduled");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleCreateConMon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmTitle.trim()) return;
    setCmBusy(true);
    try {
      const created = await api.createConMon(activeProgramId, {
        code: cmCode.trim() || undefined,
        title: cmTitle.trim(),
        frequency: cmFreq,
        control_code: cmCtl.trim() || "CA-7",
        automation_source: cmSource.trim() || "Manual",
        next_due: cmNextDue || undefined,
        owner: actor,
      });
      setNewConmonOpen(false);
      setCmCode("");
      setCmTitle("");
      setCmNextDue("");
      toast(`Added ConMon check ${created.code}`);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to create ConMon check", "error");
    } finally {
      setCmBusy(false);
    }
  };

  const handleCreateCyberTe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cteTitle.trim()) return;
    setCteBusy(true);
    try {
      const created = await api.createCyberTe(activeProgramId, {
        code: cteCode.trim() || undefined,
        phase: ctePhase,
        event_type: cteType,
        title: cteTitle.trim(),
        lead: cteLead,
        window: cteWindow.trim() || "TBD",
        summary: cteSummary.trim(),
      });
      setNewCteOpen(false);
      setCteCode("");
      setCteTitle("");
      setCteWindow("");
      setCteSummary("");
      toast(`Added Cyber T&E campaign ${created.code}`);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to create Cyber T&E campaign", "error");
    } finally {
      setCteBusy(false);
    }
  };

  const rootSystems = useMemo(() => {
    const roots = systems.filter((s) => !(s.parent_system_id || "").trim());
    return roots.length > 0 ? roots : systems;
  }, [systems]);

  const systemById = useMemo(() => {
    const map = new Map<string, SystemRecord>();
    for (const s of systems) map.set(s.id, s);
    return map;
  }, [systems]);

  const scopedAssessments = useMemo(() => {
    if (systemFilter === "all") return assessments;
    return assessments.filter((a) =>
      (a.target_systems ?? []).some((ts) => ts.system_id === systemFilter),
    );
  }, [assessments, systemFilter]);

  const scopedFindings = useMemo(() => {
    if (systemFilter === "all") return findings;
    return findings.filter((f) => f.system_id === systemFilter);
  }, [findings, systemFilter]);

  const fColumns: ColumnDef<Finding>[] = [
    {
      key: "title",
      header: "Finding",
      sortValue: (f) => f.title,
      className: "max-w-[220px]",
      render: (f) => <span className="font-medium text-foreground">{f.title}</span>,
    },
    {
      key: "kind",
      header: "Kind",
      nowrap: true,
      defaultHidden: true,
      sortValue: (f) => f.kind,
      className: "max-w-[140px]",
      render: (f) => <span className="text-[12.5px] text-muted-foreground">{f.kind}</span>,
    },
    {
      key: "asset",
      header: "System & Asset",
      nowrap: true,
      sortValue: (f) => f.asset,
      className: "max-w-[185px]",
      render: (f) => {
        const sys = f.system_id ? systemById.get(f.system_id) : undefined;
        return (
          <div className="flex items-center gap-1.5 truncate">
            {sys && (
              <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground">
                {sys.code}
              </span>
            )}
            <span className="truncate text-[12.5px] text-muted-foreground">{f.asset}</span>
          </div>
        );
      },
    },
    {
      key: "severity",
      header: "Severity",
      nowrap: true,
      sortValue: (f) => f.severity,
      render: (f) => <StatusBadge label={f.severity} variant="dot" />,
    },
    {
      key: "ctl",
      header: "Control",
      nowrap: true,
      sortValue: (f) => f.control_code,
      render: (f) => (
        <span className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-muted-foreground">
          {f.control_code || "—"}
        </span>
      ),
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (f) => f.owner,
      render: (f) => <OwnerCell name={f.owner} />,
    },
    {
      key: "due",
      header: "Due",
      nowrap: true,
      sortValue: (f) => f.due_date,
      render: (f) => (
        <DueDate
          value={f.due_date}
          closed={f.status === "Closed" || f.status === "Fixed" || f.status === "Deactivated"}
        />
      ),
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (f) => f.status,
      render: (f) => <StatusBadge label={f.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      hideable: false,
      render: (f) => (
        <RowActionsMenu
          ariaLabel={`Actions for ${f.title}`}
          items={[
            ...(f.status !== "Deactivated"
              ? [
                  {
                    label: "Deactivate / defer",
                    icon: <PauseCircle className="h-3.5 w-3.5" />,
                    onClick: () => {
                      setDeactReason(f.deactivated_reason || "");
                      setReactivateOn(f.reactivate_on || "");
                      setDeactivateTarget(f);
                    },
                  },
                ]
              : []),
            {
              label: "Delete",
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
              onClick: () => setDeleteTarget(f),
            },
          ]}
        />
      ),
    },
  ];

  const aColumns: ColumnDef<Assessment>[] = [
    {
      key: "title",
      header: "Campaign",
      sortValue: (a) => a.title,
      render: (a) => <span className="font-medium text-foreground">{a.title}</span>,
    },
    {
      key: "kind",
      header: "Type",
      nowrap: true,
      sortValue: (a) => a.kind,
      render: (a) => <span className="whitespace-nowrap text-xs text-muted-foreground">{a.kind}</span>,
    },
    {
      key: "systems",
      header: "Target systems",
      sortValue: (a) => (a.target_systems ?? []).length,
      render: (a) => {
        const ts = a.target_systems ?? [];
        if (ts.length === 0) {
          return <span className="text-xs text-muted-foreground">Program boundary</span>;
        }
        return (
          <div className="flex flex-wrap gap-1">
            {ts.map((s) => (
              <span
                key={s.system_id}
                className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground"
                title={`${s.system_name} (${s.status})`}
              >
                {s.system_code}
              </span>
            ))}
          </div>
        );
      },
    },
    {
      key: "lead",
      header: "Lead assessor",
      nowrap: true,
      sortValue: (a) => a.lead_assessor,
      render: (a) => (
        <span className="whitespace-nowrap text-xs text-foreground">{a.lead_assessor}</span>
      ),
    },
    {
      key: "window",
      header: "Window",
      nowrap: true,
      sortValue: (a) => a.window_start,
      render: (a) => (
        <span className="num whitespace-nowrap text-[12.5px] text-muted-foreground">
          {formatShortDate(a.window_start)} – {formatShortDate(a.window_end)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (a) => a.status,
      render: (a) => <StatusBadge label={a.status} />,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Assessments &amp; findings</h1>
        <div className="flex flex-wrap items-center gap-2">
          {tab === "cyber-te" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setCteLead(actor);
                setNewCteOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Add campaign
            </Button>
          )}
          {tab === "conmon" && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setNewConmonOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              Add check
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setASystemIds(rootSystems.map((s) => s.id));
              setNewAsmtOpen(true);
            }}
          >
            Schedule assessment
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setFOwner(actor);
              setFSystemId(systemFilter !== "all" ? systemFilter : "");
              setNewFndOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Log finding
          </Button>
        </div>
      </div>

      <LineTabs
        ariaLabel="Assessments and findings views"
        tabs={[
          { id: "findings" as AsmtTab, label: "Findings", count: scopedFindings.length },
          { id: "assessments" as AsmtTab, label: "Assessments", count: scopedAssessments.length },
          { id: "cyber-te" as AsmtTab, label: "Cyber T&E", count: cyberTe.length },
          { id: "conmon" as AsmtTab, label: "ConMon", count: conmon.length },
        ]}
        active={tab}
        onChange={(next) => {
          const pathMap: Record<AsmtTab, string> = {
            findings: "/findings",
            assessments: "/assessments",
            "cyber-te": "/cyber-te",
            conmon: "/conmon",
          };
          setTab(next);
          navigate(pathMap[next]);
        }}
      />

      {rootSystems.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSystemFilter("all")}
            className={cn(
              "rounded-lg border px-3 py-1 text-[12px] font-medium transition-colors cursor-pointer",
              systemFilter === "all"
                ? "border-foreground/25 bg-muted font-semibold text-foreground"
                : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            All systems
          </button>
          {rootSystems.map((sys) => {
            const active = systemFilter === sys.id;
            return (
              <button
                key={sys.id}
                type="button"
                onClick={() => setSystemFilter(sys.id)}
                className={cn(
                  "rounded-lg border px-3 py-1 font-mono text-[11.5px] font-medium transition-colors cursor-pointer",
                  active
                    ? "border-foreground/25 bg-muted font-semibold text-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                {sys.code}
              </button>
            );
          })}
        </div>
      )}

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load assessments &amp; findings</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {tab === "findings" && (() => {
        const critCount = scopedFindings.filter((f) => f.severity === "Critical").length;
        const highCount = scopedFindings.filter((f) => f.severity === "High").length;
        const modCount = scopedFindings.filter((f) => f.severity === "Moderate").length;
        const lowCount = scopedFindings.filter((f) => f.severity === "Low").length;
        const openCount = scopedFindings.filter((f) => f.status === "Open").length;
        const remCount = scopedFindings.filter((f) => f.status === "In remediation").length;
        const closedCount = scopedFindings.filter((f) =>
          ["Closed", "Fixed", "Accepted", "Deactivated"].includes(f.status),
        ).length;
        const total = scopedFindings.length;
        const openPct = total ? Math.round((openCount / total) * 100) : 0;
        const remPct = total ? Math.round((remCount / total) * 100) : 0;
        const closedPct = total ? Math.round((closedCount / total) * 100) : 0;
        const critHigh = critCount + highCount;
        const critHighPct = total ? Math.round((critHigh / total) * 100) : 0;

        return (
          <div className="space-y-4">
            {loading && total === 0 ? (
              <div className="grid gap-4 lg:grid-cols-12">
                <Skeleton className="h-44 rounded-xl lg:col-span-5" />
                <Skeleton className="h-44 rounded-xl lg:col-span-7" />
              </div>
            ) : (
              total > 0 && (
                <div className="grid gap-4 lg:grid-cols-12">
                  <div className="lg:col-span-5">
                    <DonutSummaryCard
                      title="Severity"
                      centerValue={String(critHigh)}
                      centerLabel="Crit / High"
                      activeKey={findingFilters.severity || null}
                      onSelect={(sev) =>
                        setFindingFilters((prev) => ({
                          ...prev,
                          severity: prev.severity === sev ? "" : sev,
                        }))
                      }
                      segments={[
                        {
                          key: "Critical",
                          label: "Critical",
                          value: critCount,
                          color: "var(--danger)",
                        },
                        {
                          key: "High",
                          label: "High",
                          value: highCount,
                          color: "var(--warning)",
                        },
                        {
                          key: "Moderate",
                          label: "Moderate",
                          value: modCount,
                          color: "var(--info)",
                        },
                        ...(lowCount > 0
                          ? [
                              {
                                key: "Low",
                                label: "Low",
                                value: lowCount,
                                color: "var(--success)",
                              },
                            ]
                          : []),
                      ]}
                    />
                  </div>
                  <div className="lg:col-span-7">
                    <ProgressSummaryCard
                      title="Remediation posture"
                      headline={`${openCount + remCount} active`}
                      subtitle={`${closedCount} of ${total} findings resolved`}
                      segments={[
                        { pct: closedPct, color: "var(--success)" },
                        { pct: remPct, color: "var(--warning)" },
                        { pct: openPct, color: "var(--danger)" },
                      ]}
                      footerLeft={`${openCount} open · ${remCount} in remediation`}
                      footerRight={`${total} total`}
                      insetMetrics={[
                        {
                          label: "Critical & High share",
                          fraction: `${critHigh}/${total}`,
                          pct: critHighPct,
                          barColor: "var(--danger)",
                        },
                        {
                          label: "Resolved",
                          fraction: `${closedCount}/${total}`,
                          pct: closedPct,
                          barColor: "var(--success)",
                        },
                      ]}
                    />
                  </div>
                </div>
              )
            )}

            <DataTable
              loading={loading}
              rows={scopedFindings}
              rowKey={(f) => f.id}
              columns={fColumns}
              storageKey={`findings-${activeProgramId}`}
              searchPlaceholder="Search findings…"
              searchText={(f) => `${f.title} ${f.control_code} ${f.asset} ${f.owner}`}
              exportName={`${activeProgram?.program.code || "program"}-findings`}
              externalFilters={findingFilters}
              onFilterValuesChange={setFindingFilters}
              filters={[
                {
                  key: "severity",
                  label: "Severity",
                  options: toSelectOptions(FINDING_SEVERITIES),
                  match: (f, v) => f.severity === v,
                },
                {
                  key: "status",
                  label: "Status",
                  options: toSelectOptions(FINDING_STATUSES),
                  match: (f, v) => f.status === v,
                },
              ]}
              onRowClick={(f) => navigate(`/findings/${encodeURIComponent(f.id)}`)}
              onPreview={(f) => setPreviewTarget({ kind: "finding", id: f.id })}
              previewLabel={(f) => `Preview ${f.title}`}
            />
          </div>
        );
      })()}

      {tab === "assessments" && (
        <div className="space-y-4">
          {rootSystems.length > 0 && (
            <Card className="gap-0 overflow-hidden py-0">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
                <CardTitle className="text-[14px]">
                  System Assessment Coverage
                </CardTitle>
                <div className="flex flex-wrap gap-1.5">
                  {rootSystems
                    .filter(
                      (sys) =>
                        !assessments.some((a) =>
                          (a.target_systems ?? []).some((ts) => ts.system_id === sys.id),
                        ),
                    )
                    .map((unassessed) => (
                      <span
                        key={unassessed.id}
                        className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-0.5 text-[11px] font-medium text-warning"
                      >
                        <AlertTriangle className="h-3 w-3" />
                        {unassessed.code} unassessed
                      </span>
                    ))}
                </div>
              </CardHeader>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-[260px]">Assessment Campaign</TableHead>
                      {rootSystems.map((sys) => (
                        <TableHead key={sys.id}>
                          <button
                            type="button"
                            onClick={() => navigate(`/systems/${encodeURIComponent(sys.id)}`)}
                            className="text-left hover:underline cursor-pointer"
                          >
                            <div className="font-mono text-[11px] font-medium text-muted-foreground">
                              {sys.code}
                            </div>
                            <div className="max-w-[160px] truncate text-[11px] font-normal text-muted-foreground">
                              {sys.name}
                            </div>
                          </button>
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {scopedAssessments.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={1 + rootSystems.length}
                          className="py-6 text-center text-xs text-muted-foreground"
                        >
                          No assessments match the active system filter.
                        </TableCell>
                      </TableRow>
                    ) : (
                      scopedAssessments.map((asmt) => (
                        <TableRow key={asmt.id}>
                          <TableCell>
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/assessments/${encodeURIComponent(asmt.id)}`)
                              }
                              className="text-left font-medium text-foreground hover:underline cursor-pointer"
                            >
                              <div>{asmt.title}</div>
                              <div className="text-[11px] text-muted-foreground">
                                {asmt.kind} · {asmt.lead_assessor}
                              </div>
                            </button>
                          </TableCell>
                          {rootSystems.map((sys) => {
                            const match = (asmt.target_systems ?? []).find(
                              (ts) => ts.system_id === sys.id,
                            );
                            return (
                              <TableCell key={sys.id}>
                                {match ? (
                                  <div className="space-y-0.5">
                                    <StatusBadge label={match.status || asmt.status} />
                                    <div className="text-[10.5px] text-muted-foreground tabular-nums">
                                      {match.controls_satisfied}/{match.controls_assessed} ctl ·{" "}
                                      {match.open_findings} fnd
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-xs text-muted-foreground/60">—</span>
                                )}
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </Card>
          )}

          <DataTable
            loading={loading}
            rows={scopedAssessments}
            rowKey={(a) => a.id}
            columns={aColumns}
            searchPlaceholder="Search assessments…"
            searchText={(a) => `${a.title} ${a.kind} ${a.lead_assessor}`}
            onRowClick={(a) => navigate(`/assessments/${encodeURIComponent(a.id)}`)}
            onPreview={(a) => setPreviewTarget({ kind: "assessment", id: a.id })}
            previewLabel={(a) => `Preview ${a.title}`}
          />
        </div>
      )}

      {tab === "cyber-te" && (
        <div className="space-y-5">
          <Card className="py-5">
            <CardHeader className="px-5 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm">
                    DoD 6-Phase Cyber DT&amp;E / OT&amp;E Campaign Progression
                  </CardTitle>
                  <CardDescription className="text-xs">
                    IATT prerequisite gate required prior to Phase 4 Adversarial Cyber DT&amp;E and
                    Phase 5 OT&amp;E.
                  </CardDescription>
                </div>
                <Badge
                  variant="outline"
                  className="gap-1.5 border-success/30 bg-success-soft px-3 py-1 text-xs font-semibold text-success"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  IATT Prerequisite: {activeProgram?.program.rmf_step || "Monitor"}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="px-5">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-6">
                {[
                  { key: "Phase 0", name: "CTT", desc: "Cyber Table Top" },
                  { key: "Phase 1", name: "CVPA", desc: "Vuln & Pen Assessment" },
                  { key: "Phase 2", name: "ACD", desc: "Adversarial Cyber Defense" },
                  { key: "Phase 3", name: "CV&PT", desc: "Coop Vuln & Pen Test" },
                  { key: "Phase 4", name: "Adv DT&E", desc: "Adversarial Cyber DT&E" },
                  { key: "Phase 5", name: "Cyber OT&E", desc: "Operational Test & Eval" },
                ].map((step) => {
                  const matched = cyberTe.find(
                    (c) =>
                      c.phase.toLowerCase().includes(step.name.toLowerCase()) ||
                      c.event_type.toLowerCase().includes(step.name.toLowerCase()) ||
                      c.phase.toLowerCase().includes(step.key.toLowerCase()),
                  );
                  return (
                    <div
                      key={step.key}
                      className={`rounded-lg border p-3 text-xs ${
                        matched
                          ? "border-foreground/30 bg-muted/30"
                          : "border-border bg-card"
                      }`}
                    >
                      <div className="font-mono text-[10.5px] font-medium text-muted-foreground">
                        {step.key}
                      </div>
                      <div className="mt-0.5 font-semibold text-foreground">{step.name}</div>
                      <div className="text-[11px] text-muted-foreground">{step.desc}</div>
                      <div className="mt-2">
                        <StatusBadge label={matched?.status || "Planned"} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {loading && cyberTe.length === 0 ? (
            <div className="grid gap-4 md:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-36 rounded-xl" />
              ))}
            </div>
          ) : cyberTe.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                <p className="text-xs font-medium text-foreground">
                  No Cyber T&amp;E campaigns scheduled yet.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => {
                    setCteLead(actor);
                    setNewCteOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add campaign
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              {cyberTe.map((ev) => (
                <Card key={ev.id} className="min-w-0 py-5">
                  <CardContent className="space-y-3 px-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono text-xs font-medium text-muted-foreground">
                          {ev.code} · {ev.event_type}
                        </div>
                        <div className="mt-0.5 text-sm font-semibold text-foreground">
                          {ev.phase}
                        </div>
                      </div>
                      <StatusBadge label={ev.status} />
                    </div>
                    <div className="text-xs font-medium text-foreground">{ev.title}</div>
                    <p className="text-xs text-muted-foreground">{ev.summary}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-xs text-muted-foreground">
                      <span>Lead: {ev.lead}</span>
                      <span>{ev.findings_count} findings</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          <Card className="py-5">
            <CardHeader className="px-5 pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-sm">
                  DOT&amp;E 10 Cybersecurity Attributes (CSAs) Verification
                </CardTitle>
                <span className="num text-xs text-muted-foreground">
                  {Object.values(csaChecked).filter(Boolean).length} / 10 assessed
                </span>
              </div>
            </CardHeader>
            <CardContent className="px-5">
              <div className="grid gap-2 sm:grid-cols-2">
                {[
                  { id: "CSA-1", label: "CSA 1 · Protect Critical Mission Assets & Data" },
                  { id: "CSA-2", label: "CSA 2 · Detect Intrusion & Compromised State" },
                  { id: "CSA-3", label: "CSA 3 · React / Contain Active Cyber Attacks" },
                  { id: "CSA-4", label: "CSA 4 · Restore Degraded Mission Functions" },
                  { id: "CSA-5", label: "CSA 5 · Mission-Essential Network Segmentation" },
                  { id: "CSA-6", label: "CSA 6 · Supply Chain & Hardware Integrity Verification" },
                  { id: "CSA-7", label: "CSA 7 · Cryptographic Key Management & Zero Trust" },
                  { id: "CSA-8", label: "CSA 8 · Defensive Operator Situational Awareness" },
                  { id: "CSA-9", label: "CSA 9 · Continuity Under Contested / Denied EW" },
                  { id: "CSA-10", label: "CSA 10 · Insider Threat & Privileged Action Auditing" },
                ].map((csa) => (
                  <label
                    key={csa.id}
                    className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2 text-xs text-foreground cursor-pointer"
                  >
                    <Checkbox
                      checked={Boolean(csaChecked[csa.id])}
                      onCheckedChange={() => void handleToggleCsa(csa.id)}
                    />
                    <span>{csa.label}</span>
                  </label>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "conmon" && (
        <div className="space-y-5">
          {loading && conmon.length === 0 ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-20 w-full rounded-xl" />
              ))}
            </div>
          ) : conmon.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-10 text-center">
                <p className="text-xs font-medium text-foreground">
                  No continuous monitoring checks configured yet.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => setNewConmonOpen(true)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add check
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {conmon.map((chk) => (
                <Card key={chk.id} className="py-4">
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 px-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-medium text-muted-foreground">
                          {chk.code}
                        </span>
                        <span className="text-sm font-semibold text-foreground">{chk.title}</span>
                        <StatusBadge label={chk.result} />
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {chk.frequency} · {chk.automation_source} · Control {chk.control_code} ·
                        Last run {chk.last_run} · Next due {chk.next_due}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        setConmonResult(chk.result === "Fail" ? "Fail" : "Pass");
                        setConmonModal(chk);
                      }}
                    >
                      <Play className="h-3 w-3" />
                      Record check run
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          <Card className="py-5">
            <CardHeader className="px-5 pb-3">
              <CardTitle className="text-sm">
                Recent ConMon run history ({conmonRuns.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="px-5">
              {conmonRuns.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  No automated or manual check runs logged yet.
                </p>
              ) : (
                <Table className="text-xs">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="h-8 px-2 text-muted-foreground">Check</TableHead>
                      <TableHead className="h-8 px-2 text-muted-foreground">Run Date</TableHead>
                      <TableHead className="h-8 px-2 text-muted-foreground">Result</TableHead>
                      <TableHead className="h-8 px-2 text-muted-foreground">Summary</TableHead>
                      <TableHead className="h-8 px-2 text-muted-foreground">Recorded By</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {conmonRuns.map((run) => (
                      <TableRow key={run.id}>
                        <TableCell className="px-2 py-2 font-mono font-medium text-muted-foreground">
                          {run.check_code}
                        </TableCell>
                        <TableCell className="px-2 py-2 text-muted-foreground">
                          {run.run_date.slice(0, 10)}
                        </TableCell>
                        <TableCell className="px-2 py-2">
                          <StatusBadge label={run.result} />
                        </TableCell>
                        <TableCell className="px-2 py-2 text-foreground whitespace-normal">
                          {run.summary || run.check_title}
                        </TableCell>
                        <TableCell className="px-2 py-2 text-muted-foreground">
                          {run.recorded_by}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Dialog
        open={newFndOpen}
        onClose={() => setNewFndOpen(false)}
        title="Log finding"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setNewFndOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="new-fnd-form" size="sm">
              Create finding
            </Button>
          </>
        }
      >
        <form id="new-fnd-form" onSubmit={handleCreateFinding} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="fnd-title" className="text-xs">
              Title
            </Label>
            <Input
              id="fnd-title"
              type="text"
              required
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="Unencrypted debug telemetry port open"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Kind</Label>
              <Select
                value={fKind}
                onChange={setFKind}
                options={toSelectOptions(FINDING_KINDS)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Severity</Label>
              <Select
                value={fSev}
                onChange={setFSev}
                options={toSelectOptions(FINDING_SEVERITIES)}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Linked assessment (optional)</Label>
              <Select
                value={fAssessmentId}
                onChange={setFAssessmentId}
                options={[
                  { value: "", label: "Unlinked / operational issue" },
                  ...assessments.map((a) => ({ value: a.id, label: `${a.title} (${a.status})` })),
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Target system</Label>
              <Select
                value={fSystemId}
                onChange={setFSystemId}
                options={[
                  { value: "", label: "Program-wide / unassigned" },
                  ...rootSystems.map((s) => ({
                    value: s.id,
                    label: `${s.code} · ${s.name}`,
                  })),
                ]}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="fnd-ctl" className="text-xs">
                Control code
              </Label>
              <Input
                id="fnd-ctl"
                type="text"
                value={fCtl}
                onChange={(e) => setFCtl(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fnd-asset" className="text-xs">
                Asset
              </Label>
              <Input
                id="fnd-asset"
                type="text"
                value={fAsset}
                onChange={(e) => setFAsset(e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Owner</Label>
              <Select
                value={fOwner}
                onChange={setFOwner}
                options={users.map((u) => ({ value: u.name, label: u.name }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Due date (blank = SLA default)</Label>
              <DatePicker value={fDue} onChange={setFDue} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fnd-desc" className="text-xs">
              Description
            </Label>
            <Textarea
              id="fnd-desc"
              rows={2}
              value={fDesc}
              onChange={(e) => setFDesc(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={newAsmtOpen}
        onClose={() => setNewAsmtOpen(false)}
        title="Schedule assessment"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setNewAsmtOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form="new-asmt-form" size="sm">
              Schedule
            </Button>
          </>
        }
      >
        <form id="new-asmt-form" onSubmit={handleCreateAssessment} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="asmt-title" className="text-xs">
              Title
            </Label>
            <Input
              id="asmt-title"
              type="text"
              required
              value={aTitle}
              onChange={(e) => setATitle(e.target.value)}
              placeholder="Increment 3 Delta SCA Verification"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Type</Label>
              <Select
                value={aKind}
                onChange={setAKind}
                options={toSelectOptions([
                  "SCA Assessment",
                  "Cyber DT&E",
                  "Annual ConMon",
                  "Delta Assessment",
                ])}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Lead assessor</Label>
              <Select
                value={aLead}
                onChange={setALead}
                options={users.map((u) => ({ value: u.name, label: u.name }))}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Start date</Label>
              <DatePicker value={aStart} onChange={setAStart} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">End date</Label>
              <DatePicker value={aEnd} onChange={setAEnd} />
            </div>
          </div>
          {rootSystems.length > 0 && (
            <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">
                  Target systems in assessment scope ({aSystemIds.length}/{rootSystems.length})
                </Label>
                <button
                  type="button"
                  onClick={() =>
                    setASystemIds(
                      aSystemIds.length === rootSystems.length
                        ? []
                        : rootSystems.map((s) => s.id),
                    )
                  }
                  className="text-[11.5px] font-medium text-muted-foreground hover:text-foreground hover:underline cursor-pointer"
                >
                  {aSystemIds.length === rootSystems.length ? "Clear all" : "Select all"}
                </button>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {rootSystems.map((sys) => {
                  const checked = aSystemIds.includes(sys.id);
                  return (
                    <label
                      key={sys.id}
                      className="flex cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs hover:border-foreground/25"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(next) => {
                          setASystemIds((prev) =>
                            next
                              ? [...prev, sys.id]
                              : prev.filter((id) => id !== sys.id),
                          );
                        }}
                      />
                      <span className="font-mono text-[11px] font-medium text-muted-foreground">
                        {sys.code}
                      </span>
                      <span className="truncate text-foreground">{sys.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </form>
      </Dialog>

      <Dialog
        open={newConmonOpen}
        onClose={() => setNewConmonOpen(false)}
        title="Add ConMon check"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setNewConmonOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form="new-conmon-form" size="sm" disabled={cmBusy}>
              {cmBusy ? "Creating…" : "Add check"}
            </Button>
          </>
        }
      >
        <form id="new-conmon-form" onSubmit={handleCreateConMon} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="cm-code" className="text-xs">
                Code (optional)
              </Label>
              <Input
                id="cm-code"
                value={cmCode}
                onChange={(e) => setCmCode(e.target.value)}
                placeholder="CMN-12"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cm-title" className="text-xs">
                Title
              </Label>
              <Input
                id="cm-title"
                required
                value={cmTitle}
                onChange={(e) => setCmTitle(e.target.value)}
                placeholder="Weekly ACAS enclave vulnerability scan"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Frequency</Label>
              <Select
                value={cmFreq}
                onChange={setCmFreq}
                options={toSelectOptions([
                  "Daily",
                  "Weekly",
                  "Monthly",
                  "Quarterly",
                  "Annually",
                ])}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cm-ctl" className="text-xs">
                Control
              </Label>
              <Input
                id="cm-ctl"
                value={cmCtl}
                onChange={(e) => setCmCtl(e.target.value)}
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Next due</Label>
              <DatePicker value={cmNextDue} onChange={setCmNextDue} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cm-source" className="text-xs">
              Automation / telemetry source
            </Label>
            <Input
              id="cm-source"
              value={cmSource}
              onChange={(e) => setCmSource(e.target.value)}
              placeholder="ACAS / Tenable, Splunk SIEM, Manual"
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={newCteOpen}
        onClose={() => setNewCteOpen(false)}
        title="Add Cyber T&E campaign"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setNewCteOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="new-cte-form" size="sm" disabled={cteBusy}>
              {cteBusy ? "Creating…" : "Add campaign"}
            </Button>
          </>
        }
      >
        <form id="new-cte-form" onSubmit={handleCreateCyberTe} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="cte-code" className="text-xs">
                Code (optional)
              </Label>
              <Input
                id="cte-code"
                value={cteCode}
                onChange={(e) => setCteCode(e.target.value)}
                placeholder="CTE-05"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="cte-title" className="text-xs">
                Campaign title
              </Label>
              <Input
                id="cte-title"
                required
                value={cteTitle}
                onChange={(e) => setCteTitle(e.target.value)}
                placeholder="Flightline Adversarial Cyber DT&E"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">DoD Cyber T&amp;E phase</Label>
              <Select
                value={ctePhase}
                onChange={setCtePhase}
                options={toSelectOptions([
                  "Phase 0 · CTT",
                  "Phase 1 · CVPA",
                  "Phase 2 · ACD",
                  "Phase 3 · CV&PT",
                  "Phase 4 · Adv DT&E",
                  "Phase 5 · Cyber OT&E",
                ])}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Event type</Label>
              <Select
                value={cteType}
                onChange={setCteType}
                options={toSelectOptions([
                  "Cyber Table Top",
                  "Vulnerability & Penetration Assessment",
                  "Adversarial Cyber Defense",
                  "Cooperative Vulnerability & Penetration",
                  "Adversarial Cyber DT&E",
                  "Operational Test & Evaluation",
                ])}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Campaign lead</Label>
              <Select
                value={cteLead}
                onChange={setCteLead}
                options={users.map((u) => ({ value: u.name, label: u.name }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cte-window" className="text-xs">
                Test window
              </Label>
              <Input
                id="cte-window"
                value={cteWindow}
                onChange={(e) => setCteWindow(e.target.value)}
                placeholder="Q3 FY26 · Range B"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cte-summary" className="text-xs">
              Scope &amp; objectives
            </Label>
            <Textarea
              id="cte-summary"
              rows={2}
              value={cteSummary}
              onChange={(e) => setCteSummary(e.target.value)}
              placeholder="Red team scope, kill-chain objectives, and mission thread coverage…"
            />
          </div>
        </form>
      </Dialog>

      <RecordPreviewDrawer
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        positionLabel={
          previewTarget
            ? (() => {
                const list = previewTarget.kind === "finding" ? findings : assessments;
                const idx = list.findIndex((x) => x.id === previewTarget.id);
                return idx >= 0 ? `${idx + 1} of ${list.length}` : undefined;
              })()
            : undefined
        }
        onPrev={(() => {
          if (!previewTarget) return undefined;
          const list = previewTarget.kind === "finding" ? findings : assessments;
          const idx = list.findIndex((x) => x.id === previewTarget.id);
          return idx > 0
            ? () => setPreviewTarget({ kind: previewTarget.kind, id: list[idx - 1].id })
            : undefined;
        })()}
        onNext={(() => {
          if (!previewTarget) return undefined;
          const list = previewTarget.kind === "finding" ? findings : assessments;
          const idx = list.findIndex((x) => x.id === previewTarget.id);
          return idx >= 0 && idx < list.length - 1
            ? () => setPreviewTarget({ kind: previewTarget.kind, id: list[idx + 1].id })
            : undefined;
        })()}
      />

      <Dialog
        open={Boolean(conmonModal)}
        onClose={() => setConmonModal(null)}
        title={conmonModal ? `Record run · ${conmonModal.code}` : "Record ConMon check run"}
        subtitle={conmonModal?.title}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setConmonModal(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={async () => {
                if (!conmonModal) return;
                try {
                  await api.updateConMon(conmonModal.id, {
                    result: conmonResult,
                    record_run: true,
                  });
                  toast(`Recorded ${conmonResult} run for ${conmonModal.code}`);
                  setConmonModal(null);
                  bump();
                } catch (err) {
                  toast(err instanceof Error ? err.message : "Failed to record run", "error");
                }
              }}
            >
              Save check result
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Check result</Label>
            <Select
              value={conmonResult}
              onChange={(v) => setConmonResult(v === "Fail" ? "Fail" : "Pass")}
              options={[
                { value: "Pass", label: "Pass — compliant" },
                { value: "Fail", label: "Fail — discrepancy detected" },
              ]}
            />
          </div>
          {conmonModal && (
            <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
              Control {conmonModal.control_code} · Cadence {conmonModal.frequency} · Next due
              auto-advances on save.
            </div>
          )}
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        title={
          deactivateTarget
            ? `Deactivate / Defer · ${deactivateTarget.title}`
            : "Deactivate finding"
        }
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeactivateTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!deactReason.trim()}
              className="bg-warning text-warning-foreground hover:bg-warning/90"
              onClick={async () => {
                if (!deactivateTarget || !deactReason.trim()) return;
                try {
                  await api.updateFinding(deactivateTarget.id, {
                    status: "Deactivated",
                    deactivated_reason: deactReason.trim(),
                    reactivate_on: reactivateOn.trim() || undefined,
                  });
                  toast("Finding deactivated / deferred");
                  setDeactivateTarget(null);
                  bump();
                } catch (err) {
                  toast(
                    err instanceof Error ? err.message : "Failed to deactivate finding",
                    "error",
                  );
                }
              }}
            >
              Confirm deactivation
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="deact-reason" className="text-xs">
              Justification / deactivation reason
            </Label>
            <Textarea
              id="deact-reason"
              rows={3}
              required
              value={deactReason}
              onChange={(e) => setDeactReason(e.target.value)}
              placeholder="e.g. Compensating firewall ACL in place pending firmware drop v4.2"
              className="text-xs"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Scheduled reactivation date (optional)</Label>
            <DatePicker value={reactivateOn} onChange={setReactivateOn} />
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? `Delete "${deleteTarget.title}"?` : "Delete finding?"}
        message="This permanently removes the finding from the assessment register."
        confirmLabel="Delete finding"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await api.deleteFinding(deleteTarget.id);
            toast("Deleted finding");
            setDeleteTarget(null);
            bump();
          } catch (err) {
            toast(err instanceof Error ? err.message : "Failed to delete finding", "error");
          }
        }}
      />
    </div>
  );
}
