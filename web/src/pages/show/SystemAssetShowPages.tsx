import { useEffect, useState } from "react";
import { Download, Plus } from "lucide-react";
import { api } from "@/api/client";
import { SystemDecompositionTree } from "@/components/boundary/SystemDecompositionTree";
import { DataTable, type ColumnDef } from "@/components/primitives/DataTable";
import { Dialog } from "@/components/primitives/Dialog";
import { EditableSelect, EditableText, EditableProse } from "@/components/primitives/Editable";
import {
  AsideLayout,
  DetailsCard,
  RecordPageHeader,
  TraceBand,
} from "@/components/primitives/RecordLayout";
import { PreviewTarget, RecordPreviewDrawer } from "@/components/primitives/RecordPreviewDrawer";
import { RowActionsMenu } from "@/components/primitives/RowActionsMenu";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/context/AppContext";
import { buildChainStages, RecordLoadShell, useRecordBundle } from "@/hooks/useRecordBundle";
import {
  ASSET_STATUSES,
  SBOM_STATUSES,
  SYSTEM_KINDS,
  SYSTEM_STATUSES,
} from "@/lib/vocabulary";
import type {
  Assessment,
  Control,
  Evidence,
  Finding,
  InventoryAsset,
  LruSoftwareArtifact,
  Requirement,
  StigRule,
  SystemRecord,
} from "@/types";
import { MappedElementsSection, SectionCard, toOptions } from "./showShared";

/* ==================== SYSTEM & SUBSYSTEM SHOW PAGE ==================== */

