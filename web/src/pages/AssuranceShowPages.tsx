import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import {
  ArtifactDocumentViewer,
  SourceSystemBadge,
} from "../components/primitives/ArtifactDocumentViewer";
import { CommentsThread } from "../components/primitives/CommentsThread";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { Dialog } from "../components/primitives/Dialog";
import {
  EditableDate,
  EditableProse,
  EditableSelect,
  EditableText,
} from "../components/primitives/Editable";
import { FederatedEvidenceModal } from "../components/primitives/FederatedEvidenceExplorer";
import {
  AsideLayout,
  AuditTimelineCard,
  DetailsCard,
  NextStepBanner,
  RecordPageHeader,
  TraceBand,
  type ChainStageKey,
  type TraceStageItem,
} from "../components/primitives/RecordLayout";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { MappedElementsStack } from "../components/primitives/RelatedRecordsCard";
import { StatusBadge } from "../components/primitives/StatusBadge";
import {
  ASSESSMENT_STATUSES,
  ASSET_STATUSES,
  CONTROL_ASMT_STATUSES,
  CONTROL_BASELINE_STATUSES,
  CONTROL_IMPL_STATUSES,
  CONTROL_RESPONSIBILITIES,
  DOC_STATUSES,
  EVIDENCE_KINDS,
  FINDING_SEVERITIES,
  FINDING_STATUSES,
  POAM_STATUSES,
  REQUIREMENT_STATUSES,
  RISK_AO_DECISIONS,
  RISK_STATUSES,
  SBOM_STATUSES,
  STIG_STATUSES,
  toSelectOptions,
} from "../lib/vocabulary";
import type {
  Assessment,
  Control,
  Evidence,
  Finding,
  InventoryAsset,
  PoamItem,
  PolicyRecord,
  RecordDetailBundle,
  Requirement,
  Risk,
  SecurityPlanRecord,
  StigRule,
  SystemRecord,
} from "../types";

const toOptions = (opts: readonly string[]) => toSelectOptions(opts);

