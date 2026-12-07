import React, { useEffect, useState } from "react";
import { PauseCircle, Play, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { Assessment, ConMonCheck, CyberTeCampaign, Finding } from "../types";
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
import { FINDING_KINDS, FINDING_SEVERITIES, FINDING_STATUSES, toSelectOptions } from "../lib/vocabulary";

type AsmtTab = "findings" | "assessments" | "cyber-te" | "conmon";

export function AssessmentsFindingsPage({ initialTab = "findings" }: { initialTab?: AsmtTab }) {
  const { activeProgramId, activeProgram, actor, users, toast, bump, revision, navigate } = useApp();
  const [tab, setTab] = useState<AsmtTab>(initialTab);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [cyberTe, setCyberTe] = useState<CyberTeCampaign[]>([]);
  const [conmon, setConmon] = useState<ConMonCheck[]>([]);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [findingFilters, setFindingFilters] = useState<Record<string, string>>({});

  const [newFndOpen, setNewFndOpen] = useState(false);
  const [fTitle, setFTitle] = useState("");
  const [fKind, setFKind] = useState("Operational issue");
  const [fSev, setFSev] = useState("High");
  const [fCtl, setFCtl] = useState("SI-2");
  const [fAsset, setFAsset] = useState("Mission Computer (LRU-001)");
  const [fOwner, setFOwner] = useState(actor);
  const [fDue, setFDue] = useState("");
  const [fDesc, setFDesc] = useState("");
  const [fAssessmentId, setFAssessmentId] = useState("");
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
  const [csaChecked, setCsaChecked] = useState<Record<string, boolean>>({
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
  });

  const [newAsmtOpen, setNewAsmtOpen] = useState(false);
  const [aTitle, setATitle] = useState("");
  const [aKind, setAKind] = useState("SCA Assessment");
  const [aLead, setALead] = useState("D. Okafor");
  const [aStart, setAStart] = useState("");
  const [aEnd, setAEnd] = useState("");

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void Promise.all([
      api.listAssessments(activeProgramId),
      api.listFindings(activeProgramId),
      api.listCyberTe(activeProgramId),
      api.listConMon(activeProgramId),
      api.listConMonRuns(activeProgramId),
    ]).then(([a, f, cte, cm, runs]) => {
      setAssessments(a);
      setFindings(f);
      setCyberTe(cte);
      setConmon(cm);
      setConmonRuns(runs);
    });
  }, [activeProgramId, revision]);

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
      });
      setNewFndOpen(false);
      setFTitle("");
      setFDesc("");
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
      });
      setNewAsmtOpen(false);
      setATitle("");
      toast("Assessment campaign scheduled");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const fColumns: ColumnDef<Finding>[] = [
    {
      key: "title",
      header: "Finding",
      sortValue: (f) => f.title,
      className: "max-w-[220px]",
      render: (f) => <span className="font-medium text-[#1f2128]">{f.title}</span>,
    },
    {
      key: "kind",
      header: "Kind",
      nowrap: true,
      defaultHidden: true,
      sortValue: (f) => f.kind,
      className: "max-w-[140px]",
      render: (f) => <span className="text-[12.5px] text-[#5e6370]">{f.kind}</span>,
    },
    {
      key: "asset",
      header: "Asset",
      nowrap: true,
      sortValue: (f) => f.asset,
      className: "max-w-[125px]",
      render: (f) => <span className="text-[12.5px] text-[#5e6370]">{f.asset}</span>,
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
        <span className="shrink-0 whitespace-nowrap font-mono text-xs font-medium text-[#4a4f5c]">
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
                      setDeactReason("");
                      setReactivateOn("");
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
      render: (a) => <span className="font-medium text-slate-900">{a.title}</span>,
    },
    {
      key: "kind",
      header: "Type",
      nowrap: true,
      sortValue: (a) => a.kind,
      render: (a) => <span className="whitespace-nowrap text-xs text-slate-600">{a.kind}</span>,
    },
    {
      key: "lead",
      header: "Lead assessor",
      nowrap: true,
      sortValue: (a) => a.lead_assessor,
      render: (a) => <span className="whitespace-nowrap text-xs text-slate-700">{a.lead_assessor}</span>,
    },
    {
      key: "window",
      header: "Window",
      nowrap: true,
      sortValue: (a) => a.window_start,
      render: (a) => (
        <span className="num whitespace-nowrap text-[12.5px] text-[#5e6370]">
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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setNewAsmtOpen(true)}
            className="inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg border border-[#d6dae2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#fafbfc] cursor-pointer"
          >
            Schedule assessment
          </button>
          <button
            type="button"
            onClick={() => {
              setFOwner(actor);
              setNewFndOpen(true);
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Log finding
          </button>
        </div>
      </div>

      <LineTabs
        ariaLabel="Assessments and findings views"
        tabs={[
          { id: "findings" as AsmtTab, label: "Findings", count: findings.length },
          { id: "assessments" as AsmtTab, label: "Assessments", count: assessments.length },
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

      {tab === "findings" && (() => {
        const critCount = findings.filter((f) => f.severity === "Critical").length;
        const highCount = findings.filter((f) => f.severity === "High").length;
        const modCount = findings.filter((f) => f.severity === "Moderate").length;
        const lowCount = findings.filter((f) => f.severity === "Low").length;
        const openCount = findings.filter((f) => f.status === "Open").length;
        const remCount = findings.filter((f) => f.status === "In remediation").length;
        const closedCount = findings.filter((f) =>
          ["Closed", "Fixed", "Accepted", "Deactivated"].includes(f.status),
        ).length;
        const total = findings.length;
        const openPct = total ? Math.round((openCount / total) * 100) : 0;
        const remPct = total ? Math.round((remCount / total) * 100) : 0;
        const closedPct = total ? Math.round((closedCount / total) * 100) : 0;
        const critHigh = critCount + highCount;
        const critHighPct = total ? Math.round((critHigh / total) * 100) : 0;

        return (
          <div className="space-y-4">
            {total > 0 && (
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
                      { key: "Critical", label: "Critical", value: critCount, color: "#d93f3d" },
                      { key: "High", label: "High", value: highCount, color: "#e57a00" },
                      { key: "Moderate", label: "Moderate", value: modCount, color: "#eab308" },
                      ...(lowCount > 0
                        ? [{ key: "Low", label: "Low", value: lowCount, color: "#109868" }]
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
                      { pct: closedPct, color: "#109868" },
                      { pct: remPct, color: "#e58f00" },
                      { pct: openPct, color: "#d93f3d" },
                    ]}
                    footerLeft={`${openCount} open · ${remCount} in remediation`}
                    footerRight={`${total} total`}
                    insetMetrics={[
                      {
                        label: "Critical & High share",
                        fraction: `${critHigh}/${total}`,
                        pct: critHighPct,
                        barColor: "#d93f3d",
                      },
                      {
                        label: "Resolved",
                        fraction: `${closedCount}/${total}`,
                        pct: closedPct,
                        barColor: "#109868",
                      },
                    ]}
                  />
                </div>
              </div>
            )}

            <DataTable
              rows={findings}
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
        <DataTable
          rows={assessments}
          rowKey={(a) => a.id}
          columns={aColumns}
          searchPlaceholder="Search assessments…"
          searchText={(a) => `${a.title} ${a.kind} ${a.lead_assessor}`}
          onRowClick={(a) => navigate(`/assessments/${encodeURIComponent(a.id)}`)}
          onPreview={(a) => setPreviewTarget({ kind: "assessment", id: a.id })}
          previewLabel={(a) => `Preview ${a.title}`}
        />
      )}

      {tab === "cyber-te" && (
        <div className="space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  DoD 6-Phase Cyber DT&amp;E / OT&amp;E Campaign Progression
                </h2>
                <p className="text-xs text-slate-500">
                  IATT prerequisite gate required prior to Phase 4 Adversarial Cyber DT&amp;E and Phase 5 OT&amp;E.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
                <ShieldCheck className="h-3.5 w-3.5" />
                IATT Prerequisite: {activeProgram?.program.rmf_step || "Monitor"}
              </span>
            </div>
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
                        ? "border-blue-200 bg-blue-50/50"
                        : "border-slate-200 bg-slate-50/60"
                    }`}
                  >
                    <div className="font-mono text-[10.5px] font-semibold text-blue-700">{step.key}</div>
                    <div className="mt-0.5 font-semibold text-slate-900">{step.name}</div>
                    <div className="text-[11px] text-slate-500">{step.desc}</div>
                    <div className="mt-2">
                      <StatusBadge label={matched?.status || "Planned"} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {cyberTe.map((ev) => (
              <div key={ev.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-blue-700">{ev.code} · {ev.event_type}</div>
                    <div className="mt-0.5 text-sm font-semibold text-slate-900">{ev.phase}</div>
                  </div>
                  <StatusBadge label={ev.status} />
                </div>
                <div className="text-xs font-medium text-slate-800">{ev.title}</div>
                <p className="text-xs text-slate-500">{ev.summary}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500">
                  <span>Lead: {ev.lead}</span>
                  <span>{ev.findings_count} findings</span>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">
                DOT&amp;E 10 Cybersecurity Attributes (CSAs) Verification
              </h3>
              <span className="text-xs text-slate-500">
                {Object.values(csaChecked).filter(Boolean).length} / 10 assessed
              </span>
            </div>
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
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-800 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(csaChecked[csa.id])}
                    onChange={() =>
                      setCsaChecked((prev) => ({ ...prev, [csa.id]: !prev[csa.id] }))
                    }
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
                  />
                  <span>{csa.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "conmon" && (
        <div className="space-y-5">
          <div className="space-y-3">
            {conmon.map((chk) => (
              <div key={chk.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-5 py-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-blue-700">{chk.code}</span>
                    <span className="text-sm font-semibold text-slate-900">{chk.title}</span>
                    <StatusBadge label={chk.result === "Pass" ? "Accepted" : chk.result === "Fail" ? "Fail" : "Pending"} />
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {chk.frequency} · {chk.automation_source} · Control {chk.control_code} · Last run {chk.last_run} · Next due {chk.next_due}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setConmonResult(chk.result === "Fail" ? "Fail" : "Pass");
                    setConmonModal(chk);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
                >
                  <Play className="h-3 w-3" />
                  Record check run
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Recent ConMon run history ({conmonRuns.length})
            </h3>
            {conmonRuns.length === 0 ? (
              <p className="text-xs text-slate-500">No automated or manual check runs logged yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-3 font-medium">Check</th>
                      <th className="py-2 pr-3 font-medium">Run Date</th>
                      <th className="py-2 pr-3 font-medium">Result</th>
                      <th className="py-2 pr-3 font-medium">Summary</th>
                      <th className="py-2 font-medium">Recorded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {conmonRuns.map((run) => (
                      <tr key={run.id}>
                        <td className="py-2 pr-3 font-mono font-semibold text-blue-700">
                          {run.check_code}
                        </td>
                        <td className="py-2 pr-3 text-slate-600">{run.run_date.slice(0, 10)}</td>
                        <td className="py-2 pr-3">
                          <StatusBadge
                            label={run.result === "Pass" ? "Accepted" : run.result === "Fail" ? "Fail" : run.result}
                          />
                        </td>
                        <td className="py-2 pr-3 text-slate-700">{run.summary || run.check_title}</td>
                        <td className="py-2 text-slate-600">{run.recorded_by}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <Dialog
        open={newFndOpen}
        onClose={() => setNewFndOpen(false)}
        title="Log finding"
        footer={
          <>
            <button
              type="button"
              onClick={() => setNewFndOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-fnd-form"
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Create finding
            </button>
          </>
        }
      >
        <form id="new-fnd-form" onSubmit={handleCreateFinding} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
            <input
              type="text"
              required
              value={fTitle}
              onChange={(e) => setFTitle(e.target.value)}
              placeholder="Unencrypted debug telemetry port open"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Kind</label>
              <Select
                value={fKind}
                onChange={setFKind}
                options={toSelectOptions(FINDING_KINDS)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Severity</label>
              <Select
                value={fSev}
                onChange={setFSev}
                options={toSelectOptions(FINDING_SEVERITIES)}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Linked assessment (optional)
            </label>
            <Select
              value={fAssessmentId}
              onChange={setFAssessmentId}
              options={[
                { value: "", label: "Unlinked / operational issue" },
                ...assessments.map((a) => ({ value: a.id, label: `${a.title} (${a.status})` })),
              ]}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Control code</label>
              <input
                type="text"
                value={fCtl}
                onChange={(e) => setFCtl(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Asset</label>
              <input
                type="text"
                value={fAsset}
                onChange={(e) => setFAsset(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Owner</label>
              <Select
                value={fOwner}
                onChange={setFOwner}
                options={users.map((u) => ({ value: u.name, label: u.name }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Due date (blank = SLA default)
              </label>
              <DatePicker value={fDue} onChange={setFDue} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <textarea
              rows={2}
              value={fDesc}
              onChange={(e) => setFDesc(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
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
            <button
              type="button"
              onClick={() => setNewAsmtOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="new-asmt-form"
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Schedule
            </button>
          </>
        }
      >
        <form id="new-asmt-form" onSubmit={handleCreateAssessment} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
            <input
              type="text"
              required
              value={aTitle}
              onChange={(e) => setATitle(e.target.value)}
              placeholder="Increment 3 Delta SCA Verification"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Type</label>
              <Select
                value={aKind}
                onChange={setAKind}
                options={["SCA Assessment", "Cyber DT&E", "Annual ConMon", "Delta Assessment"].map(
                  (v) => ({ value: v, label: v }),
                )}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Lead assessor</label>
              <Select
                value={aLead}
                onChange={setALead}
                options={users.map((u) => ({ value: u.name, label: u.name }))}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Start date</label>
              <DatePicker value={aStart} onChange={setAStart} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">End date</label>
              <DatePicker value={aEnd} onChange={setAEnd} />
            </div>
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
            <button
              type="button"
              onClick={() => setConmonModal(null)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!conmonModal) return;
                try {
                  await api.updateConMon(conmonModal.id, { result: conmonResult, record_run: true });
                  toast(`Recorded ${conmonResult} run for ${conmonModal.code}`);
                  setConmonModal(null);
                  bump();
                } catch (err) {
                  toast(err instanceof Error ? err.message : "Failed to record run", "error");
                }
              }}
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Save check result
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Check result</label>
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
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              Control {conmonModal.control_code} · Cadence {conmonModal.frequency} · Next due auto-advances on save.
            </div>
          )}
        </div>
      </Dialog>

      <Dialog
        open={Boolean(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
        title={deactivateTarget ? `Deactivate / Defer · ${deactivateTarget.title}` : "Deactivate finding"}
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeactivateTarget(null)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!deactivateTarget || !deactReason.trim()) return;
                try {
                  await api.updateFinding(deactivateTarget.id, {
                    status: "Deactivated",
                    deactivated_reason: deactReason.trim(),
                    reactivate_on: reactivateOn || undefined,
                  });
                  toast("Finding deactivated / deferred");
                  setDeactivateTarget(null);
                  bump();
                } catch (err) {
                  toast(err instanceof Error ? err.message : "Failed to deactivate finding", "error");
                }
              }}
              className="rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Confirm deactivation
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Justification / deactivation reason
            </label>
            <textarea
              rows={3}
              required
              value={deactReason}
              onChange={(e) => setDeactReason(e.target.value)}
              placeholder="e.g. Compensating firewall ACL in place pending firmware drop v4.2"
              className="w-full rounded-lg border border-slate-200 p-2.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Scheduled reactivation date (optional)
            </label>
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
