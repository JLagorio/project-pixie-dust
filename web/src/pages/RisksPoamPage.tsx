import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Plus, ShieldAlert, Trash2, X } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { PoamItem, RefAttackTechnique, Risk, ThreatTechnique } from "../types";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import { LineTabs } from "../components/primitives/LineTabs";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { RowActionsMenu } from "../components/primitives/RowActionsMenu";
import { Select } from "../components/primitives/Select";
import { DueDate, StatusBadge } from "../components/primitives/StatusBadge";
import {
  DonutSummaryCard,
  OwnerCell,
  ProgressSummaryCard,
  riskScoreNumber,
  ScoreCircle,
} from "../components/primitives/Visualizations";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  computeRiskSeverity,
  FINDING_SEVERITIES,
  POAM_STATUSES,
  RISK_LEVEL_5,
  RISK_RESPONSES,
  RISK_STATUSES,
  toSelectOptions,
} from "../lib/vocabulary";

type RiskTab = "poam" | "risks" | "threats";

export function RisksPoamPage({ initialTab = "poam" }: { initialTab?: RiskTab }) {
  const { activeProgramId, activeProgram, actor, users, toast, bump, revision, navigate } = useApp();
  const [tab, setTab] = useState<RiskTab>(initialTab);
  const [poams, setPoams] = useState<PoamItem[]>([]);
  const [risks, setRisks] = useState<Risk[]>([]);
  const [threats, setThreats] = useState<ThreatTechnique[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [poamFilters, setPoamFilters] = useState<Record<string, string>>({});

  const [newPoamOpen, setNewPoamOpen] = useState(false);
  const [pTitle, setPTitle] = useState("");
  const [pCtl, setPCtl] = useState("SI-2");
  const [pSev, setPSev] = useState<string>("High");
  const [pOwner, setPOwner] = useState(actor);
  const [pDue, setPDue] = useState("");
  const [pMilestones, setPMilestones] = useState("");

  const [newRiskOpen, setNewRiskOpen] = useState(false);
  const [rTitle, setRTitle] = useState("");
  const [rLikelihood, setRLikelihood] = useState<string>("Moderate");
  const [rImpact, setRImpact] = useState<string>("Moderate");
  const [rResponse, setRResponse] = useState<string>(RISK_RESPONSES[0]);
  const [rCtl, setRCtl] = useState("AC-11");
  const [rRationale, setRRationale] = useState("");
  const [deletePoamTarget, setDeletePoamTarget] = useState<PoamItem | null>(null);
  const [deleteRiskTarget, setDeleteRiskTarget] = useState<Risk | null>(null);
  const [matrixFilter, setMatrixFilter] = useState<{ likelihood: string; impact: string } | null>(
    null,
  );
  const [attackOpen, setAttackOpen] = useState(false);
  const [attackSearch, setAttackSearch] = useState("");
  const [attackCatalog, setAttackCatalog] = useState<RefAttackTechnique[]>([]);
  const [addingTechId, setAddingTechId] = useState<string | null>(null);

  useEffect(() => {
    if (!attackOpen || attackCatalog.length > 0) return;
    let cancelled = false;
    void api
      .listReferenceAttackTechniques({})
      .then((rows) => {
        if (!cancelled) setAttackCatalog(rows);
      })
      .catch((err) => {
        if (!cancelled) {
          toast(
            err instanceof Error ? err.message : "Failed to load MITRE ATT&CK catalog",
            "error",
          );
          setAttackCatalog([]);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attackOpen, attackCatalog.length]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void Promise.all([
      api.listPoam(activeProgramId),
      api.listRisks(activeProgramId),
      api.listThreats(activeProgramId),
    ])
      .then(([p, r, t]) => {
        if (cancelled) return;
        setPoams(p);
        setRisks(r);
        setThreats(t);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load risks and POA&M");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProgramId, revision]);

  const handleCreatePoam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pTitle.trim()) return;
    try {
      await api.createPoam(activeProgramId, {
        title: pTitle.trim(),
        control_code: pCtl,
        severity: pSev,
        owner: pOwner,
        due_date: pDue,
        milestones: pMilestones,
      });
      setNewPoamOpen(false);
      setPTitle("");
      setPMilestones("");
      toast("POA&M item created");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleCreateRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rTitle.trim()) return;
    try {
      const computedSev = computeRiskSeverity(rLikelihood, rImpact);
      await api.createRisk(activeProgramId, {
        title: rTitle.trim(),
        likelihood: rLikelihood,
        impact: rImpact,
        severity: computedSev,
        response: rResponse,
        control_code: rCtl,
        owner: actor,
        rationale: rRationale,
      });
      setNewRiskOpen(false);
      setRTitle("");
      setRRationale("");
      toast("Risk item recorded");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const pCols: ColumnDef<PoamItem>[] = [
    {
      key: "title",
      header: "POA&M item",
      sortValue: (p) => p.title,
      csvValue: (p) => p.title,
      render: (p) => <span className="font-medium text-foreground">{p.title}</span>,
    },
    {
      key: "ctl",
      header: "Control",
      nowrap: true,
      sortValue: (p) => p.control_code,
      render: (p) => (
        <span className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-muted-foreground">
          {p.control_code || "—"}
        </span>
      ),
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (p) => p.owner,
      render: (p) => <OwnerCell name={p.owner} />,
    },
    {
      key: "sev",
      header: "Severity",
      nowrap: true,
      sortValue: (p) => p.severity,
      render: (p) => <StatusBadge label={p.severity} variant="dot" />,
    },
    {
      key: "due",
      header: "Due",
      nowrap: true,
      sortValue: (p) => p.due_date,
      render: (p) => (
        <DueDate
          value={p.due_date}
          closed={p.status === "Completed" || p.status === "Risk accepted"}
        />
      ),
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (p) => p.status,
      render: (p) => <StatusBadge label={p.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      nowrap: true,
      hideable: false,
      render: (p) => (
        <RowActionsMenu
          ariaLabel={`Actions for ${p.code}`}
          items={[
            ...(p.status !== "Completed"
              ? [
                  {
                    label: "Mark completed",
                    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
                    onClick: async () => {
                      try {
                        await api.updatePoam(p.id, { status: "Completed" });
                        toast(`${p.code} completed`);
                        bump();
                      } catch (err) {
                        toast(
                          err instanceof Error ? err.message : "Failed to update POA&M",
                          "error",
                        );
                      }
                    },
                  },
                ]
              : []),
            {
              label: "Delete",
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
              onClick: () => setDeletePoamTarget(p),
            },
          ]}
        />
      ),
    },
  ];

  const rCols: ColumnDef<Risk>[] = [
    {
      key: "title",
      header: "Risk statement",
      sortValue: (r) => r.title,
      render: (r) => <span className="font-medium text-foreground">{r.title}</span>,
    },
    {
      key: "ao",
      header: "AO decision",
      sortValue: (r) => r.ao_decision || "",
      render: (r) => (
        <span className="text-xs text-muted-foreground">{r.ao_decision || "Pending"}</span>
      ),
    },
    {
      key: "ctl",
      header: "Control",
      nowrap: true,
      sortValue: (r) => r.control_code,
      render: (r) => (
        <span className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-muted-foreground">
          {r.control_code || "—"}
        </span>
      ),
    },
    {
      key: "sev",
      header: "Risk score",
      nowrap: true,
      sortValue: (r) => riskScoreNumber(r.likelihood, r.impact),
      render: (r) => (
        <ScoreCircle score={riskScoreNumber(r.likelihood, r.impact)} label={r.severity} />
      ),
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (r) => r.owner,
      render: (r) => <OwnerCell name={r.owner} />,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge label={r.status} />,
    },
    {
      key: "actions",
      header: "",
      align: "right",
      hideable: false,
      render: (r) => (
        <RowActionsMenu
          ariaLabel={`Actions for ${r.title}`}
          items={[
            {
              label: "Delete",
              icon: <Trash2 className="h-3.5 w-3.5" />,
              danger: true,
              onClick: () => setDeleteRiskTarget(r),
            },
          ]}
        />
      ),
    },
  ];

  const computedRiskSev = computeRiskSeverity(rLikelihood, rImpact);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Risks &amp; POA&amp;M</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => setNewRiskOpen(true)}>
            Create risk
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setPOwner(actor);
              setNewPoamOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Create POA&amp;M
          </Button>
        </div>
      </div>

      <LineTabs
        ariaLabel="Risks and POA&M views"
        tabs={[
          { id: "poam" as RiskTab, label: "POA&M", count: poams.length },
          { id: "risks" as RiskTab, label: "Risks", count: risks.length },
          { id: "threats" as RiskTab, label: "ATT&CK threats", count: threats.length },
        ]}
        active={tab}
        onChange={(next) => {
          const pathMap: Record<RiskTab, string> = {
            poam: "/poam",
            risks: "/risks",
            threats: "/threats",
          };
          setTab(next);
          navigate(pathMap[next]);
        }}
      />

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load risks &amp; POA&amp;M</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {tab === "poam" && (() => {
        const total = poams.length;
        const completed = poams.filter((p) => p.status === "Completed").length;
        const inProg = poams.filter((p) => p.status === "In progress").length;
        const open = poams.filter((p) => p.status === "Open" || p.status === "Delayed").length;
        const completedPct = total ? Math.round((completed / total) * 100) : 0;
        const inProgPct = total ? Math.round((inProg / total) * 100) : 0;
        const openPct = total ? Math.round((open / total) * 100) : 0;
        const crit = poams.filter((p) => p.severity === "Critical").length;
        const high = poams.filter((p) => p.severity === "High").length;
        const mod = poams.filter((p) => p.severity === "Moderate").length;
        const low = poams.filter((p) => p.severity === "Low").length;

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
                      title="POA&M severity"
                      centerValue={String(crit + high)}
                      centerLabel="Crit / High"
                      activeKey={poamFilters.severity || null}
                      onSelect={(sev) =>
                        setPoamFilters((prev) => ({
                          ...prev,
                          severity: prev.severity === sev ? "" : sev,
                        }))
                      }
                      segments={[
                        ...(crit > 0
                          ? [
                              {
                                key: "Critical",
                                label: "Critical",
                                value: crit,
                                color: "var(--danger)",
                              },
                            ]
                          : []),
                        { key: "High", label: "High", value: high, color: "var(--warning)" },
                        { key: "Moderate", label: "Moderate", value: mod, color: "var(--info)" },
                        ...(low > 0
                          ? [{ key: "Low", label: "Low", value: low, color: "var(--success)" }]
                          : []),
                      ]}
                    />
                  </div>
                  <div className="lg:col-span-7">
                    <ProgressSummaryCard
                      title="Remediation progress"
                      headline={`${completedPct}%`}
                      subtitle={`${completed} of ${total} POA&M items completed`}
                      segments={[
                        { pct: completedPct, color: "var(--success)" },
                        { pct: inProgPct, color: "var(--primary)" },
                        { pct: openPct, color: "var(--warning)" },
                      ]}
                      footerLeft={`${inProg} in progress · ${open} open`}
                      footerRight={`${total} total`}
                      insetMetrics={[
                        {
                          label: "In progress",
                          fraction: `${inProg}/${total}`,
                          pct: inProgPct,
                          barColor: "var(--primary)",
                        },
                        {
                          label: "Completed",
                          fraction: `${completed}/${total}`,
                          pct: completedPct,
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
              rows={poams}
              rowKey={(p) => p.id}
              columns={pCols}
              storageKey={`poam-${activeProgramId}`}
              searchPlaceholder="Search POA&M…"
              searchText={(p) => `${p.code} ${p.title} ${p.control_code} ${p.owner}`}
              exportName={`${activeProgram?.program.code || "program"}-poam`}
              externalFilters={poamFilters}
              onFilterValuesChange={setPoamFilters}
              extraExports={[
                {
                  label: "Program POA&M (CSV)",
                  href: api.exportProgramCsvUrl(activeProgramId, "poam"),
                },
                {
                  label: "OSCAL POA&M (JSON)",
                  href: api.exportPoamOscalUrl(activeProgramId),
                },
              ]}
              filters={[
                {
                  key: "severity",
                  label: "Severity",
                  options: toSelectOptions(FINDING_SEVERITIES),
                  match: (p, v) => p.severity === v,
                },
                {
                  key: "status",
                  label: "Status",
                  options: toSelectOptions(POAM_STATUSES),
                  match: (p, v) => p.status === v,
                },
              ]}
              onRowClick={(p) => navigate(`/poam/${encodeURIComponent(p.id)}`)}
              onPreview={(p) => setPreviewTarget({ kind: "poam", id: p.id })}
              previewLabel={(p) => `Preview ${p.title}`}
            />
          </div>
        );
      })()}

      {tab === "risks" && (
        <div className="space-y-4">
          <Card className="py-4">
            <CardHeader className="px-4 pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm">5×5 Risk Matrix (Likelihood × Impact)</CardTitle>
                  <CardDescription className="text-xs">
                    Click any cell to filter the risk register below by Likelihood &amp; Impact
                    pair.
                  </CardDescription>
                </div>
                {matrixFilter && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setMatrixFilter(null)}
                    className="border-primary/30 bg-info-soft text-primary hover:bg-info-soft/80"
                  >
                    <X className="h-3 w-3" />
                    Clear matrix filter ({matrixFilter.likelihood} × {matrixFilter.impact})
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="px-4">
              {(() => {
                const levels = RISK_LEVEL_5;
                const normLevel = (v: string) => {
                  const l = (v || "Moderate").trim().toLowerCase();
                  if (l === "very low") return "Very Low";
                  if (l === "low") return "Low";
                  if (l === "medium" || l === "moderate") return "Moderate";
                  if (l === "high") return "High";
                  if (l === "very high" || l === "critical") return "Very High";
                  return "Moderate";
                };
                const heatClass = (li: number, ii: number) => {
                  const score = (li + 1) * (ii + 1);
                  if (score >= 16)
                    return "bg-danger-soft border-danger/30 text-danger hover:bg-danger-soft/80";
                  if (score >= 9)
                    return "bg-warning-soft border-warning/30 text-warning hover:bg-warning-soft/80";
                  if (score >= 4)
                    return "bg-info-soft border-info/30 text-info hover:bg-info-soft/80";
                  return "bg-success-soft border-success/30 text-success hover:bg-success-soft/80";
                };
                return (
                  <div className="overflow-x-auto">
                    <div className="min-w-[520px] grid grid-cols-6 gap-1.5 text-center text-xs">
                      <div className="flex items-center justify-center font-semibold text-muted-foreground">
                        L ↓ / I →
                      </div>
                      {levels.map((imp) => (
                        <div key={imp} className="py-1 font-semibold text-muted-foreground">
                          {imp}
                        </div>
                      ))}
                      {[...levels].reverse().map((lik, revIdx) => {
                        const li = 4 - revIdx;
                        return (
                          <React.Fragment key={lik}>
                            <div className="flex items-center justify-end pr-2 font-semibold text-muted-foreground">
                              {lik}
                            </div>
                            {levels.map((imp, ii) => {
                              const count = risks.filter(
                                (r) =>
                                  normLevel(r.likelihood) === lik && normLevel(r.impact) === imp,
                              ).length;
                              const active =
                                matrixFilter?.likelihood === lik && matrixFilter?.impact === imp;
                              return (
                                <button
                                  key={`${lik}-${imp}`}
                                  type="button"
                                  onClick={() =>
                                    setMatrixFilter((prev) =>
                                      prev?.likelihood === lik && prev?.impact === imp
                                        ? null
                                        : { likelihood: lik, impact: imp },
                                    )
                                  }
                                  className={`h-10 rounded-lg border font-mono text-xs font-bold transition cursor-pointer ${heatClass(
                                    li,
                                    ii,
                                  )} ${active ? "ring-2 ring-primary ring-offset-1" : ""}`}
                                >
                                  {count}
                                </button>
                              );
                            })}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </CardContent>
          </Card>

          <DataTable
            loading={loading}
            rows={
              matrixFilter
                ? risks.filter((r) => {
                    const norm = (v: string) => {
                      const l = (v || "Moderate").trim().toLowerCase();
                      if (l === "medium") return "Moderate";
                      if (l === "critical") return "Very High";
                      return v || "Moderate";
                    };
                    return (
                      norm(r.likelihood).toLowerCase() === matrixFilter.likelihood.toLowerCase() &&
                      norm(r.impact).toLowerCase() === matrixFilter.impact.toLowerCase()
                    );
                  })
                : risks
            }
            rowKey={(r) => r.id}
            columns={rCols}
            searchPlaceholder="Search risks…"
            searchText={(r) => `${r.title} ${r.control_code} ${r.owner} ${r.rationale}`}
            exportName={`${activeProgram?.program.code || "program"}-risks`}
            extraExports={[
              {
                label: "Program Risks (CSV)",
                href: api.exportProgramCsvUrl(activeProgramId, "risks"),
              },
            ]}
            filters={[
              {
                key: "status",
                label: "Status",
                options: toSelectOptions(RISK_STATUSES),
                match: (r, v) => r.status === v,
              },
            ]}
            onRowClick={(r) => navigate(`/risks/${encodeURIComponent(r.id)}`)}
            onPreview={(r) => setPreviewTarget({ kind: "risk", id: r.id })}
            previewLabel={(r) => `Preview ${r.title}`}
          />
        </div>
      )}

      {tab === "threats" && (
        <div className="space-y-3">
          <Card className="py-3">
            <CardContent className="flex flex-wrap items-center justify-between gap-2 px-4">
              <span className="text-xs text-muted-foreground">
                Program threat model mapped to NIST SP 800-53 controls ({threats.length}{" "}
                technique(s)).
              </span>
              <Button type="button" size="sm" onClick={() => setAttackOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Add from MITRE ATT&amp;CK Catalog
              </Button>
            </CardContent>
          </Card>

          {loading && threats.length === 0 ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-28 w-full rounded-xl" />
              ))}
            </div>
          ) : threats.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center justify-center py-12 text-center">
                <ShieldAlert className="h-8 w-8 text-muted-foreground" />
                <h2 className="mt-3 text-sm font-semibold text-foreground">
                  No ATT&amp;CK threat techniques mapped
                </h2>
                <p className="mt-1 max-w-md text-xs text-muted-foreground">
                  Import adversarial techniques from the MITRE ATT&amp;CK catalog to track
                  countermeasure coverage.
                </p>
                <Button
                  type="button"
                  size="sm"
                  className="mt-4"
                  onClick={() => setAttackOpen(true)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add from MITRE ATT&amp;CK Catalog
                </Button>
              </CardContent>
            </Card>
          ) : (
            threats.map((thr) => (
              <Card
                key={thr.id}
                role="button"
                tabIndex={0}
                onClick={() => navigate(`/threats/${encodeURIComponent(thr.id)}`)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    navigate(`/threats/${encodeURIComponent(thr.id)}`);
                  }
                }}
                className="py-5 transition hover:border-primary/40 cursor-pointer"
              >
                <CardContent className="space-y-2 px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-warning" />
                      <span className="font-mono text-xs font-semibold text-primary">
                        {thr.mitre_id}
                      </span>
                      <span className="text-sm font-semibold text-foreground">{thr.name}</span>
                      <span className="text-xs text-muted-foreground">({thr.tactic})</span>
                    </div>
                    <div className="w-44" onClick={(e) => e.stopPropagation()}>
                      <Select
                        variant="compact"
                        ariaLabel={`Mitigation status for ${thr.mitre_id}`}
                        value={thr.mitigation_status}
                        options={toSelectOptions([
                          "Mitigated",
                          "Partially mitigated",
                          "Exposed",
                        ])}
                        onChange={async (val) => {
                          try {
                            await api.updateThreat(thr.id, { mitigation_status: val });
                            bump();
                            toast(`${thr.mitre_id} mitigation → ${val}`);
                          } catch (err) {
                            toast(
                              err instanceof Error ? err.message : "Failed to update threat",
                              "error",
                            );
                          }
                        }}
                      />
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">{thr.notes}</p>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-muted-foreground">
                      Countered by:
                    </span>
                    {thr.mapped_controls.map((c) => (
                      <Badge
                        key={c}
                        variant="secondary"
                        className="font-mono text-[11px] font-normal"
                      >
                        {c}
                      </Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      <RecordPreviewDrawer
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        positionLabel={
          previewTarget
            ? (() => {
                const list = previewTarget.kind === "poam" ? poams : risks;
                const idx = list.findIndex((x) => x.id === previewTarget.id);
                return idx >= 0 ? `${idx + 1} of ${list.length}` : undefined;
              })()
            : undefined
        }
        onPrev={(() => {
          if (!previewTarget) return undefined;
          const list = previewTarget.kind === "poam" ? poams : risks;
          const idx = list.findIndex((x) => x.id === previewTarget.id);
          return idx > 0
            ? () => setPreviewTarget({ kind: previewTarget.kind, id: list[idx - 1].id })
            : undefined;
        })()}
        onNext={(() => {
          if (!previewTarget) return undefined;
          const list = previewTarget.kind === "poam" ? poams : risks;
          const idx = list.findIndex((x) => x.id === previewTarget.id);
          return idx >= 0 && idx < list.length - 1
            ? () => setPreviewTarget({ kind: previewTarget.kind, id: list[idx + 1].id })
            : undefined;
        })()}
      />

      <Dialog
        open={newPoamOpen}
        onClose={() => setNewPoamOpen(false)}
        title="Create POA&M item"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setNewPoamOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form="new-poam-form" size="sm">
              Create POA&amp;M
            </Button>
          </>
        }
      >
        <form id="new-poam-form" onSubmit={handleCreatePoam} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="poam-title" className="text-xs">
              Title
            </Label>
            <Input
              id="poam-title"
              type="text"
              required
              value={pTitle}
              onChange={(e) => setPTitle(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="poam-ctl" className="text-xs">
                Control
              </Label>
              <Input
                id="poam-ctl"
                type="text"
                value={pCtl}
                onChange={(e) => setPCtl(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Severity</Label>
              <Select
                value={pSev}
                onChange={setPSev}
                options={toSelectOptions(FINDING_SEVERITIES)}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Owner</Label>
              <Select
                value={pOwner}
                onChange={setPOwner}
                options={users.map((u) => ({ value: u.name, label: u.name }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Due date</Label>
              <DatePicker value={pDue} onChange={setPDue} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="poam-ms" className="text-xs">
              Milestones
            </Label>
            <Textarea
              id="poam-ms"
              rows={3}
              value={pMilestones}
              onChange={(e) => setPMilestones(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={newRiskOpen}
        onClose={() => setNewRiskOpen(false)}
        title="Create risk"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setNewRiskOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form="new-risk-form" size="sm">
              Create risk
            </Button>
          </>
        }
      >
        <form id="new-risk-form" onSubmit={handleCreateRisk} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="risk-title" className="text-xs">
              Risk statement
            </Label>
            <Input
              id="risk-title"
              type="text"
              required
              value={rTitle}
              onChange={(e) => setRTitle(e.target.value)}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Likelihood</Label>
              <Select
                value={rLikelihood}
                onChange={setRLikelihood}
                options={toSelectOptions(RISK_LEVEL_5)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Impact</Label>
              <Select
                value={rImpact}
                onChange={setRImpact}
                options={toSelectOptions(RISK_LEVEL_5)}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Computed severity</Label>
              <div className="flex h-9 items-center rounded-md border border-border bg-muted/40 px-3">
                <StatusBadge label={computedRiskSev} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Risk response</Label>
              <Select
                value={rResponse}
                onChange={setRResponse}
                options={toSelectOptions(RISK_RESPONSES)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="risk-ctl" className="text-xs">
                Control
              </Label>
              <Input
                id="risk-ctl"
                type="text"
                value={rCtl}
                onChange={(e) => setRCtl(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="risk-rat" className="text-xs">
              Mitigation rationale
            </Label>
            <Textarea
              id="risk-rat"
              rows={2}
              value={rRationale}
              onChange={(e) => setRRationale(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={attackOpen}
        onClose={() => setAttackOpen(false)}
        title="Add threat from MITRE ATT&CK catalog"
        footer={
          <Button type="button" variant="outline" size="sm" onClick={() => setAttackOpen(false)}>
            Done
          </Button>
        }
      >
        <div className="space-y-3">
          <Input
            value={attackSearch}
            onChange={(e) => setAttackSearch(e.target.value)}
            placeholder="Search by ATT&CK ID, technique, or tactic (e.g. T1190, Initial Access)…"
            className="h-9 text-xs"
          />
          <div className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {attackCatalog
              .filter((t) => {
                const q = attackSearch.trim().toLowerCase();
                if (!q) return true;
                return (
                  t.technique_id.toLowerCase().includes(q) ||
                  t.name.toLowerCase().includes(q) ||
                  t.tactic.toLowerCase().includes(q)
                );
              })
              .slice(0, 40)
              .map((t) => {
                const exists = threats.some((x) => x.mitre_id === t.technique_id);
                return (
                  <div
                    key={t.technique_id}
                    className="flex items-start justify-between gap-3 px-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-primary">
                          {t.technique_id}
                        </span>
                        <span className="font-semibold text-foreground">{t.name}</span>
                        <Badge variant="secondary" className="text-[10.5px]">
                          {t.tactic}
                        </Badge>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
                        {t.description}
                      </p>
                      {t.mapped_controls.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {t.mapped_controls.slice(0, 6).map((c) => (
                            <Badge
                              key={c}
                              variant="outline"
                              className="font-mono text-[10px] font-normal"
                            >
                              {c}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={exists || addingTechId === t.technique_id}
                      onClick={async () => {
                        setAddingTechId(t.technique_id);
                        try {
                          await api.createThreat(activeProgramId, {
                            mitre_id: t.technique_id,
                            name: t.name,
                            tactic: t.tactic,
                            mapped_controls: t.mapped_controls,
                            notes: t.description.slice(0, 240),
                          });
                          toast(`Added ${t.technique_id} · ${t.name}`);
                          bump();
                        } catch (err) {
                          toast(
                            err instanceof Error ? err.message : "Failed to add threat",
                            "error",
                          );
                        } finally {
                          setAddingTechId(null);
                        }
                      }}
                      className="shrink-0"
                    >
                      {exists ? "Added" : addingTechId === t.technique_id ? "Adding…" : "Add"}
                    </Button>
                  </div>
                );
              })}
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletePoamTarget)}
        title={deletePoamTarget ? `Delete ${deletePoamTarget.code}?` : "Delete POA&M?"}
        message="This permanently removes the POA&M item."
        confirmLabel="Delete POA&M"
        tone="danger"
        onCancel={() => setDeletePoamTarget(null)}
        onConfirm={async () => {
          if (!deletePoamTarget) return;
          try {
            await api.deletePoam(deletePoamTarget.id);
            toast(`Deleted ${deletePoamTarget.code}`);
            setDeletePoamTarget(null);
            bump();
          } catch (err) {
            toast(err instanceof Error ? err.message : "Failed to delete POA&M", "error");
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteRiskTarget)}
        title={deleteRiskTarget ? `Delete risk "${deleteRiskTarget.title}"?` : "Delete risk?"}
        message="This permanently removes the risk register entry."
        confirmLabel="Delete risk"
        tone="danger"
        onCancel={() => setDeleteRiskTarget(null)}
        onConfirm={async () => {
          if (!deleteRiskTarget) return;
          try {
            await api.deleteRisk(deleteRiskTarget.id);
            toast("Deleted risk");
            setDeleteRiskTarget(null);
            bump();
          } catch (err) {
            toast(err instanceof Error ? err.message : "Failed to delete risk", "error");
          }
        }}
      />
    </div>
  );
}