export function useRecordBundle<T>(kind: string, id: string, scopeByProgram = true) {
  const { activeProgramId, revision, setActiveRecordBundle } = useApp();
  const [bundle, setBundle] = useState<RecordDetailBundle<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getRecordDetail<T>(kind, id, scopeByProgram ? activeProgramId || undefined : undefined)
      .then((res) => {
        if (!cancelled) {
          setBundle(res);
          setActiveRecordBundle(res as RecordDetailBundle<unknown>);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load record");
          setActiveRecordBundle(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [kind, id, scopeByProgram, activeProgramId, revision, setActiveRecordBundle]);

  useEffect(() => {
    return () => setActiveRecordBundle(null);
  }, [setActiveRecordBundle]);

  return { bundle, loading, error };
}

export function RecordLoadShell({
  loading,
  error,
  backRoute,
  backLabel,
}: {
  loading: boolean;
  error: string | null;
  backRoute: string;
  backLabel: string;
}) {
  const { navigate } = useApp();
  if (loading) {
    return (
      <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-8 text-[13.5px] text-[#6e7380]">
        Loading record…
      </div>
    );
  }
  return (
    <div className="space-y-3 rounded-[12px] border border-[#e3e5e9] bg-white p-6">
      <div className="text-[15px] font-semibold text-[#1f2128]">Record not available</div>
      <p className="text-[13px] text-[#6e7380]">
        {error || "The requested record could not be loaded."}
      </p>
      <button
        type="button"
        onClick={() => navigate(backRoute)}
        className="rounded-lg bg-[#e8efff] px-3.5 py-1.5 text-[12.5px] font-semibold text-[#0b5cff] hover:bg-[#dbe6ff] cursor-pointer"
      >
        {backLabel}
      </button>
    </div>
  );
}

export function buildChainStages(
  bundle: RecordDetailBundle<unknown>,
  activeStage: ChainStageKey,
): TraceStageItem[] {
  const firstSys = (bundle.systems || [])[0];
  const firstReq = bundle.requirements[0];
  const firstCtl = bundle.controls[0];
  const firstEv = bundle.evidence[0];
  const firstFnd = bundle.findings[0];
  const firstPoam = bundle.poam_items[0];
  const firstRisk = bundle.risks[0];
  const includeSystem = activeStage === "system" || (bundle.systems || []).length > 0;
  return [
    ...(includeSystem
      ? [
          {
            key: "system" as const,
            label: "System",
            count: (bundle.systems || []).length,
            detail: firstSys ? `${firstSys.code} · ${firstSys.name}` : "Program scope",
          },
        ]
      : []),
    {
      key: "requirement",
      label: "Requirements",
      count: bundle.requirements.length,
      detail: firstReq ? firstReq.title : "None linked",
    },
    {
      key: "control",
      label: "Controls",
      count: bundle.controls.length,
      detail: firstCtl ? `${firstCtl.code} · ${firstCtl.title}` : "None linked",
    },
    {
      key: "evidence",
      label: "Evidence",
      count: bundle.evidence.length,
      detail: firstEv ? firstEv.title : "None uploaded",
    },
    {
      key: "finding",
      label: "Findings",
      count: bundle.findings.length,
      detail: firstFnd ? firstFnd.title : "None open",
    },
    {
      key: "poam",
      label: "POA&M",
      count: bundle.poam_items.length,
      detail: firstPoam ? firstPoam.title : "None linked",
    },
    {
      key: "risk",
      label: "Risks",
      count: bundle.risks.length,
      detail: firstRisk ? firstRisk.title : "None linked",
    },
  ];
}

function MappedElementsSection({
  bundle,
  title = "Mapped elements",
}: {
  bundle: RecordDetailBundle<unknown>;
  title?: string;
}) {
  const { navigate } = useApp();
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-[#1f2128]">{title}</h2>
        <span className="text-[12px] text-[#6e7380]">
          Click any item to preview in place · Use ↗ to open full page
        </span>
      </div>
      <MappedElementsStack
        bundle={bundle}
        onOpenRecord={(item) => setPreview({ kind: item.kind, id: item.id })}
        onPreviewRecord={(item) => setPreview({ kind: item.kind, id: item.id })}
        onOpenFullRecord={(item) => navigate(item.route)}
      />
      <RecordPreviewDrawer target={preview} onClose={() => setPreview(null)} />
    </section>
  );
}

/* ==================== 0. SYSTEM & SUBSYSTEM SHOW PAGE ==================== */

export function SystemShowPage({ id }: { id: string }) {
  const { activeProgramId, users, toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<SystemRecord>("system", id, true);
  const sys = bundle?.record ?? null;
  const [tab, setTab] = useState<
    "overview" | "controls" | "requirements" | "evidence" | "assets" | "findings"
  >("overview");
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [reqOpen, setReqOpen] = useState(false);
  const [reqTitle, setReqTitle] = useState("");
  const [reqStatement, setReqStatement] = useState("");
  const [reqControl, setReqControl] = useState("AC-2");
  const [assetOpen, setAssetOpen] = useState(false);
  const [assetCode, setAssetCode] = useState("");
  const [assetName, setAssetName] = useState("");
  const [assetType, setAssetType] = useState("Compute / LRU");

  if (!bundle || !sys) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/system"
        backLabel="Back to system & boundary"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveSys = async (patch: Partial<SystemRecord>, label = "System updated") => {
    try {
      await api.updateSystem(sys.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const ctlCols: ColumnDef<Control>[] = [
    {
      key: "code",
      header: "Control",
      sortValue: (c) => c.code,
      render: (c) => (
        <span className="font-mono text-xs font-semibold text-[#0b5cff]">{c.code}</span>
      ),
    },
    { key: "title", header: "Title", sortValue: (c) => c.title, render: (c) => c.title },
    {
      key: "impl",
      header: "Implementation",
      sortValue: (c) => c.implementation_status,
      render: (c) => <StatusBadge label={c.implementation_status} />,
    },
    {
      key: "asmt",
      header: "Assessment",
      sortValue: (c) => c.assessment_status,
      render: (c) => <StatusBadge label={c.assessment_status} />,
    },
    { key: "owner", header: "Owner", sortValue: (c) => c.owner, render: (c) => c.owner },
  ];

  const reqCols: ColumnDef<Requirement>[] = [
    {
      key: "code",
      header: "Ref",
      sortValue: (r) => r.code,
      render: (r) => <span className="font-mono text-xs text-[#6e7380]">{r.code}</span>,
    },
    { key: "title", header: "Requirement", sortValue: (r) => r.title, render: (r) => r.title },
    {
      key: "controls",
      header: "Controls",
      sortValue: (r) => r.control_codes.join(","),
      render: (r) => <span className="font-mono text-xs">{r.control_codes.join(", ") || "—"}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (r) => r.status,
      render: (r) => <StatusBadge label={r.status} />,
    },
  ];

  const evCols: ColumnDef<Evidence>[] = [
    {
      key: "code",
      header: "Ref",
      sortValue: (e) => e.code,
      render: (e) => <span className="font-mono text-xs text-[#6e7380]">{e.code}</span>,
    },
    { key: "title", header: "Evidence", sortValue: (e) => e.title, render: (e) => e.title },
    { key: "kind", header: "Kind", sortValue: (e) => e.kind, render: (e) => e.kind },
    {
      key: "status",
      header: "Status",
      sortValue: (e) => e.status,
      render: (e) => <StatusBadge label={e.status} />,
    },
    {
      key: "renew",
      header: "Renew by",
      sortValue: (e) => e.renew_by,
      render: (e) => <span className="num">{e.renew_by || "—"}</span>,
    },
  ];

  const assetCols: ColumnDef<InventoryAsset>[] = [
    {
      key: "code",
      header: "Asset ID",
      sortValue: (a) => a.code,
      render: (a) => <span className="font-mono text-xs text-[#6e7380]">{a.code}</span>,
    },
    {
      key: "name",
      header: "Hardware / Component",
      sortValue: (a) => a.name,
      render: (a) => a.name,
    },
    { key: "vendor", header: "Vendor", sortValue: (a) => a.vendor, render: (a) => a.vendor },
    {
      key: "sbom",
      header: "SBOM",
      sortValue: (a) => a.sbom_status,
      render: (a) => <StatusBadge label={a.sbom_status} />,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (a) => a.status,
      render: (a) => <StatusBadge label={a.status} />,
    },
  ];

  const fndCols: ColumnDef<Finding>[] = [
    { key: "title", header: "Finding", sortValue: (f) => f.title, render: (f) => f.title },
    {
      key: "severity",
      header: "Severity",
      sortValue: (f) => f.severity,
      render: (f) => <StatusBadge label={f.severity} />,
    },
    {
      key: "control",
      header: "Control",
      sortValue: (f) => f.control_code,
      render: (f) => <span className="font-mono text-xs">{f.control_code}</span>,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (f) => f.status,
      render: (f) => <StatusBadge label={f.status} />,
    },
  ];

  const stigCols: ColumnDef<StigRule>[] = [
    {
      key: "vuln",
      header: "Vuln ID",
      sortValue: (s) => s.vuln_id,
      render: (s) => <span className="font-mono text-xs text-[#6e7380]">{s.vuln_id}</span>,
    },
    { key: "title", header: "Rule", sortValue: (s) => s.title, render: (s) => s.title },
    {
      key: "severity",
      header: "Severity",
      sortValue: (s) => s.severity,
      render: (s) => <StatusBadge label={s.severity} />,
    },
    {
      key: "status",
      header: "Status",
      sortValue: (s) => s.status,
      render: (s) => <StatusBadge label={s.status} />,
    },
  ];

  const addReq = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqTitle.trim()) return;
    try {
      await api.createRequirement(sys.program_id || activeProgramId, {
        title: reqTitle.trim(),
        statement: reqStatement.trim(),
        allocated_to: sys.name,
        control_codes: reqControl.trim() ? [reqControl.trim().toUpperCase()] : [],
        owner: sys.owner || users[0]?.name || "System Owner",
      });
      setReqTitle("");
      setReqStatement("");
      setReqOpen(false);
      toast("Allocated requirement to system");
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to allocate requirement", "error");
    }
  };

  const addAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetName.trim()) return;
    try {
      await api.createInventoryAsset(sys.program_id || activeProgramId, {
        code: assetCode.trim() || undefined,
        name: assetName.trim(),
        asset_type: assetType,
        enclave: sys.name || sys.baseline_name || "Boundary Enclave",
        owner: sys.owner || users[0]?.name || "System Engineer",
      });
      setAssetCode("");
      setAssetName("");
      setAssetOpen(false);
      toast("Added hardware asset to system boundary");
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to add asset", "error");
    }
  };

  const fndStigCount = bundle.findings.length + bundle.stig_rules.length;

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "System & boundary", route: "/system" },
        ]}
        currentTrailLabel={sys.code}
        controlCode={sys.code}
        title={sys.name}
        subtitle={`${sys.kind} · Baseline ${sys.baseline_name || "Unassigned"}`}
        badges={
          <>
            <StatusBadge label={sys.status} />
            <StatusBadge label={sys.kind} />
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setReqOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#e3e5e9] bg-white px-3.5 text-[12.5px] font-semibold text-[#1f2128] hover:bg-[#f6f7f8] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Allocate requirement
            </button>
            <button
              type="button"
              onClick={() => setAssetOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#e8efff] px-3.5 text-[12.5px] font-semibold text-[#0b5cff] hover:bg-[#dbe6ff] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add asset
            </button>
          </div>
        }
        facts={[
          { label: "Baseline", value: sys.baseline_name || "Unassigned" },
          { label: "Owner", value: sys.owner || "Unassigned" },
          { label: "Boundary assets", value: bundle.inventory_assets.length },
        ]}
        tabs={[
          { key: "overview", label: "Overview" },
          { key: "controls", label: "Controls", count: bundle.controls.length },
          { key: "requirements", label: "Requirements", count: bundle.requirements.length },
          { key: "evidence", label: "Evidence", count: bundle.evidence.length },
          { key: "assets", label: "Assets", count: bundle.inventory_assets.length },
          { key: "findings", label: "Findings & STIG", count: fndStigCount },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <TraceBand stages={buildChainStages(bundle, "system")} activeStage="system" />

      {tab === "overview" && (
        <AsideLayout
          main={
            <>
              <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[#1f2128]">
                    System boundary &amp; architectural scope
                  </h2>
                  <span className="text-[11.5px] text-[#6e7380]">Click to edit · Auto-saves</span>
                </div>
                <EditableProse
                  value={sys.description}
                  ariaLabel="System description"
                  rows={4}
                  placeholder="Describe subsystem interfaces, hosted LRUs, and boundary responsibilities…"
                  onSave={(next) => saveSys({ description: next }, "Boundary scope saved")}
                />
              </div>

              <MappedElementsSection bundle={bundle} title="Mapped elements across this system" />
            </>
          }
          aside={
            <DetailsCard
              title="System details"
              rows={[
                {
                  label: "System code",
                  value: (
                    <EditableText
                      value={sys.code}
                      mono
                      ariaLabel="System code"
                      onSave={(next) => saveSys({ code: next }, "System code updated")}
                    />
                  ),
                },
                {
                  label: "Name",
                  value: (
                    <EditableText
                      value={sys.name}
                      ariaLabel="System name"
                      onSave={(next) => saveSys({ name: next }, "System name updated")}
                    />
                  ),
                },
                {
                  label: "Kind",
                  value: (
                    <EditableSelect
                      value={sys.kind}
                      ariaLabel="System kind"
                      options={toOptions(["System", "Subsystem", "Enclave", "Platform"])}
                      onSave={(next) => saveSys({ kind: next }, "Kind updated")}
                    />
                  ),
                },
                {
                  label: "Status",
                  value: (
                    <EditableSelect
                      value={sys.status}
                      ariaLabel="System status"
                      options={toOptions([
                        "Active",
                        "In Baseline",
                        "Authorized",
                        "Monitoring",
                        "Decommissioned",
                      ])}
                      renderValue={(sel) => <StatusBadge label={sel?.label || sys.status} />}
                      onSave={(next) => saveSys({ status: next }, "Status updated")}
                    />
                  ),
                },
                {
                  label: "Owner",
                  value: (
                    <EditableSelect
                      value={sys.owner}
                      ariaLabel="System owner"
                      options={users.map((u) => ({ value: u.name, label: u.name }))}
                      onSave={(next) => saveSys({ owner: next }, "Owner updated")}
                    />
                  ),
                },
                {
                  label: "Baseline",
                  value: (
                    <EditableText
                      value={sys.baseline_name}
                      ariaLabel="Baseline name"
                      onSave={(next) => saveSys({ baseline_name: next }, "Baseline updated")}
                    />
                  ),
                },
                { label: "Controls", value: bundle.controls.length },
                { label: "Requirements", value: bundle.requirements.length },
                { label: "Inventory assets", value: bundle.inventory_assets.length },
              ]}
            />
          }
        />
      )}

      {tab === "controls" && (
        <DataTable
          rows={bundle.controls}
          rowKey={(c) => c.id}
          columns={ctlCols}
          searchPlaceholder="Filter mapped controls…"
          searchText={(c) => `${c.code} ${c.title} ${c.family}`}
          onRowClick={(c) => navigate(`/controls/${encodeURIComponent(c.code)}`)}
          onPreview={(c) => setPreview({ kind: "control", id: c.id })}
        />
      )}

      {tab === "requirements" && (
        <DataTable
          rows={bundle.requirements}
          rowKey={(r) => r.id}
          columns={reqCols}
          searchPlaceholder="Filter allocated requirements…"
          searchText={(r) => `${r.code} ${r.title} ${r.allocated_to}`}
          onRowClick={(r) => navigate(`/requirements/${encodeURIComponent(r.id)}`)}
          onPreview={(r) => setPreview({ kind: "requirement", id: r.id })}
        />
      )}

      {tab === "evidence" && (
        <DataTable
          rows={bundle.evidence}
          rowKey={(e) => e.id}
          columns={evCols}
          searchPlaceholder="Filter system evidence…"
          searchText={(e) => `${e.code} ${e.title} ${e.control_code}`}
          onRowClick={(e) => navigate(`/evidence/${encodeURIComponent(e.id)}`)}
          onPreview={(e) => setPreview({ kind: "evidence", id: e.id })}
        />
      )}

      {tab === "assets" && (
        <DataTable
          rows={bundle.inventory_assets}
          rowKey={(a) => a.id}
          columns={assetCols}
          searchPlaceholder="Filter hardware & software components…"
          searchText={(a) => `${a.code} ${a.name} ${a.vendor}`}
          onRowClick={(a) => navigate(`/inventory/${encodeURIComponent(a.id)}`)}
          onPreview={(a) => setPreview({ kind: "asset", id: a.id })}
        />
      )}

      {tab === "findings" && (
        <div className="space-y-6">
          <section className="space-y-2.5">
            <h3 className="text-[15px] font-semibold text-[#1f2128]">Assessment findings</h3>
            <DataTable
              rows={bundle.findings}
              rowKey={(f) => f.id}
              columns={fndCols}
              emptyTitle="No findings associated with this system."
              onRowClick={(f) => navigate(`/findings/${encodeURIComponent(f.id)}`)}
              onPreview={(f) => setPreview({ kind: "finding", id: f.id })}
            />
          </section>
          <section className="space-y-2.5">
            <h3 className="text-[15px] font-semibold text-[#1f2128]">STIG benchmark rules</h3>
            <DataTable
              rows={bundle.stig_rules}
              rowKey={(s) => s.id}
              columns={stigCols}
              emptyTitle="No STIG benchmark rules associated with this system."
              onRowClick={(s) => navigate(`/stig/${encodeURIComponent(s.id)}`)}
              onPreview={(s) => setPreview({ kind: "stig", id: s.id })}
            />
          </section>
        </div>
      )}

      <RecordPreviewDrawer target={preview} onClose={() => setPreview(null)} />

      <Dialog
        open={reqOpen}
        onClose={() => setReqOpen(false)}
        title={`Allocate requirement to ${sys.code}`}
      >
        <form onSubmit={addReq} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Requirement title
            </label>
            <input
              required
              value={reqTitle}
              onChange={(e) => setReqTitle(e.target.value)}
              placeholder="e.g. Dual-redundant clock holdover under GNSS denial"
              className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 text-sm focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Statement</label>
            <textarea
              rows={3}
              value={reqStatement}
              onChange={(e) => setReqStatement(e.target.value)}
              className="w-full rounded-[10px] border border-[#e3e5e9] px-3 py-2 text-sm focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Control code</label>
            <input
              value={reqControl}
              onChange={(e) => setReqControl(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 font-mono text-sm focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReqOpen(false)}
              className="h-9 rounded-lg border border-[#e3e5e9] px-4 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-[#0b5cff] px-4 text-xs font-semibold text-white cursor-pointer"
            >
              Allocate requirement
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={assetOpen}
        onClose={() => setAssetOpen(false)}
        title={`Add inventory asset to ${sys.code}`}
      >
        <form onSubmit={addAsset} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Asset code</label>
              <input
                value={assetCode}
                onChange={(e) => setAssetCode(e.target.value)}
                placeholder="LRU-021"
                className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 font-mono text-sm focus:border-[#0b5cff] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Type</label>
              <input
                value={assetType}
                onChange={(e) => setAssetType(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 text-sm focus:border-[#0b5cff] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Component name</label>
            <input
              required
              value={assetName}
              onChange={(e) => setAssetName(e.target.value)}
              placeholder="Optical Interconnect Module"
              className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 text-sm focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAssetOpen(false)}
              className="h-9 rounded-lg border border-[#e3e5e9] px-4 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-9 rounded-lg bg-[#0b5cff] px-4 text-xs font-semibold text-white cursor-pointer"
            >
              Add asset
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

/* ==================== 1. CONTROL SHOW PAGE ==================== */

export function ControlShowPage({ id }: { id: string }) {
  const { users, toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<Control>("control", id, true);
  const ctl = bundle?.record ?? null;

  if (!bundle || !ctl) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/controls"
        backLabel="Back to controls"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveControlField = async (patch: Partial<Control>, label = "Control updated") => {
    try {
      await api.updateControl(ctl.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "Controls", route: "/controls" },
        ]}
        currentTrailLabel={ctl.code}
        controlCode={ctl.code}
        title={ctl.title}
        subtitle={`${ctl.family} · ${ctl.baseline_status}`}
        badges={
          <>
            <StatusBadge label={ctl.implementation_status} />
            <StatusBadge label={ctl.assessment_status} />
          </>
        }
        actions={
          ctl.assessment_status !== "Satisfied" ? (
            <button
              type="button"
              onClick={() =>
                void saveControlField(
                  { implementation_status: "Implemented", assessment_status: "Satisfied" },
                  `${ctl.code} marked Satisfied`,
                )
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#e8f8ef] px-4 text-[12.5px] font-semibold text-[#0b9163] hover:bg-[#daf3e5] cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Mark Satisfied
            </button>
          ) : undefined
        }
      />

      <TraceBand stages={buildChainStages(bundle, "control")} activeStage="control" />

      {bundle.evidence.length === 0 ? (
        <NextStepBanner
          tone="warning"
          title="No evidence linked to this control"
          description="Upload or map an artifact so assessors can verify implementation."
          actionLabel="Go to evidence"
          onAction={() => navigate("/evidence")}
        />
      ) : bundle.findings.some((f) => f.status !== "Closed") ? (
        <NextStepBanner
          tone="warning"
          title="Open assessment findings require remediation"
          description="Track findings into POA&M milestones or document risk rationale."
          actionLabel="Open findings"
          onAction={() => navigate(`/findings/${encodeURIComponent(bundle.findings[0].id)}`)}
        />
      ) : (
        <NextStepBanner
          tone="success"
          title="Control narrative and traceability complete"
          description="Evidence and assessment posture are up to date for this baseline control."
        />
      )}

      <AsideLayout
        main={
          <>
            <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold text-[#1f2128]">
                  Implementation narrative
                </h2>
                <span className="text-[12px] text-[#6e7380]">
                  Updated {ctl.updated_at.slice(0, 10)} · Click any field to edit
                </span>
              </div>
              <EditableProse
                value={ctl.narrative}
                ariaLabel="Control implementation narrative"
                rows={5}
                placeholder="Click to describe how the control is implemented across hardware, software, and operational procedures…"
                onSave={(next) => saveControlField({ narrative: next }, "Narrative saved")}
              />
              <div className="border-t border-[#f1f2f5] pt-3">
                <div className="mb-1 text-[12px] font-medium text-[#6e7380]">
                  Organization-defined parameter values
                </div>
                <EditableText
                  value={ctl.parameter_values}
                  ariaLabel="Parameter values"
                  placeholder="Click to set organization-defined parameter values…"
                  onSave={(next) =>
                    saveControlField({ parameter_values: next }, "Parameters saved")
                  }
                />
              </div>
            </div>

            <MappedElementsSection bundle={bundle} />

            <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5">
              <CommentsThread entityType="control" entityId={ctl.id} />
            </div>

            <AuditTimelineCard events={bundle.audit_events} />
          </>
        }
        aside={
          <DetailsCard
            title="Control details"
            rows={[
              { label: "Control code", value: <span className="font-mono">{ctl.code}</span> },
              { label: "Family", value: ctl.family },
              {
                label: "Baseline",
                value: (
                  <EditableSelect
                    value={ctl.baseline_status}
                    ariaLabel="Baseline status"
                    options={toOptions(CONTROL_BASELINE_STATUSES)}
                    onSave={(next) =>
                      saveControlField({ baseline_status: next }, "Baseline updated")
                    }
                  />
                ),
              },
              {
                label: "Responsibility",
                value: (
                  <EditableSelect
                    value={ctl.responsibility}
                    ariaLabel="Control responsibility"
                    options={toOptions(CONTROL_RESPONSIBILITIES)}
                    onSave={(next) =>
                      saveControlField({ responsibility: next }, "Responsibility updated")
                    }
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={ctl.owner}
                    ariaLabel="Control owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveControlField({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Implementation",
                value: (
                  <EditableSelect
                    value={ctl.implementation_status}
                    ariaLabel="Implementation status"
                    options={toOptions(CONTROL_IMPL_STATUSES)}
                    renderValue={(sel) => (
                      <StatusBadge label={sel?.label || ctl.implementation_status} />
                    )}
                    onSave={(next) =>
                      saveControlField({ implementation_status: next }, "Implementation updated")
                    }
                  />
                ),
              },
              {
                label: "Assessment",
                value: (
                  <EditableSelect
                    value={ctl.assessment_status}
                    ariaLabel="Assessment status"
                    options={toOptions(CONTROL_ASMT_STATUSES)}
                    renderValue={(sel) => (
                      <StatusBadge label={sel?.label || ctl.assessment_status} />
                    )}
                    onSave={(next) =>
                      saveControlField({ assessment_status: next }, "Assessment updated")
                    }
                  />
                ),
              },
              { label: "Systems", value: (bundle.systems || []).length },
              { label: "Requirements", value: bundle.requirements.length },
              { label: "Evidence", value: bundle.evidence.length },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== 2. REQUIREMENT SHOW PAGE ==================== */

export function RequirementShowPage({ id }: { id: string }) {
  const { users, toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<Requirement>("requirement", id, true);
  const req = bundle?.record ?? null;
  const [tab, setTab] = useState<"spec" | "mapped">("spec");
  const [fedModalOpen, setFedModalOpen] = useState(false);
  const [objMapOpen, setObjMapOpen] = useState(false);
  const [objControlCode, setObjControlCode] = useState("SI-2");
  const [objChoices, setObjChoices] = useState<
    Array<{ part_id: string; label: string; prose: string }>
  >([]);
  const [selectedObjIds, setSelectedObjIds] = useState<Set<string>>(new Set());
  const [ctlPickerOpen, setCtlPickerOpen] = useState(false);
  const [ctlPickerSearch, setCtlPickerSearch] = useState("");
  const [ctlChoices, setCtlChoices] = useState<Array<{ id: string; code: string; title: string }>>(
    [],
  );
  const [ctlSelection, setCtlSelection] = useState<Set<string>>(new Set());
  const [evPickerOpen, setEvPickerOpen] = useState(false);
  const [evChoices, setEvChoices] = useState<Evidence[]>([]);

  useEffect(() => {
    if (!ctlPickerOpen || !req) return;
    setCtlSelection(new Set(req.control_codes.map((c) => c.toUpperCase())));
    void api
      .listControls(req.program_id)
      .then((list) => setCtlChoices(list.map((c) => ({ id: c.id, code: c.code, title: c.title }))))
      .catch(() => setCtlChoices([]));
  }, [ctlPickerOpen, req?.program_id]);

  useEffect(() => {
    if (!evPickerOpen || !req) return;
    void api
      .listEvidence(req.program_id)
      .then(setEvChoices)
      .catch(() => setEvChoices([]));
  }, [evPickerOpen, req?.program_id]);

  const loadObjectivesFor = async (code: string) => {
    setObjControlCode(code);
    try {
      const detail = await api.getReferenceControl(code);
      setObjChoices(
        detail.objectives.map((o) => ({ part_id: o.part_id, label: o.label, prose: o.prose })),
      );
    } catch {
      setObjChoices([]);
    }
  };

  if (!bundle || !req) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/requirements"
        backLabel="Back to requirements"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveReqField = async (patch: Partial<Requirement>, label = "Requirement updated") => {
    try {
      await api.updateRequirement(req.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const removeReq = async () => {
    try {
      await api.deleteRequirement(req.id);
      toast("Requirement deleted");
      bump();
      navigate("/requirements");
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "Requirements", route: "/requirements" },
        ]}
        currentTrailLabel={req.code}
        controlCode={req.code}
        title={req.title}
        subtitle={`Allocated to ${req.allocated_to}`}
        badges={<StatusBadge label={req.status} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFedModalOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3.5 text-[12.5px] font-semibold text-white hover:bg-[#094ed6] cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              Pull Evidence
            </button>
            <button
              type="button"
              onClick={() => {
                const firstCtl = req.control_codes[0] || "SI-2";
                setSelectedObjIds(new Set());
                void loadObjectivesFor(firstCtl);
                setObjMapOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#e3e5e9] bg-white px-3.5 text-[12.5px] font-medium text-[#1f2128] hover:bg-[#f6f7f8] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-[#0b5cff]" />
              Map 800-53A objectives
            </button>
            <button
              type="button"
              onClick={removeReq}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#f5c2c0] bg-[#fff5f5] px-3.5 text-[12.5px] font-semibold text-[#d33b39] hover:bg-[#ffebeb] cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        }
        facts={[
          { label: "Allocated", value: req.allocated_to || "—" },
          { label: "Owner", value: req.owner || "Unassigned" },
          { label: "Controls", value: req.control_codes.join(", ") || "None" },
        ]}
        tabs={[
          { key: "spec", label: "Specification & Controls", count: req.control_codes.length },
          {
            key: "mapped",
            label: "Mapped Elements",
            count: bundle.controls.length + bundle.evidence.length,
          },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <TraceBand stages={buildChainStages(bundle, "requirement")} activeStage="requirement" />

      <AsideLayout
        main={
          <>
            {tab === "spec" && (
              <>
                <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[15px] font-semibold text-[#1f2128]">
                      Requirement specification
                    </h2>
                    <span className="text-[12px] text-[#6e7380]">Click to edit · Auto-saves</span>
                  </div>
                  <div>
                    <div className="mb-1 text-[12px] font-medium text-[#6e7380]">Title</div>
                    <EditableText
                      value={req.title}
                      ariaLabel="Requirement title"
                      displayClassName="text-[15px] font-semibold text-[#1f2128]"
                      onSave={(next) => saveReqField({ title: next }, "Title saved")}
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-[12px] font-medium text-[#6e7380]">Statement</div>
                    <EditableProse
                      value={req.statement}
                      ariaLabel="Requirement statement"
                      rows={4}
                      onSave={(next) => saveReqField({ statement: next }, "Statement saved")}
                    />
                  </div>
                </div>

                <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-[15px] font-semibold text-[#1f2128]">
                        Linked security controls ({req.control_codes.length})
                      </h2>
                      <p className="text-[12px] text-[#6e7380]">
                        Bidirectional relationship with program controls and evidence artifacts.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCtlPickerOpen(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 py-1 text-[12px] font-semibold text-[#1f2128] hover:border-[#0b5cff] hover:text-[#0b5cff] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Link controls
                      </button>
                      <button
                        type="button"
                        onClick={() => setEvPickerOpen(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 py-1 text-[12px] font-semibold text-[#1f2128] hover:border-[#0b5cff] hover:text-[#0b5cff] cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Link evidence
                      </button>
                      <button
                        type="button"
                        onClick={() => setFedModalOpen(true)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#c9d8ff] bg-[#eef4ff] px-3 py-1 text-[12px] font-semibold text-[#0b5cff] hover:bg-[#e1ecff] cursor-pointer"
                      >
                        <Search className="h-3.5 w-3.5" />
                        Search external sources
                      </button>
                    </div>
                  </div>
                  {req.control_codes.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#e3e5e9] bg-[#fafafa] px-3 py-3 text-[12px] text-[#6e7380]">
                      No controls linked yet. Click “Link controls” to allocate NIST controls to{" "}
                      {req.code}.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {req.control_codes.map((cc) => (
                        <span
                          key={cc}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9d8ff] bg-[#eef4ff] pl-3 pr-2 py-1 font-mono text-xs font-semibold text-[#0b5cff]"
                        >
                          <button
                            type="button"
                            onClick={() => navigate(`/controls/${encodeURIComponent(cc)}`)}
                            className="hover:underline cursor-pointer"
                          >
                            {cc}
                          </button>
                          <button
                            type="button"
                            aria-label={`Unlink ${cc}`}
                            onClick={() =>
                              void saveReqField(
                                { control_codes: req.control_codes.filter((x) => x !== cc) },
                                `Unlinked ${cc}`,
                              )
                            }
                            className="rounded-lg px-1 text-[#4a6cb8] hover:bg-[#dce8ff] cursor-pointer"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="Requirement details"
            rows={[
              { label: "Reference", value: <span className="font-mono text-xs">{req.code}</span> },
              {
                label: "Allocated to",
                value: (
                  <EditableText
                    value={req.allocated_to}
                    ariaLabel="Allocated subsystem"
                    onSave={(next) => saveReqField({ allocated_to: next }, "Allocation saved")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={req.owner}
                    ariaLabel="Requirement owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveReqField({ owner: next }, "Owner saved")}
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={req.status}
                    ariaLabel="Requirement status"
                    options={toOptions(REQUIREMENT_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || req.status} />}
                    onSave={(next) => saveReqField({ status: next }, "Status saved")}
                  />
                ),
              },
              {
                label: "Mapped controls",
                value: (
                  <EditableText
                    value={req.control_codes.join(", ")}
                    mono
                    ariaLabel="Mapped controls"
                    onSave={(next) =>
                      saveReqField(
                        {
                          control_codes: next
                            .split(/[\s,]+/)
                            .map((s) => s.trim().toUpperCase())
                            .filter(Boolean),
                        },
                        "Controls updated",
                      )
                    }
                  />
                ),
              },
              { label: "Created", value: req.created_at.slice(0, 10) },
            ]}
          />
        }
      />

      <Dialog
        open={objMapOpen}
        onClose={() => setObjMapOpen(false)}
        title={`Map SP 800-53A Objectives · ${req.code}`}
        footer={
          <>
            <button
              type="button"
              onClick={() => setObjMapOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                const mappings = [
                  ...req.control_codes
                    .filter((c) => c.toUpperCase() !== objControlCode.toUpperCase())
                    .map((c) => ({ control_code: c, objective_id: "" })),
                  ...(selectedObjIds.size > 0
                    ? Array.from(selectedObjIds).map((oid) => ({
                        control_code: objControlCode.toUpperCase(),
                        objective_id: oid,
                      }))
                    : [{ control_code: objControlCode.toUpperCase(), objective_id: "" }]),
                ];
                await api.setRequirementObjectives(req.id, mappings);
                setObjMapOpen(false);
                toast(`Mapped ${objControlCode} objectives to ${req.code}`);
                bump();
              }}
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Save mappings
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="flex gap-2">
            <input
              value={objControlCode}
              onChange={(e) => setObjControlCode(e.target.value)}
              placeholder="Control code e.g. SI-2"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => void loadObjectivesFor(objControlCode.trim().toUpperCase())}
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700 cursor-pointer"
            >
              Load objectives
            </button>
          </div>
          <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2.5">
            {objChoices.length === 0 ? (
              <div className="text-slate-500">
                Enter a NIST control code and click Load objectives.
              </div>
            ) : (
              objChoices.map((o) => {
                const checked = selectedObjIds.has(o.part_id);
                return (
                  <label key={o.part_id} className="flex items-start gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        const next = new Set(selectedObjIds);
                        if (e.target.checked) next.add(o.part_id);
                        else next.delete(o.part_id);
                        setSelectedObjIds(next);
                      }}
                      className="mt-0.5"
                    />
                    <span>
                      <strong className="font-mono text-[#0b5cff]">{o.label}</strong> · {o.prose}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      </Dialog>

      <Dialog
        open={ctlPickerOpen}
        onClose={() => setCtlPickerOpen(false)}
        title={`Link security controls to ${req.code}`}
        footer={
          <>
            <button
              type="button"
              onClick={() => setCtlPickerOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                await saveReqField(
                  { control_codes: Array.from(ctlSelection) },
                  `Linked ${ctlSelection.size} control(s)`,
                );
                setCtlPickerOpen(false);
              }}
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Save ({ctlSelection.size})
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <input
            value={ctlPickerSearch}
            onChange={(e) => setCtlPickerSearch(e.target.value)}
            placeholder="Filter controls by code or title…"
            className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
          />
          <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {ctlChoices
              .filter((c) => {
                const q = ctlPickerSearch.trim().toLowerCase();
                return !q || c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q);
              })
              .map((c) => {
                const up = c.code.toUpperCase();
                const checked = ctlSelection.has(up);
                return (
                  <label
                    key={c.id}
                    className="flex items-center gap-2.5 px-3 py-2 hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setCtlSelection((prev) => {
                          const next = new Set(prev);
                          if (next.has(up)) next.delete(up);
                          else next.add(up);
                          return next;
                        })
                      }
                      className="accent-[#0b5cff]"
                    />
                    <span className="font-mono font-semibold text-[#0b5cff]">{c.code}</span>
                    <span className="truncate text-slate-800">{c.title}</span>
                  </label>
                );
              })}
          </div>
        </div>
      </Dialog>

      <Dialog
        open={evPickerOpen}
        onClose={() => setEvPickerOpen(false)}
        title={`Link evidence artifact to ${req.code}`}
      >
        <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200 text-xs">
          {evChoices.length === 0 ? (
            <div className="p-4 text-center text-slate-500">
              No evidence artifacts in this program yet.
            </div>
          ) : (
            evChoices.map((e) => {
              const linked = e.requirement_code.toUpperCase() === req.code.toUpperCase();
              return (
                <div key={e.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">
                      <span className="font-mono text-[#0b5cff]">{e.code}</span> · {e.title}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Control: {e.control_code || "—"} · Req: {e.requirement_code || "—"}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.updateEvidence(e.id, {
                        requirement_code: linked ? "" : req.code,
                        control_code: e.control_code || req.control_codes[0] || "",
                      });
                      toast(linked ? `Unlinked ${e.code}` : `Linked ${e.code} to ${req.code}`);
                      bump();
                      setEvPickerOpen(false);
                    }}
                    className={`shrink-0 rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                      linked
                        ? "border border-slate-200 bg-slate-100 text-slate-700"
                        : "bg-[#0b5cff] text-white"
                    }`}
                  >
                    {linked ? "Unlink" : "Link"}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </Dialog>

      <FederatedEvidenceModal
        open={fedModalOpen}
        onClose={() => setFedModalOpen(false)}
        programId={req.program_id}
        programCode={progCode}
        defaultControlCode={req.control_codes[0] || ""}
        defaultRequirementCode={req.code}
        onPulled={() => bump()}
      />
    </div>
  );
}

/* ==================== 3. EVIDENCE SHOW PAGE ==================== */

export function EvidenceShowPage({ id }: { id: string }) {
  const { users, toast, bump } = useApp();
  const { bundle, loading, error } = useRecordBundle<Evidence>("evidence", id, true);
  const ev = bundle?.record ?? null;
  const [tab, setTab] = useState<"preview" | "versions" | "mapped" | "history">("preview");
  const [busy, setBusy] = useState(false);

  if (!bundle || !ev) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/evidence"
        backLabel="Back to evidence"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveEv = async (patch: Partial<Evidence>, label = "Evidence updated") => {
    try {
      await api.updateEvidence(ev.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleReview = async (status: string, note = ev.review_note || "") => {
    setBusy(true);
    try {
      await api.reviewEvidence(ev.id, { status, note });
      toast(`Evidence marked ${status}`);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "Evidence", route: "/evidence" },
        ]}
        currentTrailLabel={ev.code}
        controlCode={ev.code}
        title={ev.title}
        subtitle={`${ev.kind} · Owner ${ev.owner}`}
        badges={
          <>
            <StatusBadge label={ev.status} />
            <SourceSystemBadge source={ev.source_system} />
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {ev.file_id && (
              <a
                href={api.fileUrl(ev.file_id, true)}
                download={ev.file_name || undefined}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#e3e5e9] bg-white px-3.5 text-[12.5px] font-semibold text-[#1f2128] hover:bg-[#f6f7f8]"
              >
                <Download className="h-3.5 w-3.5" />
                Download artifact
              </a>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => handleReview("Needs revision")}
              className="h-9 rounded-lg border border-[#f5c2c0] bg-[#fff5f5] px-3.5 text-[12.5px] font-semibold text-[#d33b39] hover:bg-[#ffebeb] cursor-pointer"
            >
              Needs revision
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleReview("Accepted")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0b9163] px-4 text-[12.5px] font-semibold text-white hover:bg-[#087a53] cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approve evidence
            </button>
          </div>
        }
        facts={[
          { label: "Source", value: ev.source_system || "Local upload" },
          { label: "Controls", value: ev.control_code || "—" },
          { label: "Requirement", value: ev.requirement_code || "—" },
        ]}
        tabs={[
          { key: "preview", label: "Document Preview" },
          { key: "versions", label: "Versions & Governance" },
          {
            key: "mapped",
            label: "Mapped Elements",
            count: bundle.controls.length + bundle.requirements.length,
          },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <TraceBand stages={buildChainStages(bundle, "evidence")} activeStage="evidence" />

      <AsideLayout
        main={
          <>
            {tab === "preview" && (
              <>
                <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5">
                  <ArtifactDocumentViewer
                    title={ev.title}
                    sourceSystem={ev.source_system}
                    externalId={ev.external_id}
                    externalUrl={ev.external_url}
                    fileId={ev.file_id}
                    fileName={ev.file_name}
                    contentMarkdown={ev.content_preview}
                    diagramSpecJson={ev.diagram_spec_json}
                  />
                </div>
                <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[15px] font-semibold text-[#1f2128]">
                      Review &amp; verification note
                    </h2>
                    {ev.reviewed_at && (
                      <span className="text-[12px] text-[#6e7380]">
                        Reviewed by {ev.reviewed_by} on {ev.reviewed_at.slice(0, 10)}
                      </span>
                    )}
                  </div>
                  <EditableProse
                    value={ev.review_note || ""}
                    ariaLabel="Verifier note"
                    rows={4}
                    placeholder="Click to document verifier notes, scope coverage, or revision guidance…"
                    onSave={(next) => handleReview(ev.status, next)}
                  />
                </div>
              </>
            )}

            {tab === "versions" && (
              <>
                <EvidenceGovernancePanel
                  evidenceId={ev.id}
                  mappedControls={bundle.controls.map((c) => c.code)}
                />
                <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[15px] font-semibold text-[#1f2128]">
                      Review &amp; verification note
                    </h2>
                    {ev.reviewed_at && (
                      <span className="text-[12px] text-[#6e7380]">
                        Reviewed by {ev.reviewed_by} on {ev.reviewed_at.slice(0, 10)}
                      </span>
                    )}
                  </div>
                  <EditableProse
                    value={ev.review_note || ""}
                    ariaLabel="Verifier note"
                    rows={4}
                    placeholder="Click to document verifier notes, scope coverage, or revision guidance…"
                    onSave={(next) => handleReview(ev.status, next)}
                  />
                </div>
              </>
            )}

            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="Evidence details"
            rows={[
              { label: "Reference", value: <span className="font-mono text-xs">{ev.code}</span> },
              { label: "Source", value: <SourceSystemBadge source={ev.source_system} /> },
              ...(ev.external_id
                ? [
                    {
                      label: "External ID",
                      value: <span className="font-mono text-xs">{ev.external_id}</span>,
                    },
                  ]
                : []),
              {
                label: "Title",
                value: (
                  <EditableText
                    value={ev.title}
                    ariaLabel="Evidence title"
                    onSave={(next) => saveEv({ title: next }, "Title updated")}
                  />
                ),
              },
              {
                label: "Kind",
                value: (
                  <EditableSelect
                    value={ev.kind}
                    ariaLabel="Evidence kind"
                    options={toOptions(EVIDENCE_KINDS)}
                    onSave={(next) => saveEv({ kind: next }, "Kind updated")}
                  />
                ),
              },
              {
                label: "Control",
                value: (
                  <EditableText
                    value={ev.control_code}
                    mono
                    ariaLabel="Control code"
                    onSave={(next) => saveEv({ control_code: next }, "Control updated")}
                  />
                ),
              },
              {
                label: "Requirement",
                value: (
                  <EditableText
                    value={ev.requirement_code}
                    mono
                    ariaLabel="Requirement code"
                    onSave={(next) => saveEv({ requirement_code: next }, "Requirement updated")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={ev.owner}
                    ariaLabel="Owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveEv({ owner: next }, "Owner updated")}
                  />
                ),
              },
              { label: "Status", value: <StatusBadge label={ev.status} /> },
              { label: "Collected", value: ev.collected_at.slice(0, 10) },
              {
                label: "Renew by",
                value: (
                  <EditableDate
                    value={ev.renew_by}
                    ariaLabel="Renew by"
                    onSave={(next) => saveEv({ renew_by: next }, "Renew date updated")}
                  />
                ),
              },
              { label: "Attachment", value: ev.file_name || "None" },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== 4. FINDING SHOW PAGE ==================== */

export function FindingShowPage({ id }: { id: string }) {
  const { users, toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<Finding>("finding", id, true);
  const f = bundle?.record ?? null;
  const [tab, setTab] = useState<"overview" | "mapped" | "history">("overview");
  const [promoting, setPromoting] = useState(false);

  if (!bundle || !f) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/findings"
        backLabel="Back to findings"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveFindingField = async (patch: Partial<Finding>, label = "Finding updated") => {
    try {
      await api.updateFinding(f.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const promote = async (createRisk: boolean) => {
    setPromoting(true);
    try {
      const res = await api.promoteFinding(f.id, {
        owner: f.owner,
        due_date: f.due_date,
        create_risk: createRisk,
      });
      toast(createRisk ? `Created ${res.poam.code} and risk` : `Promoted to ${res.poam.code}`);
      bump();
      navigate(`/poam/${encodeURIComponent(res.poam.id)}`);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setPromoting(false);
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "Findings", route: "/findings" },
        ]}
        currentTrailLabel={f.title}
        title={f.title}
        subtitle={`${f.kind} · Asset ${f.asset}`}
        badges={
          <>
            <StatusBadge label={f.severity} />
            <StatusBadge label={f.status} />
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {bundle.poam_items.length > 0 ? (
              <button
                type="button"
                onClick={() => navigate(`/poam/${encodeURIComponent(bundle.poam_items[0].id)}`)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#e8f8ef] px-3.5 text-[12.5px] font-semibold text-[#0b9163] hover:bg-[#d7f3e4] cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Linked POA&amp;M: {bundle.poam_items[0].code}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={promoting}
                  onClick={() => promote(false)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#e8efff] px-3.5 text-[12.5px] font-semibold text-[#0b5cff] hover:bg-[#dbe6ff] cursor-pointer"
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Promote to POA&amp;M
                </button>
                <button
                  type="button"
                  disabled={promoting}
                  onClick={() => promote(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#e3e5e9] bg-white px-3.5 text-[12.5px] font-semibold text-[#1f2128] hover:bg-[#f6f7f8] cursor-pointer"
                >
                  <ShieldAlert className="h-3.5 w-3.5 text-[#c87600]" />
                  POA&amp;M + Risk
                </button>
              </>
            )}
          </div>
        }
        facts={[
          { label: "Control", value: f.control_code || "—" },
          { label: "Asset", value: f.asset || "—" },
          { label: "Due", value: f.due_date || "—" },
        ]}
        tabs={[
          { key: "overview", label: "Overview" },
          {
            key: "mapped",
            label: "Mapped Elements",
            count: bundle.controls.length + bundle.poam_items.length,
          },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <TraceBand stages={buildChainStages(bundle, "finding")} activeStage="finding" />

      {f.status !== "Closed" && bundle.poam_items.length === 0 && (
        <NextStepBanner
          tone="warning"
          title="No remediation POA&M linked yet"
          description="Promote this finding to a tracked POA&M milestone with SLA due date and owner."
          actionLabel="Promote to POA&M"
          onAction={() => promote(false)}
        />
      )}

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[#1f2128]">
                    Finding details &amp; disposition
                  </h2>
                  <span className="text-[12px] text-[#6e7380]">Click to edit · Auto-saves</span>
                </div>
                <EditableProse
                  value={f.description}
                  ariaLabel="Finding description"
                  rows={4}
                  onSave={(next) => saveFindingField({ description: next }, "Description updated")}
                />
              </div>
            )}

            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="Finding details"
            rows={[
              { label: "Kind", value: f.kind },
              { label: "Control", value: f.control_code },
              { label: "Asset", value: f.asset },
              {
                label: "Severity",
                value: (
                  <EditableSelect
                    value={f.severity}
                    ariaLabel="Severity"
                    options={toOptions([...FINDING_SEVERITIES, "CAT I", "CAT II", "CAT III"])}
                    renderValue={(sel) => <StatusBadge label={sel?.label || f.severity} />}
                    onSave={(next) => saveFindingField({ severity: next }, "Severity updated")}
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={f.status}
                    ariaLabel="Status"
                    options={toOptions(FINDING_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || f.status} />}
                    onSave={(next) => saveFindingField({ status: next }, "Status updated")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={f.owner}
                    ariaLabel="Owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveFindingField({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Due date",
                value: (
                  <EditableDate
                    value={f.due_date}
                    ariaLabel="Finding due date"
                    onSave={(next) => saveFindingField({ due_date: next }, "Due date updated")}
                  />
                ),
              },
              { label: "Reported", value: f.created_at.slice(0, 10) },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== 5. POA&M SHOW PAGE ==================== */

export function PoamShowPage({ id }: { id: string }) {
  const { users, toast, bump } = useApp();
  const { bundle, loading, error } = useRecordBundle<PoamItem>("poam", id, true);
  const [tab, setTab] = useState<"overview" | "mapped" | "history">("overview");
  const p = bundle?.record ?? null;

  if (!bundle || !p) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/poam"
        backLabel="Back to POA&M"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const savePoamField = async (patch: Partial<PoamItem>, label = "POA&M updated") => {
    try {
      await api.updatePoam(p.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "POA&M", route: "/poam" },
        ]}
        currentTrailLabel={p.code}
        controlCode={p.code}
        title={p.title}
        subtitle={`Control ${p.control_code || "—"} · Due ${p.due_date}`}
        badges={
          <>
            <StatusBadge label={p.severity} />
            <StatusBadge label={p.status} />
          </>
        }
        facts={[
          { label: "Control", value: p.control_code || "—" },
          { label: "Owner", value: p.owner || "Unassigned" },
          { label: "Due", value: p.due_date || "—" },
        ]}
        tabs={[
          { key: "overview", label: "Milestones & Plan" },
          {
            key: "mapped",
            label: "Mapped Elements",
            count: bundle.controls.length + bundle.findings.length + bundle.risks.length,
          },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <TraceBand stages={buildChainStages(bundle, "poam")} activeStage="poam" />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <>
                <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[15px] font-semibold text-[#1f2128]">
                      Milestones &amp; remediation plan
                    </h2>
                    <span className="text-[12px] text-[#6e7380]">Click to edit · Auto-saves</span>
                  </div>
                  <EditableProse
                    value={p.milestones}
                    ariaLabel="POA&M milestones"
                    rows={4}
                    onSave={(next) => savePoamField({ milestones: next }, "Milestones saved")}
                  />
                  <div className="border-t border-[#f1f2f5] pt-3">
                    <div className="mb-1 text-[12px] font-medium text-[#6e7380]">
                      Resources required
                    </div>
                    <EditableText
                      value={p.resources}
                      ariaLabel="Resources required"
                      onSave={(next) => savePoamField({ resources: next }, "Resources updated")}
                    />
                  </div>
                </div>

                <PoamMilestonesPanel poamId={p.id} users={users.map((u) => u.name)} />
              </>
            )}

            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="POA&M details"
            rows={[
              { label: "Reference", value: <span className="font-mono text-xs">{p.code}</span> },
              { label: "Control", value: p.control_code || "—" },
              { label: "Severity", value: <StatusBadge label={p.severity} /> },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={p.status}
                    ariaLabel="POA&M status"
                    options={toOptions(POAM_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || p.status} />}
                    onSave={(next) => savePoamField({ status: next }, "Status updated")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={p.owner}
                    ariaLabel="POA&M owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => savePoamField({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Due date",
                value: (
                  <EditableDate
                    value={p.due_date}
                    ariaLabel="POA&M due date"
                    onSave={(next) => savePoamField({ due_date: next }, "Due date updated")}
                  />
                ),
              },
              { label: "Created", value: p.created_at.slice(0, 10) },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== 6. RISK SHOW PAGE ==================== */

export function RiskShowPage({ id }: { id: string }) {
  const { users, toast, bump } = useApp();
  const { bundle, loading, error } = useRecordBundle<Risk>("risk", id, true);
  const r = bundle?.record ?? null;
  const [tab, setTab] = useState<"overview" | "mapped" | "history">("overview");
  const [busy, setBusy] = useState(false);

  if (!bundle || !r) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/risks"
        backLabel="Back to risks"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveRiskField = async (patch: Partial<Risk>, label = "Risk updated") => {
    try {
      await api.updateRisk(r.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const acceptAsAo = async () => {
    setBusy(true);
    try {
      await api.updateRisk(r.id, {
        status: "Accepted",
        ao_decision: "Accepted with monitoring",
        rationale: r.rationale || "Accepted by Authorizing Official with compensating controls.",
      });
      toast("Risk accepted by AO");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "Risks", route: "/risks" },
        ]}
        currentTrailLabel={r.title}
        title={r.title}
        subtitle={`Likelihood ${r.likelihood} · Impact ${r.impact}`}
        badges={
          <>
            <StatusBadge label={r.severity} />
            <StatusBadge label={r.status} />
          </>
        }
        actions={
          r.status !== "Accepted" ? (
            <button
              type="button"
              disabled={busy}
              onClick={acceptAsAo}
              className="h-9 rounded-lg border border-[#0b9163] bg-[#e8f8ef] px-4 text-[12.5px] font-semibold text-[#0b9163] hover:bg-[#daf3e5] cursor-pointer"
            >
              Accept as AO
            </button>
          ) : undefined
        }
        facts={[
          { label: "Control", value: r.control_code || "—" },
          { label: "AO decision", value: r.ao_decision || "Pending" },
          { label: "Owner", value: r.owner || "Unassigned" },
        ]}
        tabs={[
          { key: "overview", label: "Determination & Acceptance" },
          {
            key: "mapped",
            label: "Mapped Elements",
            count: bundle.controls.length + bundle.poam_items.length,
          },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <TraceBand stages={buildChainStages(bundle, "risk")} activeStage="risk" />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <>
                <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[15px] font-semibold text-[#1f2128]">
                      Risk determination &amp; rationale
                    </h2>
                    <span className="text-[12px] text-[#6e7380]">Click to edit · Auto-saves</span>
                  </div>
                  <EditableProse
                    value={r.rationale}
                    ariaLabel="Risk rationale"
                    rows={4}
                    onSave={(next) => saveRiskField({ rationale: next }, "Rationale saved")}
                  />
                </div>

                <RiskAcceptanceLedgerPanel riskId={r.id} currentStatus={r.status} />
              </>
            )}

            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="Risk details"
            rows={[
              { label: "Severity", value: <StatusBadge label={r.severity} /> },
              { label: "Likelihood", value: r.likelihood },
              { label: "Impact", value: r.impact },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={r.status}
                    ariaLabel="Risk status"
                    options={toOptions(RISK_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || r.status} />}
                    onSave={(next) => saveRiskField({ status: next }, "Status updated")}
                  />
                ),
              },
              {
                label: "AO decision",
                value: (
                  <EditableSelect
                    value={r.ao_decision || "Pending review"}
                    ariaLabel="AO decision"
                    options={toOptions(RISK_AO_DECISIONS)}
                    onSave={(next) => saveRiskField({ ao_decision: next }, "AO decision updated")}
                  />
                ),
              },
              { label: "Control", value: r.control_code || "—" },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={r.owner}
                    ariaLabel="Risk owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveRiskField({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Review date",
                value: (
                  <EditableDate
                    value={r.due_date}
                    ariaLabel="Risk review date"
                    onSave={(next) => saveRiskField({ due_date: next }, "Review date updated")}
                  />
                ),
              },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== 7. STIG RULE SHOW PAGE ==================== */

export function StigShowPage({ id }: { id: string }) {
  const { toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<StigRule>("stig", id, true);
  const [tab, setTab] = useState<"overview" | "mapped" | "history">("overview");
  const rule = bundle?.record ?? null;

  if (!bundle || !rule) {
    return (
      <RecordLoadShell loading={loading} error={error} backRoute="/stig" backLabel="Back to STIG" />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveStigField = async (patch: Partial<StigRule>, label = "STIG rule updated") => {
    try {
      await api.updateStig(rule.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "STIG checklist", route: "/stig" },
        ]}
        currentTrailLabel={rule.vuln_id}
        controlCode={rule.vuln_id}
        title={rule.title}
        subtitle={`Rule ${rule.rule_id}`}
        badges={
          <>
            <StatusBadge label={rule.severity} />
            <StatusBadge label={rule.status} />
          </>
        }
        facts={[
          { label: "Rule ID", value: rule.rule_id },
          { label: "Control", value: rule.control_code || "—" },
        ]}
        tabs={[
          { key: "overview", label: "Check & Finding Details" },
          { key: "mapped", label: "Mapped Elements", count: bundle.controls.length },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[#1f2128]">
                    STIG check findings &amp; comments
                  </h2>
                  <span className="text-[12px] text-[#6e7380]">Click to edit · Auto-saves</span>
                </div>
                <div>
                  <div className="mb-1 text-[12px] font-medium text-[#6e7380]">Finding details</div>
                  <EditableProse
                    value={rule.finding_details}
                    ariaLabel="Finding details"
                    rows={4}
                    placeholder="Click to document host scan output or manual check evidence…"
                    onSave={(next) =>
                      saveStigField({ finding_details: next }, "Finding details saved")
                    }
                  />
                </div>
                <div>
                  <div className="mb-1 text-[12px] font-medium text-[#6e7380]">Comments</div>
                  <EditableProse
                    value={rule.comments}
                    ariaLabel="STIG comments"
                    rows={3}
                    placeholder="Click to add verification comments…"
                    onSave={(next) => saveStigField({ comments: next }, "Comments saved")}
                  />
                </div>
              </div>
            )}

            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="STIG details"
            rows={[
              {
                label: "Rule ID",
                value: <span className="font-mono text-xs">{rule.rule_id}</span>,
              },
              {
                label: "Vuln ID",
                value: <span className="font-mono text-xs">{rule.vuln_id}</span>,
              },
              { label: "Severity", value: <StatusBadge label={rule.severity} /> },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={rule.status}
                    ariaLabel="STIG status"
                    options={toOptions(STIG_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || rule.status} />}
                    onSave={(next) => saveStigField({ status: next }, "STIG status updated")}
                  />
                ),
              },
              {
                label: "Control",
                value: rule.control_code ? (
                  <button
                    type="button"
                    onClick={() => navigate(`/controls/${encodeURIComponent(rule.control_code)}`)}
                    className="font-mono text-[#0b5cff] hover:underline cursor-pointer"
                  >
                    {rule.control_code}
                  </button>
                ) : (
                  "—"
                ),
              },
              { label: "Updated", value: rule.updated_at.slice(0, 10) },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== 8. ASSESSMENT SHOW PAGE ==================== */

export function AssessmentShowPage({ id }: { id: string }) {
  const { users, toast, bump } = useApp();
  const { bundle, loading, error } = useRecordBundle<Assessment>("assessment", id, true);
  const [tab, setTab] = useState<"overview" | "mapped" | "history">("overview");
  const asmt = bundle?.record ?? null;

  if (!bundle || !asmt) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/assessments"
        backLabel="Back to assessments"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveAsmt = async (patch: Partial<Assessment>, label = "Assessment updated") => {
    try {
      await api.updateAssessment(asmt.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "Assessments", route: "/assessments" },
        ]}
        currentTrailLabel={asmt.title}
        title={asmt.title}
        subtitle={`${asmt.kind} · Lead ${asmt.lead_assessor}`}
        badges={<StatusBadge label={asmt.status} />}
        facts={[
          { label: "Kind", value: asmt.kind },
          { label: "Lead", value: asmt.lead_assessor || "Unassigned" },
          { label: "Controls", value: bundle.controls.length },
        ]}
        tabs={[
          { key: "overview", label: "SAP / SAR Workspace" },
          { key: "mapped", label: "Mapped Controls", count: bundle.controls.length },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <>
                <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[15px] font-semibold text-[#1f2128]">Assessment summary</h2>
                    <span className="text-[12px] text-[#6e7380]">Click to edit · Auto-saves</span>
                  </div>
                  <EditableProse
                    value={asmt.summary}
                    ariaLabel="Assessment summary"
                    rows={4}
                    placeholder="Click to record executive assessment summary…"
                    onSave={(next) => saveAsmt({ summary: next }, "Summary updated")}
                  />
                </div>
                <AssessmentWorkspacePanel
                  assessmentId={asmt.id}
                  assessmentTitle={asmt.title}
                  programId={asmt.program_id}
                />
              </>
            )}
            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="Assessment details"
            rows={[
              {
                label: "Kind",
                value: (
                  <EditableText
                    value={asmt.kind}
                    ariaLabel="Assessment kind"
                    onSave={(next) => saveAsmt({ kind: next }, "Kind updated")}
                  />
                ),
              },
              {
                label: "Lead assessor",
                value: (
                  <EditableSelect
                    value={asmt.lead_assessor}
                    ariaLabel="Lead assessor"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveAsmt({ lead_assessor: next }, "Lead assessor updated")}
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={asmt.status}
                    ariaLabel="Assessment status"
                    options={toOptions(ASSESSMENT_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || asmt.status} />}
                    onSave={(next) => saveAsmt({ status: next }, "Status updated")}
                  />
                ),
              },
              {
                label: "Window start",
                value: (
                  <EditableDate
                    value={asmt.window_start}
                    ariaLabel="Window start"
                    onSave={(next) => saveAsmt({ window_start: next }, "Window updated")}
                  />
                ),
              },
              {
                label: "Window end",
                value: (
                  <EditableDate
                    value={asmt.window_end}
                    ariaLabel="Window end"
                    onSave={(next) => saveAsmt({ window_end: next }, "Window updated")}
                  />
                ),
              },
              { label: "Findings", value: bundle.findings.length },
              { label: "Controls", value: bundle.controls.length },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== 9. SECURITY PLAN SHOW PAGE ==================== */

export function PlanShowPage({ id }: { id: string }) {
  const { users, toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<SecurityPlanRecord>("plan", id, true);
  const [tab, setTab] = useState<"overview" | "preview" | "history">("overview");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const plan = bundle?.record ?? null;

  if (!bundle || !plan) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/plans"
        backLabel="Back to plans"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const savePlanField = async (patch: Partial<SecurityPlanRecord>, label = "Plan updated") => {
    try {
      await api.updatePlan(plan.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "Security plans", route: "/plans" },
        ]}
        currentTrailLabel={plan.code}
        controlCode={plan.code}
        title={plan.title}
        subtitle={`${plan.plan_type} · ${plan.version}`}
        badges={<StatusBadge label={plan.status} />}
        actions={
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 text-[12.5px] font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete plan
          </button>
        }
        facts={[
          { label: "Type", value: plan.plan_type },
          { label: "Version", value: plan.version },
          { label: "Owner", value: plan.owner || "Unassigned" },
        ]}
        tabs={[
          { key: "overview", label: "Editor" },
          { key: "preview", label: "Formatted Preview" },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[#1f2128]">
                    Plan title &amp; content
                  </h2>
                  <span className="text-[12px] text-[#6e7380]">Click to edit · Auto-saves</span>
                </div>
                <EditableText
                  value={plan.title}
                  ariaLabel="Plan title"
                  displayClassName="text-[15px] font-semibold text-[#1f2128]"
                  onSave={(next) => savePlanField({ title: next }, "Plan title saved")}
                />
                <EditableProse
                  value={plan.content}
                  ariaLabel="Plan content"
                  rows={10}
                  onSave={(next) => savePlanField({ content: next }, "Plan content saved")}
                />
              </div>
            )}
            {tab === "preview" && (
              <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5">
                <ArtifactDocumentViewer
                  title={plan.title}
                  sourceSystem="Local"
                  externalId={plan.code}
                  versionLabel={plan.version}
                  contentMarkdown={plan.content || "_No plan content authored yet._"}
                />
              </div>
            )}
          </>
        }
        aside={
          <DetailsCard
            title="Plan details"
            rows={[
              { label: "Code", value: <span className="font-mono text-xs">{plan.code}</span> },
              { label: "Type", value: plan.plan_type },
              {
                label: "Version",
                value: (
                  <EditableText
                    value={plan.version}
                    ariaLabel="Version"
                    onSave={(next) => savePlanField({ version: next }, "Version updated")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={plan.owner}
                    ariaLabel="Plan owner"
                    options={toOptions(
                      Array.from(
                        new Set([...(plan.owner ? [plan.owner] : []), ...users.map((u) => u.name)]),
                      ),
                    )}
                    onSave={(next) => savePlanField({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Review due",
                value: (
                  <EditableDate
                    value={plan.review_due}
                    ariaLabel="Review due date"
                    onSave={(next) => savePlanField({ review_due: next }, "Review date updated")}
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={plan.status}
                    ariaLabel="Plan status"
                    options={toOptions(DOC_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || plan.status} />}
                    onSave={(next) => savePlanField({ status: next }, "Status updated")}
                  />
                ),
              },
            ]}
          />
        }
      />

      <ConfirmDialog
        open={deleteOpen}
        title={`Delete ${plan.code}?`}
        message={`This permanently removes ${plan.title}.`}
        confirmLabel="Delete plan"
        tone="danger"
        onCancel={() => setDeleteOpen(false)}
        onConfirm={async () => {
          try {
            await api.deletePlan(plan.id);
            setDeleteOpen(false);
            toast(`Deleted ${plan.code}`);
            bump();
            navigate("/plans", { replace: true });
          } catch (err) {
            toast(err instanceof Error ? err.message : "Failed to delete plan", "error");
          }
        }}
      />
    </div>
  );
}

/* ==================== 10. POLICY SHOW PAGE ==================== */

export function PolicyShowPage({ id }: { id: string }) {
  const { users, toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<PolicyRecord>("policy", id, true);
  const [tab, setTab] = useState<"overview" | "mapped" | "history">("overview");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const policy = bundle?.record ?? null;

  if (!bundle || !policy) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/policies"
        backLabel="Back to policies"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const savePolicyField = async (patch: Partial<PolicyRecord>, label = "Policy updated") => {
    try {
      await api.updatePolicy(policy.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "Policies", route: "/policies" },
        ]}
        currentTrailLabel={policy.code}
        controlCode={policy.code}
        title={policy.title}
        subtitle={`${policy.category} · Owner ${policy.owner}`}
        badges={<StatusBadge label={policy.status} />}
        actions={
          <button
            type="button"
            onClick={() => setDeleteOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3.5 text-[12.5px] font-medium text-rose-600 hover:bg-rose-50 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete policy
          </button>
        }
        facts={[
          { label: "Category", value: policy.category },
          { label: "Next review", value: policy.next_review || "—" },
          { label: "Owner", value: policy.owner || "Unassigned" },
        ]}
        tabs={[
          { key: "overview", label: "Policy Statement" },
          { key: "mapped", label: "Mapped Elements", count: bundle.controls.length },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[#1f2128]">
                    Policy title &amp; summary
                  </h2>
                  <span className="text-[12px] text-[#6e7380]">Click to edit · Auto-saves</span>
                </div>
                <EditableText
                  value={policy.title}
                  ariaLabel="Policy title"
                  displayClassName="text-[15px] font-semibold text-[#1f2128]"
                  onSave={(next) => savePolicyField({ title: next }, "Policy title saved")}
                />
                <EditableProse
                  value={policy.summary}
                  ariaLabel="Policy summary"
                  rows={6}
                  onSave={(next) => savePolicyField({ summary: next }, "Policy summary saved")}
                />
              </div>
            )}
            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="Policy details"
            rows={[
              { label: "Code", value: <span className="font-mono text-xs">{policy.code}</span> },
              {
                label: "Category",
                value: (
                  <EditableText
                    value={policy.category}
                    ariaLabel="Policy category"
                    onSave={(next) => savePolicyField({ category: next }, "Category updated")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={policy.owner}
                    ariaLabel="Policy owner"
                    options={toOptions(
                      Array.from(
                        new Set([
                          ...(policy.owner ? [policy.owner] : []),
                          ...users.map((u) => u.name),
                        ]),
                      ),
                    )}
                    onSave={(next) => savePolicyField({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Next review",
                value: (
                  <EditableDate
                    value={policy.next_review}
                    ariaLabel="Next review date"
                    onSave={(next) => savePolicyField({ next_review: next }, "Review date updated")}
                  />
                ),
              },
              {
                label: "Mapped controls",
                value: (
                  <EditableText
                    value={policy.mapped_controls.join(", ")}
                    mono
                    ariaLabel="Mapped controls"
                    onSave={(next) =>
                      savePolicyField(
                        {
                          mapped_controls: next
                            .split(/[\s,]+/)
                            .map((s) => s.trim().toUpperCase())
                            .filter(Boolean),
                        },
                        "Mapped controls updated",
                      )
                    }
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={policy.status}
                    ariaLabel="Policy status"
                    options={toOptions(DOC_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || policy.status} />}
                    onSave={(next) => savePolicyField({ status: next }, "Status updated")}
                  />
                ),
              },
            ]}
          />
        }
      />

      <ConfirmDialog
        open={deleteOpen}
        title={`Delete ${policy.code}?`}
        message={`This permanently removes ${policy.title}.`}
        confirmLabel="Delete policy"
        tone="danger"
        onCancel={() => setDeleteOpen(false)}
        onConfirm={async () => {
          try {
            await api.deletePolicy(policy.id);
            setDeleteOpen(false);
            toast(`Deleted ${policy.code}`);
            bump();
            navigate("/policies", { replace: true });
          } catch (err) {
            toast(err instanceof Error ? err.message : "Failed to delete policy", "error");
          }
        }}
      />
    </div>
  );
}

/* ==================== 11. INVENTORY ASSET SHOW PAGE ==================== */

export function AssetShowPage({ id }: { id: string }) {
  const { users, toast, bump } = useApp();
  const { bundle, loading, error } = useRecordBundle<InventoryAsset>("asset", id, true);
  const asset = bundle?.record ?? null;

  if (!bundle || !asset) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/inventory"
        backLabel="Back to inventory"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveAssetField = async (patch: Partial<InventoryAsset>, label = "Asset updated") => {
    try {
      await api.updateInventoryAsset(asset.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "System inventory", route: "/inventory" },
        ]}
        currentTrailLabel={asset.code}
        controlCode={asset.code}
        title={asset.name}
        subtitle={`${asset.asset_type} · ${asset.vendor}`}
        badges={
          <>
            <StatusBadge label={asset.status} />
            <StatusBadge label={asset.sbom_status} />
          </>
        }
        facts={[
          { label: "Type", value: asset.asset_type },
          { label: "Enclave", value: asset.enclave || "—" },
          { label: "Version", value: asset.version || "—" },
        ]}
      />

      <AsideLayout
        main={<MappedElementsSection bundle={bundle} />}
        aside={
          <DetailsCard
            title="Asset details"
            rows={[
              { label: "Code", value: <span className="font-mono text-xs">{asset.code}</span> },
              { label: "Type", value: asset.asset_type },
              { label: "Vendor", value: asset.vendor },
              {
                label: "Version",
                value: (
                  <EditableText
                    value={asset.version}
                    mono
                    ariaLabel="Asset version"
                    onSave={(next) => saveAssetField({ version: next }, "Version updated")}
                  />
                ),
              },
              {
                label: "Enclave",
                value: (
                  <EditableText
                    value={asset.enclave}
                    ariaLabel="Asset enclave"
                    onSave={(next) => saveAssetField({ enclave: next }, "Enclave updated")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={asset.owner}
                    ariaLabel="Asset owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveAssetField({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "SBOM",
                value: (
                  <EditableSelect
                    value={asset.sbom_status}
                    ariaLabel="SBOM status"
                    options={toOptions(SBOM_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || asset.sbom_status} />}
                    onSave={(next) => saveAssetField({ sbom_status: next }, "SBOM updated")}
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={asset.status}
                    ariaLabel="Asset status"
                    options={toOptions(ASSET_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || asset.status} />}
                    onSave={(next) => saveAssetField({ status: next }, "Status updated")}
                  />
                ),
              },
            ]}
          />
        }
      />
    </div>
  );
}

// =====================================================================
// Phase 5B/5C: Evidence Versioning & Citations, POA&M Milestones, Risk
// Acceptance Ledger, and SAP/SAR Assessment Workspace Panels
// =====================================================================

function EvidenceGovernancePanel({
  evidenceId,
  mappedControls,
}: {
  evidenceId: string;
  mappedControls: string[];
}) {
  const { toast, bump } = useApp();
  const [versions, setVersions] = useState<
    Array<{
      id: string;
      version_num: number;
      file_name: string;
      file_size: number;
      sha256: string;
      uploaded_by: string;
      notes: string;
      created_at: string;
    }>
  >([]);
  const [citations, setCitations] = useState<
    Array<{
      id: string;
      control_code: string;
      objective_id: string;
      locator: string;
      excerpt: string;
    }>
  >([]);
  const [verOpen, setVerOpen] = useState(false);
  const [verFile, setVerFile] = useState<File | null>(null);
  const [verFileName, setVerFileName] = useState("");
  const [verNotes, setVerNotes] = useState("");
  const [citOpen, setCitOpen] = useState(false);
  const [citCtrl, setCitCtrl] = useState(mappedControls[0] || "AC-2");
  const [citObj, setCitObj] = useState("");
  const [citLoc, setCitLoc] = useState("");
  const [citExcerpt, setCitExcerpt] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [v, c] = await Promise.all([
        api.listEvidenceVersions(evidenceId),
        api.listEvidenceCitations(evidenceId),
      ]);
      setVersions(v);
      setCitations(c);
    } catch {
      // Ignore transient errors on initial load
    }
  };

  useEffect(() => {
    void load();
  }, [evidenceId]);

  const handleUploadVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    const fname = verFile?.name || verFileName.trim();
    if (!fname) return;
    setBusy(true);
    try {
      let fileId: string | undefined;
      let fileSize = verFile?.size || 0;
      if (verFile) {
        const up = await api.uploadFile(verFile, {
          kind: "evidence",
          entity_type: "evidence",
          entity_id: evidenceId,
        });
        fileId = up.id;
        fileSize = up.size;
      }
      await api.addEvidenceVersion(evidenceId, {
        file_id: fileId,
        file_name: fname,
        file_size: fileSize,
        notes: verNotes.trim(),
      });
      toast("New evidence version recorded with digest");
      setVerOpen(false);
      setVerFile(null);
      setVerFileName("");
      setVerNotes("");
      await load();
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleAddCitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!citCtrl.trim() || !citLoc.trim()) return;
    setBusy(true);
    try {
      await api.addEvidenceCitation(evidenceId, {
        control_code: citCtrl.trim().toUpperCase(),
        objective_id: citObj.trim() || undefined,
        locator: citLoc.trim(),
        excerpt: citExcerpt.trim() || undefined,
      });
      toast("Citation added");
      setCitOpen(false);
      setCitObj("");
      setCitLoc("");
      setCitExcerpt("");
      await load();
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-[#1f2128]">
              Evidence versions &amp; integrity
            </h2>
            <p className="text-[12px] text-[#6e7380]">
              Immutable version chain with checksum digest and reviewer provenance.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setVerOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#1f2128] hover:border-[#0b5cff] hover:text-[#0b5cff] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Upload new version
          </button>
        </div>
        {versions.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-[#e3e5e9] bg-[#fafafa] px-3 py-4 text-center text-[12.5px] text-[#6e7380]">
            No structured versions recorded yet. Upload v1/v2 to stamp checksum digest.
          </div>
        ) : (
          <div className="divide-y divide-[#f1f2f5]">
            {versions.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#eef4ff] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#0b5cff]">
                      v{v.version_num}
                    </span>
                    <span className="truncate text-[13px] font-medium text-[#1f2128]">
                      {v.file_name}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-[#6e7380]">
                    {v.uploaded_by} · {v.created_at.slice(0, 10)}
                    {v.file_size > 0 ? ` · ${Math.max(1, Math.round(v.file_size / 1024))} KB` : ""}
                    {v.notes ? ` · ${v.notes}` : ""}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-[#6e7380]">
                  digest:{v.sha256.slice(0, 14)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-[#1f2128]">
              Assessment citations &amp; locators
            </h2>
            <p className="text-[12px] text-[#6e7380]">
              Pin exact page, section, or line excerpts supporting SP 800-53A objectives.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!citCtrl && mappedControls[0]) setCitCtrl(mappedControls[0]);
              setCitOpen(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#1f2128] hover:border-[#0b5cff] hover:text-[#0b5cff] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add citation
          </button>
        </div>
        {citations.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-[#e3e5e9] bg-[#fafafa] px-3 py-4 text-center text-[12.5px] text-[#6e7380]">
            No locators pinned yet. Add page/section citations for assessor traceability.
          </div>
        ) : (
          <div className="space-y-2">
            {citations.map((c) => (
              <div
                key={c.id}
                className="rounded-[10px] border border-[#e3e5e9] bg-[#fafafa] px-3 py-2.5 text-[12.5px]"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#1f2128] border border-[#e3e5e9]">
                    {c.control_code}
                  </span>
                  {c.objective_id && (
                    <span className="font-mono text-[11px] text-[#0b5cff]">{c.objective_id}</span>
                  )}
                  <span className="font-medium text-[#1f2128]">{c.locator}</span>
                </div>
                {c.excerpt && <p className="mt-1 text-[12px] text-[#4b5162]">“{c.excerpt}”</p>}
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={verOpen} onClose={() => setVerOpen(false)} title="Upload new evidence version">
        <form onSubmit={handleUploadVersion} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Select file (optional)
            </label>
            <input
              type="file"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setVerFile(f);
                if (f && !verFileName) setVerFileName(f.name);
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-full file:border file:border-[#e3e5e9] file:bg-[#f7f8fa] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#1f2128]"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Version filename
            </label>
            <input
              required
              value={verFileName}
              onChange={(e) => setVerFileName(e.target.value)}
              placeholder="e.g. ac2-account-review-q4.pdf"
              className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 text-sm focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Change summary / notes
            </label>
            <textarea
              rows={2}
              value={verNotes}
              onChange={(e) => setVerNotes(e.target.value)}
              placeholder="What changed in this revision?"
              className="w-full rounded-[10px] border border-[#e3e5e9] p-2.5 text-sm focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setVerOpen(false)}
              className="h-9 rounded-lg border border-[#e3e5e9] px-4 text-xs font-semibold text-[#1f2128]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="h-9 rounded-lg bg-[#0b5cff] px-4 text-xs font-semibold text-white hover:bg-[#094ed6] disabled:opacity-60"
            >
              {busy ? "Recording…" : "Record version"}
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog open={citOpen} onClose={() => setCitOpen(false)} title="Add evidence citation">
        <form onSubmit={handleAddCitation} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Control code</label>
              <input
                required
                value={citCtrl}
                onChange={(e) => setCitCtrl(e.target.value)}
                placeholder="AC-2"
                className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 font-mono text-sm focus:border-[#0b5cff] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                800-53A Objective ID (optional)
              </label>
              <input
                value={citObj}
                onChange={(e) => setCitObj(e.target.value)}
                placeholder="AC-02a.[01]"
                className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 font-mono text-sm focus:border-[#0b5cff] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Locator (page / section / line)
            </label>
            <input
              required
              value={citLoc}
              onChange={(e) => setCitLoc(e.target.value)}
              placeholder="e.g. §4.2 Table 3, pp. 14-15"
              className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 text-sm focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Quoted excerpt (optional)
            </label>
            <textarea
              rows={2}
              value={citExcerpt}
              onChange={(e) => setCitExcerpt(e.target.value)}
              placeholder="Key verbatim statement from artifact…"
              className="w-full rounded-[10px] border border-[#e3e5e9] p-2.5 text-sm focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCitOpen(false)}
              className="h-9 rounded-lg border border-[#e3e5e9] px-4 text-xs font-semibold text-[#1f2128]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="h-9 rounded-lg bg-[#0b5cff] px-4 text-xs font-semibold text-white hover:bg-[#094ed6] disabled:opacity-60"
            >
              {busy ? "Saving…" : "Save citation"}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

function PoamMilestonesPanel({ poamId, users }: { poamId: string; users: string[] }) {
  const { toast, bump } = useApp();
  const [milestones, setMilestones] = useState<
    Array<{
      id: string;
      seq: number;
      title: string;
      due_date: string;
      status: string;
      owner: string;
      completed_at: string;
    }>
  >([]);
  const [slips, setSlips] = useState<
    Array<{
      id: string;
      previous_date: string;
      new_date: string;
      reason: string;
      changed_by: string;
      changed_at: string;
    }>
  >([]);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [owner, setOwner] = useState(users[0] || "ISSO");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const res = await api.listPoamMilestones(poamId);
      setMilestones(res.milestones);
      setSlips(res.slips);
    } catch {
      // Ignore transient errors
    }
  };

  useEffect(() => {
    void load();
  }, [poamId]);

  const toggleStatus = async (mid: string, current: string) => {
    const next = current === "Completed" ? "Planned" : "Completed";
    try {
      await api.updatePoamMilestone(mid, next);
      toast(`Milestone marked ${next}`);
      await load();
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      await api.addPoamMilestone(poamId, {
        title: title.trim(),
        due_date: dueDate || undefined,
        owner: owner || undefined,
      });
      toast("eMASS milestone added");
      setOpen(false);
      setTitle("");
      setDueDate("");
      await load();
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-[#1f2128]">
              Structured eMASS milestones
            </h2>
            <p className="text-[12px] text-[#6e7380]">
              Track sequenced remediation checkpoints and completion timestamps.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#1f2128] hover:border-[#0b5cff] hover:text-[#0b5cff] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add milestone
          </button>
        </div>

        {milestones.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-[#e3e5e9] bg-[#fafafa] px-3 py-4 text-center text-[12.5px] text-[#6e7380]">
            No structured milestones yet. Add checkpoints for OSCAL / eMASS export.
          </div>
        ) : (
          <div className="divide-y divide-[#f1f2f5]">
            {milestones.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                <label className="flex min-w-0 flex-1 items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={m.status === "Completed"}
                    onChange={() => void toggleStatus(m.id, m.status)}
                    className="mt-1 h-4 w-4 rounded border-[#cfd5e0] text-[#0b5cff]"
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-[13px] font-medium ${
                        m.status === "Completed" ? "line-through text-[#6e7380]" : "text-[#1f2128]"
                      }`}
                    >
                      MS-{m.seq}: {m.title}
                    </div>
                    <div className="text-[11.5px] text-[#6e7380]">
                      Owner {m.owner} · Due {m.due_date || "TBD"}
                      {m.completed_at ? ` · Completed ${m.completed_at.slice(0, 10)}` : ""}
                    </div>
                  </div>
                </label>
                <StatusBadge label={m.status} />
              </div>
            ))}
          </div>
        )}

        {slips.length > 0 && (
          <div className="border-t border-[#f1f2f5] pt-3 space-y-2">
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-[#6e7380]">
              Scheduled completion date slip ledger ({slips.length})
            </h3>
            {slips.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] bg-[#fff8ed] px-3 py-2 text-[12px] text-[#7a4b00]"
              >
                <span>
                  {s.previous_date} → <strong>{s.new_date}</strong> · {s.reason}
                </span>
                <span className="text-[11px] opacity-80">
                  {s.changed_by} · {s.changed_at.slice(0, 10)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={open} onClose={() => setOpen(false)} title="Add POA&M milestone">
        <form onSubmit={handleAdd} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Milestone description
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Deploy signed STIG GPO baseline to enclave nodes"
              className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 text-sm focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Due date</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 text-sm focus:border-[#0b5cff] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Milestone owner
              </label>
              <input
                value={owner}
                onChange={(e) => setOwner(e.target.value)}
                className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 text-sm focus:border-[#0b5cff] focus:outline-none"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="h-9 rounded-lg border border-[#e3e5e9] px-4 text-xs font-semibold text-[#1f2128]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="h-9 rounded-lg bg-[#0b5cff] px-4 text-xs font-semibold text-white hover:bg-[#094ed6] disabled:opacity-60"
            >
              {busy ? "Adding…" : "Add milestone"}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

function RiskAcceptanceLedgerPanel({
  riskId,
  currentStatus,
}: {
  riskId: string;
  currentStatus: string;
}) {
  const { toast, bump } = useApp();
  const [rows, setRows] = useState<
    Array<{
      id: string;
      step_role: string;
      actor: string;
      decision: string;
      rationale: string;
      expires_on: string;
      decided_at: string;
    }>
  >([]);
  const [role, setRole] = useState("ISSO");
  const [decision, setDecision] = useState("Endorsed");
  const [rationale, setRationale] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      setRows(await api.listRiskAcceptances(riskId));
    } catch {
      // Ignore transient load error
    }
  };

  useEffect(() => {
    void load();
  }, [riskId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.submitRiskAcceptance(riskId, {
        step_role: role,
        decision,
        rationale: rationale.trim() || undefined,
        expires_on: expiresOn || undefined,
      });
      toast(`${role} decision (${decision}) recorded`);
      setRationale("");
      await load();
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const steps = ["ISSO", "ISSM", "AO"];

  return (
    <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-[#1f2128]">
            3-step risk acceptance chain (ISSO → ISSM → AO)
          </h2>
          <p className="text-[12px] text-[#6e7380]">
            Structured endorsements prior to formal Authorizing Official acceptance.
          </p>
        </div>
        <StatusBadge label={currentStatus} />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {steps.map((stepRole) => {
          const match = [...rows].reverse().find((r) => r.step_role === stepRole);
          return (
            <div
              key={stepRole}
              className="rounded-[10px] border border-[#e3e5e9] bg-[#fafafa] p-3 space-y-1"
            >
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-bold text-[#1f2128]">{stepRole}</span>
                <StatusBadge label={match?.decision || "Pending"} />
              </div>
              {match ? (
                <div className="text-[11.5px] text-[#4b5162]">
                  {match.actor} · {match.decided_at.slice(0, 10)}
                  {match.expires_on ? ` · Exp ${match.expires_on}` : ""}
                </div>
              ) : (
                <div className="text-[11.5px] text-[#6e7380]">Awaiting step sign-off</div>
              )}
            </div>
          );
        })}
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-2 sm:grid-cols-4 border-t border-[#f1f2f5] pt-3"
      >
        <select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          className="h-9 rounded-[10px] border border-[#e3e5e9] bg-white px-2.5 text-xs font-medium"
        >
          <option value="ISSO">ISSO Endorsement</option>
          <option value="ISSM">ISSM Concurrence</option>
          <option value="AO">AO Decision</option>
        </select>
        <select
          value={decision}
          onChange={(e) => setDecision(e.target.value)}
          className="h-9 rounded-[10px] border border-[#e3e5e9] bg-white px-2.5 text-xs font-medium"
        >
          <option value="Endorsed">Endorsed</option>
          <option value="Accepted">Accepted</option>
          <option value="Rejected">Rejected</option>
        </select>
        <input
          type="date"
          value={expiresOn}
          onChange={(e) => setExpiresOn(e.target.value)}
          title="Acceptance expiration date"
          className="h-9 rounded-[10px] border border-[#e3e5e9] px-2.5 text-xs"
        />
        <button
          type="submit"
          disabled={busy}
          className="h-9 rounded-lg bg-[#0b5cff] px-3 text-xs font-semibold text-white hover:bg-[#094ed6] disabled:opacity-60 cursor-pointer"
        >
          {busy ? "Saving…" : "Record sign-off"}
        </button>
        <input
          value={rationale}
          onChange={(e) => setRationale(e.target.value)}
          placeholder="Compensating controls or acceptance conditions…"
          className="sm:col-span-4 h-9 rounded-[10px] border border-[#e3e5e9] px-3 text-xs"
        />
      </form>
    </div>
  );
}

function AssessmentWorkspacePanel({
  assessmentId,
  assessmentTitle,
  programId,
}: {
  assessmentId: string;
  assessmentTitle: string;
  programId: string;
}) {
  const { toast, bump, navigate } = useApp();
  const [ws, setWs] = useState<{
    plan_controls: Array<{
      id: string;
      control_code: string;
      title: string;
      implementation_status: string;
      assessment_status: string;
      methods: string;
      assessor: string;
    }>;
    sar_revisions: Array<{
      id: string;
      rev_number: number;
      title: string;
      summary: string;
      findings_opened: number;
      published_by: string;
      published_at: string;
    }>;
    determinations_count: number;
  } | null>(null);
  const [sapOpen, setSapOpen] = useState(false);
  const [controlCodesInput, setControlCodesInput] = useState("");
  const [methodsInput, setMethodsInput] = useState("Examine, Interview, Test");
  const [sarSummary, setSarSummary] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const data = await api.getAssessmentWorkspace(assessmentId);
      setWs(data);
    } catch {
      // Ignore transient error
    }
  };

  useEffect(() => {
    void load();
  }, [assessmentId]);

  const handleAddControls = async (e: React.FormEvent) => {
    e.preventDefault();
    const codes = controlCodesInput
      .split(/[\s,;]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (codes.length === 0) return;
    setBusy(true);
    try {
      const res = await api.addAssessmentPlanControls(assessmentId, {
        control_codes: codes,
        methods: methodsInput.trim() || undefined,
      });
      toast(`Added ${res.added} control(s) to SAP`);
      setSapOpen(false);
      setControlCodesInput("");
      await load();
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handlePublishSar = async () => {
    setBusy(true);
    try {
      const res = await api.publishAssessmentSar(assessmentId, {
        title: `${assessmentTitle} — SAR`,
        summary: sarSummary.trim() || undefined,
      });
      toast(`Published SAR Rev ${res.rev_number} (${res.findings_opened} finding(s) auto-opened)`);
      setSarSummary("");
      await load();
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-[#1f2128]">
              Security Assessment Plan (SAP) scope &amp; SAR publishing
            </h2>
            <p className="text-[12px] text-[#6e7380]">
              {ws
                ? `${ws.plan_controls.length} planned control(s) · ${ws.determinations_count} objective determination(s) in ${programId}`
                : "Loading workspace…"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigate("/controls")}
              className="inline-flex items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#1f2128] hover:border-[#0b5cff] hover:text-[#0b5cff] cursor-pointer"
            >
              View objective determinations
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setSapOpen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 py-1.5 text-[12px] font-semibold text-[#1f2128] hover:border-[#0b5cff] hover:text-[#0b5cff] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add controls to SAP
            </button>
          </div>
        </div>

        {ws && ws.plan_controls.length === 0 ? (
          <div className="rounded-[10px] border border-dashed border-[#e3e5e9] bg-[#fafafa] px-3 py-4 text-center text-[12.5px] text-[#6e7380]">
            No controls scoped into this SAP yet. Add controls (e.g. AC-2, AU-6, SI-2) to begin
            assessment.
          </div>
        ) : (
          <div className="divide-y divide-[#f1f2f5]">
            {(ws?.plan_controls || []).map((pc) => (
              <div key={pc.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => navigate(`/controls/${encodeURIComponent(pc.control_code)}`)}
                    className="rounded bg-[#eef4ff] px-1.5 py-0.5 font-mono text-[11.5px] font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                  >
                    {pc.control_code}
                  </button>
                  <span className="truncate text-[13px] font-medium text-[#1f2128]">
                    {pc.title}
                  </span>
                  <span className="text-[11.5px] text-[#6e7380]">· {pc.methods}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusBadge label={pc.implementation_status} />
                  <StatusBadge label={pc.assessment_status} />
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-[#f1f2f5] pt-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-[#1f2128]">
              Security Assessment Report (SAR) revisions ({ws?.sar_revisions.length || 0})
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePublishSar()}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0b5cff] px-3.5 py-1.5 text-[12px] font-semibold text-white hover:bg-[#094ed6] disabled:opacity-60 cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {busy ? "Publishing…" : "Publish SAR"}
            </button>
          </div>
          <input
            value={sarSummary}
            onChange={(e) => setSarSummary(e.target.value)}
            placeholder="Optional SAR executive notes (Other-than-Satisfied scoped controls automatically open findings)…"
            className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 text-xs focus:border-[#0b5cff] focus:outline-none"
          />
          {(ws?.sar_revisions || []).map((rev) => (
            <div
              key={rev.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[#e3e5e9] bg-[#fafafa] px-3 py-2 text-[12px]"
            >
              <div>
                <span className="font-semibold text-[#1f2128]">Rev {rev.rev_number}</span> ·{" "}
                {rev.title}
                {rev.summary && <span className="text-[#4b5162]"> — {rev.summary}</span>}
              </div>
              <span className="text-[11px] text-[#6e7380]">
                {rev.findings_opened} finding(s) opened · {rev.published_by} ·{" "}
                {rev.published_at.slice(0, 10)}
              </span>
            </div>
          ))}
        </div>
      </div>

      <Dialog
        open={sapOpen}
        onClose={() => setSapOpen(false)}
        title="Add controls to Security Assessment Plan"
      >
        <form onSubmit={handleAddControls} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Control codes (comma or space separated)
            </label>
            <input
              required
              value={controlCodesInput}
              onChange={(e) => setControlCodesInput(e.target.value)}
              placeholder="AC-2, AU-6, IA-2, SI-2"
              className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 font-mono text-sm focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Assessment methods
            </label>
            <input
              value={methodsInput}
              onChange={(e) => setMethodsInput(e.target.value)}
              placeholder="Examine, Interview, Test"
              className="h-9 w-full rounded-[10px] border border-[#e3e5e9] px-3 text-sm focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setSapOpen(false)}
              className="h-9 rounded-lg border border-[#e3e5e9] px-4 text-xs font-semibold text-[#1f2128]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="h-9 rounded-lg bg-[#0b5cff] px-4 text-xs font-semibold text-white hover:bg-[#094ed6] disabled:opacity-60"
            >
              {busy ? "Adding…" : "Add to SAP"}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
