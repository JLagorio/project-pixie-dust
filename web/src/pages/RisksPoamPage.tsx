import React, { useEffect, useState } from "react";
import { CheckCircle2, Plus, ShieldAlert, Trash2, X } from "lucide-react";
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
import {
  FINDING_SEVERITIES,
  POAM_STATUSES,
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
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [poamFilters, setPoamFilters] = useState<Record<string, string>>({});

  const [newPoamOpen, setNewPoamOpen] = useState(false);
  const [pTitle, setPTitle] = useState("");
  const [pCtl, setPCtl] = useState("SI-2");
  const [pSev, setPSev] = useState("High");
  const [pOwner, setPOwner] = useState(actor);
  const [pDue, setPDue] = useState("");
  const [pMilestones, setPMilestones] = useState("");

  const [newRiskOpen, setNewRiskOpen] = useState(false);
  const [rTitle, setRTitle] = useState("");
  const [rSev, setRSev] = useState("Moderate");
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
    void api
      .listReferenceAttackTechniques({})
      .then(setAttackCatalog)
      .catch(() => setAttackCatalog([]));
  }, [attackOpen, attackCatalog.length]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void Promise.all([
      api.listPoam(activeProgramId),
      api.listRisks(activeProgramId),
      api.listThreats(activeProgramId),
    ]).then(([p, r, t]) => {
      setPoams(p);
      setRisks(r);
      setThreats(t);
    });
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
      await api.createRisk(activeProgramId, {
        title: rTitle.trim(),
        severity: rSev,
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
      render: (p) => <span className="font-medium text-slate-900">{p.title}</span>,
    },
    {
      key: "ctl",
      header: "Control",
      nowrap: true,
      sortValue: (p) => p.control_code,
      render: (p) => (
        <span className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-[#4a4f5c]">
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
                      await api.updatePoam(p.id, { status: "Completed" });
                      toast(`${p.code} completed`);
                      bump();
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
      render: (r) => <span className="font-medium text-slate-900">{r.title}</span>,
    },
    {
      key: "ao",
      header: "AO decision",
      sortValue: (r) => r.ao_decision || "",
      render: (r) => (
        <span className="text-xs text-slate-600">{r.ao_decision || "Pending"}</span>
      ),
    },
    {
      key: "ctl",
      header: "Control",
      nowrap: true,
      sortValue: (r) => r.control_code,
      render: (r) => (
        <span className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-[#4a4f5c]">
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Risks &amp; POA&amp;M</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setNewRiskOpen(true)}
            className="inline-flex h-8 items-center rounded-lg border border-[#d6dae2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#fafbfc] cursor-pointer"
          >
            Create risk
          </button>
          <button
            type="button"
            onClick={() => {
              setPOwner(actor);
              setNewPoamOpen(true);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Create POA&amp;M
          </button>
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
            {total > 0 && (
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
                        ? [{ key: "Critical", label: "Critical", value: crit, color: "#d93f3d" }]
                        : []),
                      { key: "High", label: "High", value: high, color: "#e57a00" },
                      { key: "Moderate", label: "Moderate", value: mod, color: "#eab308" },
                      ...(low > 0
                        ? [{ key: "Low", label: "Low", value: low, color: "#109868" }]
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
                      { pct: completedPct, color: "#109868" },
                      { pct: inProgPct, color: "#0b5cff" },
                      { pct: openPct, color: "#e58f00" },
                    ]}
                    footerLeft={`${inProg} in progress · ${open} open`}
                    footerRight={`${total} total`}
                    insetMetrics={[
                      {
                        label: "In progress",
                        fraction: `${inProg}/${total}`,
                        pct: inProgPct,
                        barColor: "#0b5cff",
                      },
                      {
                        label: "Completed",
                        fraction: `${completed}/${total}`,
                        pct: completedPct,
                        barColor: "#109868",
                      },
                    ]}
                  />
                </div>
              </div>
            )}

            <DataTable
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
                  href: `/api/programs/${encodeURIComponent(activeProgramId)}/export/poam`,
                },
                {
                  label: "OSCAL POA&M (JSON)",
                  href: `/api/programs/${encodeURIComponent(activeProgramId)}/poam/export/oscal`,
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
          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  5×5 Risk Matrix (Likelihood × Impact)
                </h2>
                <p className="text-xs text-slate-500">
                  Click any cell to filter the risk register below by Likelihood &amp; Impact pair.
                </p>
              </div>
              {matrixFilter && (
                <button
                  type="button"
                  onClick={() => setMatrixFilter(null)}
                  className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 cursor-pointer"
                >
                  <X className="h-3 w-3" />
                  Clear matrix filter ({matrixFilter.likelihood} × {matrixFilter.impact})
                </button>
              )}
            </div>
            {(() => {
              const levels = ["Very Low", "Low", "Moderate", "High", "Very High"];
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
                if (score >= 16) return "bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100";
                if (score >= 9) return "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100";
                if (score >= 4) return "bg-yellow-50/70 border-yellow-200 text-yellow-800 hover:bg-yellow-100";
                return "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100";
              };
              return (
                <div className="overflow-x-auto">
                  <div className="min-w-[520px] grid grid-cols-6 gap-1.5 text-center text-xs">
                    <div className="flex items-center justify-center font-semibold text-slate-500">
                      L ↓ / I →
                    </div>
                    {levels.map((imp) => (
                      <div key={imp} className="py-1 font-semibold text-slate-600">
                        {imp}
                      </div>
                    ))}
                    {[...levels].reverse().map((lik, revIdx) => {
                      const li = 4 - revIdx;
                      return (
                        <React.Fragment key={lik}>
                          <div className="flex items-center justify-end pr-2 font-semibold text-slate-600">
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
                                )} ${active ? "ring-2 ring-blue-600 ring-offset-1" : ""}`}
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
          </div>

          <DataTable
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
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
            <span className="text-xs text-slate-600">
              Program threat model mapped to NIST SP 800-53 controls ({threats.length} technique(s)).
            </span>
            <button
              type="button"
              onClick={() => setAttackOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add from MITRE ATT&amp;CK Catalog
            </button>
          </div>
          {threats.map((thr) => (
            <div key={thr.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-amber-600" />
                  <span className="font-mono text-xs font-semibold text-blue-700">{thr.mitre_id}</span>
                  <span className="text-sm font-semibold text-slate-900">{thr.name}</span>
                  <span className="text-xs text-slate-500">({thr.tactic})</span>
                </div>
                <div className="w-44">
                  <Select
                    variant="compact"
                    ariaLabel={`Mitigation status for ${thr.mitre_id}`}
                    value={thr.mitigation_status}
                    options={["Mitigated", "Partially mitigated", "Exposed"].map((v) => ({
                      value: v,
                      label: v,
                    }))}
                    onChange={async (val) => {
                      await api.updateThreat(thr.id, { mitigation_status: val });
                      bump();
                      toast(`${thr.mitre_id} mitigation → ${val}`);
                    }}
                  />
                </div>
              </div>
              <p className="text-xs text-slate-600">{thr.notes}</p>
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="shrink-0 whitespace-nowrap text-[11px] font-medium text-slate-500">Countered by:</span>
                {thr.mapped_controls.map((c) => (
                  <span key={c} className="shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2 py-0.5 font-mono text-[11px] text-[#4a4f5c]">
                    {c}
                  </span>
                ))}
              </div>
            </div>
          ))}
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
            <button
              type="button"
              onClick={() => setNewPoamOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-poam-form"
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Create POA&amp;M
            </button>
          </>
        }
      >
        <form id="new-poam-form" onSubmit={handleCreatePoam} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
            <input
              type="text"
              required
              value={pTitle}
              onChange={(e) => setPTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Control</label>
              <input
                type="text"
                value={pCtl}
                onChange={(e) => setPCtl(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Severity</label>
              <Select
                value={pSev}
                onChange={setPSev}
                options={toSelectOptions(FINDING_SEVERITIES)}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Owner</label>
              <Select
                value={pOwner}
                onChange={setPOwner}
                options={users.map((u) => ({ value: u.name, label: u.name }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Due date</label>
              <DatePicker value={pDue} onChange={setPDue} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Milestones</label>
            <textarea
              rows={3}
              value={pMilestones}
              onChange={(e) => setPMilestones(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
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
            <button
              type="button"
              onClick={() => setNewRiskOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-risk-form"
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Create risk
            </button>
          </>
        }
      >
        <form id="new-risk-form" onSubmit={handleCreateRisk} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Risk statement</label>
            <input
              type="text"
              required
              value={rTitle}
              onChange={(e) => setRTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Severity</label>
              <Select
                value={rSev}
                onChange={setRSev}
                options={toSelectOptions(FINDING_SEVERITIES)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Control</label>
              <input
                type="text"
                value={rCtl}
                onChange={(e) => setRCtl(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Mitigation rationale
            </label>
            <textarea
              rows={2}
              value={rRationale}
              onChange={(e) => setRRationale(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={attackOpen}
        onClose={() => setAttackOpen(false)}
        title="Add threat from MITRE ATT&CK catalog"
      >
        <div className="space-y-3">
          <input
            value={attackSearch}
            onChange={(e) => setAttackSearch(e.target.value)}
            placeholder="Search by ATT&CK ID, technique, or tactic (e.g. T1190, Initial Access)…"
            className="h-9 w-full rounded-lg border border-slate-200 px-3 text-xs focus:border-blue-500 focus:outline-none"
          />
          <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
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
                        <span className="font-mono font-semibold text-blue-700">
                          {t.technique_id}
                        </span>
                        <span className="font-semibold text-slate-900">{t.name}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] text-slate-600">
                          {t.tactic}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">
                        {t.description}
                      </p>
                      {t.mapped_controls.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {t.mapped_controls.slice(0, 6).map((c) => (
                            <span
                              key={c}
                              className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                            >
                              {c}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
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
                          toast(err instanceof Error ? err.message : "Failed to add threat", "error");
                        } finally {
                          setAddingTechId(null);
                        }
                      }}
                      className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-1 text-[11px] font-semibold text-slate-800 hover:border-blue-500 hover:text-blue-600 disabled:opacity-50 cursor-pointer"
                    >
                      {exists ? "Added" : addingTechId === t.technique_id ? "Adding…" : "Add"}
                    </button>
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