export function SystemShowPage({ id }: { id: string }) {
  const { activeProgramId, users, toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<SystemRecord>("system", id, true);
  const sys = bundle?.record ?? null;
  const [tab, setTab] = useState<
    | "overview"
    | "decomposition"
    | "controls"
    | "requirements"
    | "evidence"
    | "assets"
    | "assessments"
    | "findings"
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
      render: (c) => <span className="font-mono text-xs font-semibold text-primary">{c.code}</span>,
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
      render: (r) => <span className="font-mono text-xs text-muted-foreground">{r.code}</span>,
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
      render: (e) => <span className="font-mono text-xs text-muted-foreground">{e.code}</span>,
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
      render: (a) => <span className="font-mono text-xs text-muted-foreground">{a.code}</span>,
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
      render: (s) => <span className="font-mono text-xs text-muted-foreground">{s.vuln_id}</span>,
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
        system_id: sys.id,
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

  const sysSoftware = bundle.system_extras?.software_artifacts ?? [];
  const parentSys = bundle.system_extras?.parent_system ?? null;
  const linkedProduct = bundle.system_extras?.product ?? null;
  const scopedSystems = [sys, ...(bundle.systems ?? []).filter((s) => s.id !== sys.id)];
  const fndStigCount = bundle.findings.length + bundle.stig_rules.length;

  const asmtCols: ColumnDef<Assessment>[] = [
    {
      key: "title",
      header: "Assessment",
      sortValue: (a) => a.title,
      render: (a) => <span className="font-semibold text-foreground">{a.title}</span>,
    },
    { key: "kind", header: "Type", sortValue: (a) => a.kind, render: (a) => a.kind },
    {
      key: "lead",
      header: "Lead assessor",
      sortValue: (a) => a.lead_assessor,
      render: (a) => a.lead_assessor,
    },
    {
      key: "window",
      header: "Window",
      render: (a) => (
        <span className="font-mono text-xs text-muted-foreground">
          {a.window_start || "—"} → {a.window_end || "—"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      sortValue: (a) => a.status,
      render: (a) => <StatusBadge label={a.status} />,
    },
  ];

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "System & boundary", route: "/system" },
          ...(parentSys
            ? [{ label: parentSys.code, route: `/systems/${encodeURIComponent(parentSys.id)}` }]
            : []),
        ]}
        currentTrailLabel={sys.code}
        controlCode={sys.code}
        title={sys.name}
        badges={
          <>
            <StatusBadge label={sys.boundary_status || sys.status} />
            <StatusBadge label={sys.assessment_status || "In Progress"} />
            <StatusBadge label={sys.kind} />
            {linkedProduct && (
              <span className="rounded-full border border-info-border bg-primary-soft px-2.5 py-0.5 text-[11px] font-medium text-primary">
                Product {linkedProduct.code}
              </span>
            )}
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={api.systemSbomDownloadUrl(sys.id)}
              download={`${sys.code}-system-sbom.cdx.json`}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground hover:border-info-border hover:bg-primary-soft hover:text-primary"
            >
              <Download className="h-3.5 w-3.5" />
              System SBOM (.cdx.json)
            </a>
            <Button
              type="button"
              size="sm"
              className="rounded-full"
              onClick={() => setAssetOpen(true)}
            >
              <Plus className="h-3.5 w-3.5" />
              Add asset
            </Button>
            <RowActionsMenu
              triggerVariant="header"
              ariaLabel="More system actions"
              items={[
                {
                  label: "Allocate requirement",
                  icon: <Plus className="h-3.5 w-3.5" />,
                  onClick: () => setReqOpen(true),
                },
              ]}
            />
          </div>
        }
        facts={[
          { label: "Baseline", value: sys.baseline_name || "Unassigned" },
          { label: "Owner", value: sys.owner || "Unassigned" },
          { label: "LRUs / Assets", value: bundle.inventory_assets.length },
          { label: "SW / Firmware", value: sysSoftware.length },
        ]}
        tabs={[
          { key: "overview", label: "Overview" },
          {
            key: "decomposition",
            label: "Decomposition & SBOM",
            count: sysSoftware.length || bundle.inventory_assets.length,
          },
          { key: "controls", label: "Controls", count: bundle.controls.length },
          { key: "requirements", label: "Requirements", count: bundle.requirements.length },
          { key: "evidence", label: "Evidence", count: bundle.evidence.length },
          { key: "assets", label: "Assets", count: bundle.inventory_assets.length },
          { key: "assessments", label: "Assessments", count: bundle.assessments.length },
          { key: "findings", label: "Findings & STIG", count: fndStigCount },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <TraceBand stages={buildChainStages(bundle, "system")} activeStage="system" />

      {tab === "decomposition" && (
        <SystemDecompositionTree
          programId={sys.program_id || activeProgramId}
          systems={scopedSystems}
          assets={bundle.inventory_assets}
          softwareArtifacts={sysSoftware}
          allowAddSystem={false}
          initialSystemFilter={sys.parent_system_id ? "all" : sys.id}
          onRefresh={bump}
        />
      )}

      {tab === "overview" && (
        <AsideLayout
          main={
            <>
              <SectionCard
                title="System boundary & architectural scope"
              >
                <EditableProse
                  value={sys.description}
                  ariaLabel="System description"
                  rows={4}
                  placeholder="Describe subsystem interfaces, hosted LRUs, and boundary responsibilities…"
                  onSave={(next) => saveSys({ description: next }, "Boundary scope saved")}
                />
              </SectionCard>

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
                      options={toOptions(SYSTEM_KINDS)}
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
                      options={toOptions(SYSTEM_STATUSES)}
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

      {tab === "assessments" && (
        <DataTable
          rows={bundle.assessments}
          rowKey={(a) => a.id}
          columns={asmtCols}
          searchPlaceholder="Filter assessments covering this system…"
          searchText={(a) => `${a.title} ${a.kind} ${a.lead_assessor}`}
          onRowClick={(a) => navigate(`/assessments/${encodeURIComponent(a.id)}`)}
          emptyTitle="No assessments scoped to this system yet"
        />
      )}

      {tab === "findings" && (
        <div className="space-y-6">
          <section className="space-y-2.5">
            <h3 className="text-[15px] font-semibold text-foreground">Assessment findings</h3>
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
            <h3 className="text-[15px] font-semibold text-foreground">STIG benchmark rules</h3>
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
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setReqOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="sys-alloc-req-form" size="sm">
              Allocate requirement
            </Button>
          </>
        }
      >
        <form id="sys-alloc-req-form" onSubmit={addReq} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="sys-req-title" className="text-xs text-muted-foreground">
              Requirement title
            </Label>
            <Input
              id="sys-req-title"
              required
              value={reqTitle}
              onChange={(e) => setReqTitle(e.target.value)}
              placeholder="e.g. Dual-redundant clock holdover under GNSS denial"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sys-req-stmt" className="text-xs text-muted-foreground">
              Statement
            </Label>
            <Textarea
              id="sys-req-stmt"
              rows={3}
              value={reqStatement}
              onChange={(e) => setReqStatement(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sys-req-ctl" className="text-xs text-muted-foreground">
              Control code
            </Label>
            <Input
              id="sys-req-ctl"
              value={reqControl}
              onChange={(e) => setReqControl(e.target.value)}
              className="font-mono"
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={assetOpen}
        onClose={() => setAssetOpen(false)}
        title={`Add inventory asset to ${sys.code}`}
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setAssetOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="sys-add-asset-form" size="sm">
              Add asset
            </Button>
          </>
        }
      >
        <form id="sys-add-asset-form" onSubmit={addAsset} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sys-asset-code" className="text-xs text-muted-foreground">
                Asset code
              </Label>
              <Input
                id="sys-asset-code"
                value={assetCode}
                onChange={(e) => setAssetCode(e.target.value)}
                placeholder="LRU-021"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sys-asset-type" className="text-xs text-muted-foreground">
                Type
              </Label>
              <Input
                id="sys-asset-type"
                value={assetType}
                onChange={(e) => setAssetType(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sys-asset-name" className="text-xs text-muted-foreground">
              Component name
            </Label>
            <Input
              id="sys-asset-name"
              required
              value={assetName}
              onChange={(e) => setAssetName(e.target.value)}
              placeholder="Optical Interconnect Module"
            />
          </div>
        </form>
      </Dialog>
    </div>
  );
}

/* ==================== INVENTORY ASSET SHOW PAGE ==================== */

export function AssetShowPage({ id }: { id: string }) {
  const { users, toast, bump, revision } = useApp();
  const { bundle, loading, error } = useRecordBundle<InventoryAsset>("asset", id, true);
  const asset = bundle?.record ?? null;
  const [swArtifacts, setSwArtifacts] = useState<LruSoftwareArtifact[]>([]);

  useEffect(() => {
    if (!asset?.program_id) return;
    let cancelled = false;
    api
      .getSystemHub(asset.program_id)
      .then((hub) => {
        if (!cancelled) {
          setSwArtifacts((hub.software_artifacts ?? []).filter((sw) => sw.asset_id === asset.id));
        }
      })
      .catch(() => {
        if (!cancelled) setSwArtifacts([]);
      });
    return () => {
      cancelled = true;
    };
  }, [asset?.id, asset?.program_id, revision]);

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
        main={
          <div className="space-y-5">
            <SectionCard
              title={`Tier-4 Software, Firmware & SBOMs (${swArtifacts.length})`}
            >
              {swArtifacts.length === 0 ? (
                <p className="text-[13px] text-muted-foreground">
                  No software or firmware artifacts mapped to {asset.code} yet. Open System & boundary → Decomposition & SBOM to register firmware.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {swArtifacts.map((sw) => {
                    const cves = (sw.packages ?? []).filter((p) => p.cve_id.trim().length > 0);
                    return (
                      <div
                        key={sw.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/15 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-primary">
                              {sw.code}
                            </span>
                            <span className="text-[13.5px] font-semibold text-foreground">
                              {sw.name}
                            </span>
                            <span className="font-mono text-xs text-muted-foreground">
                              v{sw.version}
                            </span>
                            <StatusBadge label={sw.sbom_status} />
                          </div>
                          <p className="mt-0.5 text-[12px] text-muted-foreground tabular-nums">
                            {sw.artifact_kind} · {sw.supplier || asset.vendor} ·{" "}
                            {sw.packages?.length ?? 0} packages
                            {cves.length > 0 ? ` · ${cves.length} CVE(s)` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            className="rounded-full"
                            onClick={async () => {
                              try {
                                await api.generateSoftwareSbom(sw.id);
                                toast(`Generated CycloneDX 1.5 SBOM for ${sw.code}`);
                                bump();
                              } catch (err) {
                                toast(
                                  err instanceof Error ? err.message : "Could not generate SBOM",
                                  "error",
                                );
                              }
                            }}
                          >
                            Generate SBOM
                          </Button>
                          <a
                            href={api.softwareSbomDownloadUrl(sw.id)}
                            download={`${sw.code}-sbom.cdx.json`}
                            className="inline-flex h-6 items-center gap-1 rounded-full border border-border bg-card px-2.5 text-[11.5px] font-medium text-foreground hover:border-info-border hover:bg-primary-soft hover:text-primary"
                          >
                            <Download className="h-3 w-3" />
                            .cdx.json
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>

            <MappedElementsSection bundle={bundle} />
          </div>
        }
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
