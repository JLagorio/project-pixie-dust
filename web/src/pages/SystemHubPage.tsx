import React, { useEffect, useState } from "react";
import { CheckCircle2, Layers, Plus, RefreshCw, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type {
  ComponentRecord,
  Interconnection,
  InventoryAsset,
  ItcscField,
  PpsmEntry,
  ProductCatalogEntry,
  ProgramAdoptionRecord,
  ProgramAdoptionsResp,
  SystemHubBundle,
  SystemRecord,
} from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import { EditableProse, EditableSelect } from "../components/primitives/Editable";
import { LineTabs } from "../components/primitives/LineTabs";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { DonutSummaryCard, ProgressSummaryCard } from "../components/primitives/Visualizations";

type SysTab = "inventory" | "reuse" | "boundary" | "providers" | "interconnections";

export function SystemHubPage({ initialTab = "inventory" }: { initialTab?: SysTab }) {
  const { activeProgramId, revision, bump, toast, navigate } = useApp();
  const [tab, setTab] = useState<SysTab>(initialTab);
  const [bundle, setBundle] = useState<SystemHubBundle | null>(null);
  const [adoptionsData, setAdoptionsData] = useState<ProgramAdoptionsResp | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);

  const [pullOpen, setPullOpen] = useState(false);
  const [pullKind, setPullKind] = useState<"product" | "component">("product");
  const [catalogProducts, setCatalogProducts] = useState<ProductCatalogEntry[]>([]);
  const [catalogComponents, setCatalogComponents] = useState<ComponentRecord[]>([]);
  const [pullSourceId, setPullSourceId] = useState("");
  const [pullDeltaStatus, setPullDeltaStatus] = useState<"Inherited" | "Modified here">("Inherited");
  const [pullNote, setPullNote] = useState("");
  const [pullBusy, setPullBusy] = useState(false);

  const [assetOpen, setAssetOpen] = useState(false);
  const [aCode, setACode] = useState("");
  const [aName, setAName] = useState("");
  const [aType, setAType] = useState("Hardware LRU");
  const [aVendor, setAVendor] = useState("Apex MicroSystems");
  const [aVer, setAVer] = useState("1.0.0");

  const [interOpen, setInterOpen] = useState(false);
  const [iPartner, setIPartner] = useState("");
  const [iType, setIType] = useState("ISA / MOU");
  const [iDir, setIDir] = useState("Bidirectional");
  const [iCls, setICls] = useState("CUI");
  const [iExpires, setIExpires] = useState("2027-12-31");

  const [ppsmOpen, setPpsmOpen] = useState(false);
  const [pPort, setPPort] = useState("");
  const [pProto, setPProto] = useState("TCP");
  const [pSvc, setPSvc] = useState("");
  const [pDir, setPDir] = useState("Inbound");
  const [pJust, setPJust] = useState("");

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void Promise.all([
      api.getSystemHub(activeProgramId),
      api.getProgramAdoptions(activeProgramId).catch(() => null),
    ])
      .then(([res, adopt]) => {
        setBundle(res);
        setAdoptionsData(adopt);
      })
      .catch(() => {});
  }, [activeProgramId, revision]);

  useEffect(() => {
    if (!pullOpen) return;
    void Promise.all([api.listProductCatalog(), api.listComponents()])
      .then(([prods, cmps]) => {
        setCatalogProducts(prods);
        setCatalogComponents(cmps);
        if (pullKind === "product" && prods.length > 0 && !prods.some((p) => p.product.id === pullSourceId)) {
          setPullSourceId(prods[0].product.id);
        } else if (pullKind === "component" && cmps.length > 0 && !cmps.some((c) => c.id === pullSourceId)) {
          setPullSourceId(cmps[0].id);
        }
      })
      .catch(() => {});
  }, [pullOpen, pullKind]);

  const sysCols: ColumnDef<SystemRecord>[] = [
    {
      key: "code",
      header: "Code",
      sortValue: (s) => s.code,
      render: (s) => <span className="font-mono text-xs font-semibold text-[#0b5cff]">{s.code}</span>,
    },
    {
      key: "name",
      header: "System / Subsystem",
      sortValue: (s) => s.name,
      render: (s) => <span className="font-medium text-slate-900">{s.name}</span>,
    },
    { key: "kind", header: "Kind", sortValue: (s) => s.kind, render: (s) => s.kind },
    { key: "baseline", header: "Baseline", sortValue: (s) => s.baseline_name, render: (s) => s.baseline_name || "—" },
    { key: "owner", header: "Owner", sortValue: (s) => s.owner, render: (s) => s.owner || "—" },
    { key: "status", header: "Status", sortValue: (s) => s.status, render: (s) => <StatusBadge label={s.status} /> },
  ];

  const switchTab = (next: SysTab) => {
    setTab(next);
    if (next === "inventory") navigate("/system");
    else if (next === "reuse") setTab("reuse");
    else if (next === "boundary") navigate("/boundary");
    else if (next === "providers") navigate("/providers");
    else if (next === "interconnections") navigate("/interconnections");
  };

  const handlePullFromLibrary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pullSourceId) return;
    setPullBusy(true);
    try {
      const res = await api.adoptIntoProgram(activeProgramId, {
        source_kind: pullKind,
        source_id: pullSourceId,
        delta_status: pullDeltaStatus,
        modified_note: pullNote.trim() || undefined,
      });
      setPullOpen(false);
      setPullNote("");
      bump();
      toast(`Pulled into program · ${res.summary.inherited_count} controls inherited`);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setPullBusy(false);
    }
  };

  const handleToggleDelta = async (row: ProgramAdoptionRecord) => {
    const nextStatus = row.delta_status === "Modified here" ? "Inherited" : "Modified here";
    const nextNote =
      nextStatus === "Modified here"
        ? row.modified_note || "Program-specific configuration delta requiring delta assessment"
        : "";
    try {
      await api.updateProgramAdoption(activeProgramId, row.id, {
        delta_status: nextStatus,
        modified_note: nextNote,
      });
      bump();
      toast(`${row.source_code} marked ${nextStatus}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const adoptionCols: ColumnDef<ProgramAdoptionRecord>[] = [
    {
      key: "item",
      header: "Library item",
      sortValue: (a) => a.source_name,
      render: (a) => (
        <div className="min-w-0">
          <div className="font-semibold text-[#1f2128]">{a.source_name}</div>
          <div className="font-mono text-[11.5px] text-[#6e7380]">{a.source_code}</div>
        </div>
      ),
    },
    {
      key: "kind",
      header: "Type",
      nowrap: true,
      sortValue: (a) => a.source_kind,
      render: (a) => (
        <span className="text-xs font-medium capitalize text-[#4a4f5c]">{a.source_kind}</span>
      ),
    },
    {
      key: "ver",
      header: "Version",
      nowrap: true,
      sortValue: (a) => a.version,
      render: (a) => <span className="font-mono text-xs text-[#4a4f5c]">{a.version || "—"}</span>,
    },
    {
      key: "claims",
      header: "Claimed controls",
      sortValue: (a) => a.claimed_controls.length,
      render: (a) => (
        <div className="space-y-0.5">
          <div className="num text-xs font-semibold text-[#1f2128]">
            {a.claimed_controls.length} controls
          </div>
          {a.claimed_controls.length > 0 && (
            <div className="max-w-[260px] truncate font-mono text-[11px] text-[#6e7380]">
              {a.claimed_controls.slice(0, 6).join(", ")}
              {a.claimed_controls.length > 6 ? ` +${a.claimed_controls.length - 6}` : ""}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "delta",
      header: "Reuse standing",
      nowrap: true,
      sortValue: (a) => a.delta_status,
      render: (a) => (
        <div className="space-y-0.5">
          <StatusBadge label={a.delta_status} />
          {a.modified_note && (
            <div className="max-w-[220px] truncate text-[11px] text-[#6e7380]">{a.modified_note}</div>
          )}
        </div>
      ),
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      nowrap: true,
      render: (a) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void handleToggleDelta(a);
          }}
          className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#d6dae2] bg-white px-2.5 text-[11.5px] font-medium text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#f5f7fa] cursor-pointer"
        >
          <RefreshCw className="h-3 w-3 text-[#5e6370]" />
          {a.delta_status === "Modified here" ? "Restore inherited" : "Mark modified"}
        </button>
      ),
    },
  ];

  const handleAddAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createInventoryAsset(activeProgramId, {
        code: aCode,
        name: aName,
        asset_type: aType,
        vendor: aVendor,
        version: aVer,
      });
      setAssetOpen(false);
      setACode("");
      setAName("");
      bump();
      toast(`Added asset ${created.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleAddInterconnection = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createInterconnection(activeProgramId, {
        partner_system: iPartner,
        agreement_type: iType,
        direction: iDir,
        classification: iCls,
        expires_on: iExpires,
      });
      setInterOpen(false);
      setIPartner("");
      bump();
      toast(`Added interconnection ${created.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleAddPpsm = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createPpsm(activeProgramId, {
        port: pPort,
        protocol: pProto,
        service_name: pSvc,
        direction: pDir,
        justification: pJust,
      });
      setPpsmOpen(false);
      setPPort("");
      setPSvc("");
      setPJust("");
      bump();
      toast(`Added PPSM ${created.protocol}/${created.port}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const assetCols: ColumnDef<InventoryAsset>[] = [
    {
      key: "name",
      header: "Asset / LRU",
      sortValue: (a) => a.name,
      render: (a) => <span className="font-semibold text-slate-900">{a.name}</span>,
    },
    {
      key: "type",
      header: "Type",
      nowrap: true,
      sortValue: (a) => a.asset_type,
      render: (a) => <span className="text-xs text-slate-600">{a.asset_type}</span>,
    },
    {
      key: "vendor",
      header: "Vendor",
      nowrap: true,
      sortValue: (a) => a.vendor,
      render: (a) => <span className="text-xs text-slate-600">{a.vendor}</span>,
    },
    { key: "ver", header: "Baseline / Version", sortValue: (a) => a.version, render: (a) => <span className="font-mono text-xs">{a.version}</span> },
    { key: "enc", header: "Enclave", nowrap: true, sortValue: (a) => a.enclave, render: (a) => <span className="whitespace-nowrap text-xs text-slate-700">{a.enclave}</span> },
    { key: "sbom", header: "SBOM", nowrap: true, sortValue: (a) => a.sbom_status, render: (a) => <StatusBadge label={a.sbom_status} /> },
    {
      key: "act",
      header: "Actions",
      align: "right",
      nowrap: true,
      render: (a) => (
        <button
          type="button"
          onClick={async (e) => {
            e.stopPropagation();
            await api.deleteInventoryAsset(a.id);
            bump();
            toast(`Removed ${a.code}`);
          }}
          aria-label={`Remove ${a.code}`}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      ),
    },
  ];

  const interCols: ColumnDef<Interconnection>[] = [
    {
      key: "partner",
      header: "Partner system",
      sortValue: (i) => i.partner_system,
      render: (i) => <span className="font-semibold text-slate-900">{i.partner_system}</span>,
    },
    {
      key: "type",
      header: "Agreement",
      nowrap: true,
      sortValue: (i) => i.agreement_type,
      render: (i) => <span className="text-xs text-slate-600">{i.agreement_type}</span>,
    },
    {
      key: "dir",
      header: "Direction",
      nowrap: true,
      sortValue: (i) => i.direction,
      render: (i) => <span className="text-xs text-slate-600">{i.direction}</span>,
    },
    { key: "cls", header: "Classification", nowrap: true, sortValue: (i) => i.classification, render: (i) => <StatusBadge label={i.classification} /> },
    { key: "exp", header: "Expires", nowrap: true, sortValue: (i) => i.expires_on, render: (i) => <span className="num whitespace-nowrap text-xs text-slate-600">{i.expires_on}</span> },
    { key: "status", header: "Status", nowrap: true, sortValue: (i) => i.status, render: (i) => <StatusBadge label={i.status} /> },
  ];

  const ppsmCols: ColumnDef<PpsmEntry>[] = [
    {
      key: "port",
      header: "Port / Protocol",
      nowrap: true,
      sortValue: (p) => p.port,
      render: (p) => <span className="whitespace-nowrap font-mono font-semibold text-slate-900">{p.protocol}/{p.port}</span>,
    },
    {
      key: "svc",
      header: "Service",
      sortValue: (p) => p.service_name,
      render: (p) => <span className="font-medium text-slate-900">{p.service_name}</span>,
    },
    {
      key: "flow",
      header: "Flow",
      nowrap: true,
      sortValue: (p) => p.source_zone,
      render: (p) => <span className="text-xs text-slate-600">{p.source_zone} → {p.dest_zone}</span>,
    },
    { key: "dir", header: "Direction", nowrap: true, sortValue: (p) => p.direction, render: (p) => <span className="whitespace-nowrap text-xs text-slate-600">{p.direction}</span> },
    { key: "status", header: "Status", nowrap: true, sortValue: (p) => p.status, render: (p) => <StatusBadge label={p.status} /> },
    {
      key: "act",
      header: "Actions",
      align: "right",
      render: (p) => (
        <button
          type="button"
          onClick={async (e) => {
            e.stopPropagation();
            await api.deletePpsm(p.id);
            bump();
            toast(`Deleted PPSM ${p.protocol}/${p.port}`);
          }}
          aria-label={`Delete port ${p.port}`}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>System &amp; boundary</h1>
        <div className="flex flex-wrap gap-2">
          {(tab === "inventory" || tab === "reuse") && (
            <button
              type="button"
              onClick={() => setPullOpen(true)}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[12.5px] font-medium cursor-pointer ${
                tab === "reuse"
                  ? "bg-[#0b5cff] text-white hover:bg-[#0a4fdb]"
                  : "border border-[#d6dae2] bg-white text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#fafbfc]"
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              Pull from library
            </button>
          )}
          {tab === "inventory" && (
            <button
              type="button"
              onClick={() => setAssetOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add asset
            </button>
          )}
          {tab === "interconnections" && (
            <>
              <button
                type="button"
                onClick={() => setInterOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d6dae2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#fafbfc] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 text-[#5e6370]" />
                Add ISA / MOU
              </button>
              <button
                type="button"
                onClick={() => setPpsmOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add PPSM port
              </button>
            </>
          )}
        </div>
      </div>

      <LineTabs
        ariaLabel="System and boundary views"
        tabs={[
          { id: "inventory" as SysTab, label: "Inventory", count: bundle?.assets.length || 0 },
          { id: "reuse" as SysTab, label: "Reuse & delta", count: adoptionsData?.adoptions.length || 0 },
          { id: "boundary" as SysTab, label: "Boundary & ITCSC", count: bundle?.itcsc.length || 0 },
          { id: "providers" as SysTab, label: "Providers", count: bundle?.providers.length || 0 },
          { id: "interconnections" as SysTab, label: "Interconnections & PPSM", count: bundle?.ppsm.length || 0 },
        ]}
        active={tab}
        onChange={switchTab}
      />

      {tab === "reuse" && (
        <div className="space-y-4">
          {adoptionsData && (
            <div className="grid gap-4 lg:grid-cols-2">
              <DonutSummaryCard
                title="Control provenance"
                centerValue={`${adoptionsData.summary.reuse_pct}%`}
                centerLabel="reused"
                segments={[
                  {
                    key: "inherited",
                    label: "Inherited from library",
                    value: adoptionsData.summary.inherited_count,
                    color: "#16a34a",
                  },
                  {
                    key: "modified",
                    label: "Modified here (delta)",
                    value: adoptionsData.summary.modified_count,
                    color: "#d97706",
                  },
                  {
                    key: "program",
                    label: "Program-specific",
                    value: adoptionsData.summary.program_only_count,
                    color: "#cbd5e1",
                  },
                ]}
              />
              <ProgressSummaryCard
                title="Product library inheritance"
                headline={`${adoptionsData.summary.inherited_count} / ${adoptionsData.summary.total_controls} controls`}
                subtitle={`${adoptionsData.adoptions.length} library items adopted into this program`}
                segments={[
                  {
                    pct:
                      adoptionsData.summary.total_controls > 0
                        ? (adoptionsData.summary.inherited_count / adoptionsData.summary.total_controls) * 100
                        : 0,
                    color: "#16a34a",
                  },
                  {
                    pct:
                      adoptionsData.summary.total_controls > 0
                        ? (adoptionsData.summary.modified_count / adoptionsData.summary.total_controls) * 100
                        : 0,
                    color: "#d97706",
                  },
                ]}
                footerLeft={`${adoptionsData.summary.modified_count} modified delta controls`}
                footerRight={`${adoptionsData.summary.program_only_count} program-only`}
                insetMetrics={[
                  {
                    label: "Adopted products",
                    fraction: `${adoptionsData.adoptions.filter((a) => a.source_kind === "product").length}`,
                  },
                  {
                    label: "Adopted components",
                    fraction: `${adoptionsData.adoptions.filter((a) => a.source_kind === "component").length}`,
                  },
                  {
                    label: "Inherited share",
                    fraction: `${adoptionsData.summary.reuse_pct}%`,
                  },
                ]}
              />
            </div>
          )}

          <DataTable
            rows={adoptionsData?.adoptions || []}
            columns={adoptionCols}
            rowKey={(a) => a.id}
            searchText={(a) => `${a.source_code} ${a.source_name} ${a.source_kind} ${a.delta_status}`}
            onRowClick={(a) =>
              navigate(
                a.source_kind === "product"
                  ? `/products/${encodeURIComponent(a.source_id)}`
                  : `/components/${encodeURIComponent(a.source_id)}`,
              )
            }
            emptyTitle="No products or components pulled from the Product Library yet"
          />
        </div>
      )}

      {tab === "inventory" && (
        <div className="space-y-6">
          {bundle && bundle.systems.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900">
                  Systems &amp; subsystems ({bundle.systems.length})
                </h2>
                <span className="text-xs text-slate-500">
                  Click any system for controls, requirements, evidence &amp; hardware scope
                </span>
              </div>
              <DataTable
                rows={bundle.systems}
                columns={sysCols}
                rowKey={(s) => s.id}
                onRowClick={(s) => navigate(`/systems/${encodeURIComponent(s.id)}`)}
                onPreview={(s) => setPreviewTarget({ kind: "system", id: s.id })}
                previewLabel={(s) => `Preview ${s.name}`}
              />
            </section>
          )}
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Hardware &amp; software inventory ({bundle?.assets.length || 0})
            </h2>
            <DataTable
              rows={bundle?.assets || []}
              columns={assetCols}
              rowKey={(a) => a.id}
              searchText={(a) => `${a.code} ${a.name} ${a.asset_type} ${a.vendor}`}
              onRowClick={(a) => navigate(`/inventory/${encodeURIComponent(a.id)}`)}
              onPreview={(a) => setPreviewTarget({ kind: "asset", id: a.id })}
              previewLabel={(a) => `Preview ${a.name}`}
              emptyTitle="No hardware/software inventory assets recorded"
            />
          </section>
        </div>
      )}

      {tab === "boundary" && (
        <div className="space-y-5">
          {/* Interactive 3-Column SVG Authorization Boundary Diagram */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Interactive Authorization Boundary Diagram ({bundle?.systems.length || 0} Subsystems)
                </h2>
                <p className="text-xs text-slate-500">
                  3-column topology connecting External Partners ↔ Boundary Subsystems/LRUs ↔ Inherited Common Providers. Click any box to inspect.
                </p>
              </div>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.reviewBoundary(activeProgramId);
                    toast("SCA boundary review recorded");
                    bump();
                  } catch (err) {
                    toast((err as Error).message, "error");
                  }
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                SCA Approve Boundary
              </button>
            </div>

            <div className="relative overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="grid min-w-[680px] grid-cols-3 gap-5 items-stretch">
                {/* Col 1: External Enclaves & ISAs */}
                <div className="space-y-2 rounded-lg border border-dashed border-amber-300 bg-amber-50/40 p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-800">
                    External Partners &amp; ISAs
                  </div>
                  {(bundle?.interconnections || []).map((ic) => (
                    <button
                      key={ic.id}
                      type="button"
                      onClick={() => switchTab("interconnections")}
                      className="w-full rounded-md border border-amber-200 bg-white px-2.5 py-2 text-left text-xs shadow-xs hover:border-amber-400 cursor-pointer"
                    >
                      <div className="font-mono font-semibold text-amber-800">{ic.code}</div>
                      <div className="font-medium text-slate-900 truncate">{ic.partner_system}</div>
                      <div className="text-[11px] text-slate-500">{ic.direction} · {ic.classification}</div>
                    </button>
                  ))}
                  {(bundle?.interconnections || []).length === 0 && (
                    <div className="text-xs text-slate-500">No external interconnections.</div>
                  )}
                </div>

                {/* Col 2: Boundary Enclave Subsystems & LRUs */}
                <div className="space-y-2 rounded-lg border-2 border-[#0b5cff] bg-blue-50/40 p-3">
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-[#0b5cff]">
                    <span>Authorization Boundary</span>
                    <span>{bundle?.assets.length || 0} LRUs</span>
                  </div>
                  {(bundle?.systems || []).map((sys) => (
                    <button
                      key={sys.id}
                      type="button"
                      onClick={() => navigate(`/systems/${encodeURIComponent(sys.id)}`)}
                      className="w-full rounded-md border border-blue-200 bg-white px-2.5 py-2 text-left text-xs shadow-xs hover:border-[#0b5cff] cursor-pointer"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-[#0b5cff]">{sys.code}</span>
                        <StatusBadge label={sys.status} />
                      </div>
                      <div className="font-medium text-slate-900 truncate">{sys.name}</div>
                      <div className="text-[11px] text-slate-500">{sys.kind}</div>
                    </button>
                  ))}
                </div>

                {/* Col 3: Inherited Providers & PPSM Ports */}
                <div className="space-y-2 rounded-lg border border-dashed border-emerald-300 bg-emerald-50/40 p-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-emerald-800">
                    Inherited Common Providers
                  </div>
                  {(bundle?.providers || []).slice(0, 4).map((prv) => (
                    <button
                      key={prv.id}
                      type="button"
                      onClick={() => switchTab("providers")}
                      className="w-full rounded-md border border-emerald-200 bg-white px-2.5 py-2 text-left text-xs shadow-xs hover:border-emerald-400 cursor-pointer"
                    >
                      <div className="font-mono font-semibold text-emerald-700">{prv.code}</div>
                      <div className="font-medium text-slate-900 truncate">{prv.name}</div>
                      <div className="text-[11px] text-slate-500">{prv.inherited_controls.length} inherited controls</div>
                    </button>
                  ))}
                  <div className="rounded-md border border-slate-200 bg-white p-2 text-[11px] text-slate-600">
                    <strong>Active PPSM Rules:</strong> {(bundle?.ppsm || []).length} registered boundary ports
                  </div>
                </div>
              </div>
            </div>
          </div>

          {(bundle?.itcsc || []).map((field: ItcscField) => (
            <div key={field.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-semibold text-slate-900">{field.label}</div>
                <EditableSelect
                  ariaLabel={`${field.label} status`}
                  value={field.status}
                  options={["Draft", "In review", "Verified"].map((v) => ({ value: v, label: v }))}
                  renderValue={(sel) => <StatusBadge label={sel?.label || field.status} />}
                  onSave={async (st) => {
                    await api.updateItcsc(field.id, { value: field.value, status: st });
                    toast(`Updated ${field.label} status`);
                    bump();
                  }}
                />
              </div>
              <EditableProse
                value={field.value}
                ariaLabel={`${field.label} value`}
                rows={2}
                placeholder="Click to enter ITCSC boundary definition…"
                onSave={async (val) => {
                  await api.updateItcsc(field.id, { value: val, status: field.status });
                  toast(`Saved ${field.label}`);
                  bump();
                }}
              />
            </div>
          ))}
        </div>
      )}

      {tab === "providers" && (
        <div className="grid gap-4 md:grid-cols-3">
          {(bundle?.providers || []).map((prv) => (
            <div key={prv.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="whitespace-nowrap text-xs font-semibold text-[#0b5cff]">{prv.code}</div>
                  <div className="truncate text-sm font-semibold text-slate-900">{prv.name}</div>
                </div>
                <StatusBadge label={prv.status} />
              </div>
              <p className="text-xs text-slate-600">{prv.notes}</p>
              <div className="flex flex-wrap gap-1">
                {prv.inherited_controls.map((c) => (
                  <span key={c} className="shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2 py-0.5 font-mono text-[11px] text-[#4a4f5c]">
                    {c}
                  </span>
                ))}
              </div>
              <div className="text-xs text-slate-500">ATO expires {prv.ato_expires}</div>
            </div>
          ))}
        </div>
      )}

      {tab === "interconnections" && (
        <div className="space-y-6">
          <div>
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Interconnection Agreements (ISA / MOU / MOA)</h2>
            <DataTable
              rows={bundle?.interconnections || []}
              columns={interCols}
              rowKey={(i) => i.id}
              searchText={(i) => `${i.code} ${i.partner_system} ${i.agreement_type}`}
              emptyTitle="No external interconnections"
            />
          </div>
          <div>
            <h2 className="mb-3 text-sm font-semibold text-slate-900">Ports, Protocols & Services Management (PPSM)</h2>
            <DataTable
              rows={bundle?.ppsm || []}
              columns={ppsmCols}
              rowKey={(p) => p.id}
              searchText={(p) => `${p.port} ${p.protocol} ${p.service_name}`}
              emptyTitle="No PPSM rules registered"
            />
          </div>
        </div>
      )}

      <Dialog
        open={pullOpen}
        onClose={() => setPullOpen(false)}
        title="Pull from Product Library"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPullOpen(false)}
              className="rounded-lg border border-[#d6dae2] px-3.5 py-2 text-xs font-medium text-[#1f2128] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="pull-library-form"
              disabled={pullBusy || !pullSourceId}
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0a4fdb] disabled:opacity-50 cursor-pointer"
            >
              {pullBusy ? "Pulling…" : "Pull & inherit controls"}
            </button>
          </>
        }
      >
        <form id="pull-library-form" onSubmit={handlePullFromLibrary} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#4a4f5c]">Library source</label>
            <div className="grid grid-cols-2 gap-2">
              {(["product", "component"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setPullKind(k);
                    if (k === "product" && catalogProducts.length > 0) {
                      setPullSourceId(catalogProducts[0].product.id);
                    } else if (k === "component" && catalogComponents.length > 0) {
                      setPullSourceId(catalogComponents[0].id);
                    }
                  }}
                  className={`rounded-lg border px-3 py-2 text-left text-xs font-medium cursor-pointer ${
                    pullKind === k
                      ? "border-[#0b5cff] bg-[#eef4ff] text-[#0b5cff]"
                      : "border-[#d6dae2] bg-white text-[#4a4f5c] hover:bg-[#f5f7fa]"
                  }`}
                >
                  {k === "product" ? "Assessed product" : "Reusable component"}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#4a4f5c]">
              {pullKind === "product" ? "Select product" : "Select component"}
            </label>
            <Select
              value={pullSourceId}
              onChange={setPullSourceId}
              options={
                pullKind === "product"
                  ? catalogProducts.map((p) => ({
                      value: p.product.id,
                      label: `${p.product.code} · ${p.product.name} (${p.assessed_count} assessed)`,
                    }))
                  : catalogComponents.map((c) => ({
                      value: c.id,
                      label: `${c.code} · ${c.name} (v${c.version})`,
                    }))
              }
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#4a4f5c]">Adoption mode</label>
            <Select
              value={pullDeltaStatus}
              onChange={(v) => setPullDeltaStatus(v as "Inherited" | "Modified here")}
              options={[
                { value: "Inherited", label: "Inherited as-is (carry forward determinations)" },
                { value: "Modified here", label: "Modified here (flag delta controls for review)" },
              ]}
            />
          </div>

          {pullDeltaStatus === "Modified here" && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4a4f5c]">Modification note</label>
              <textarea
                rows={2}
                value={pullNote}
                onChange={(e) => setPullNote(e.target.value)}
                placeholder="Describe what changed for this program..."
                className="w-full rounded-lg border border-[#d6dae2] px-3 py-2 text-sm text-[#1f2128]"
              />
            </div>
          )}
        </form>
      </Dialog>

      <Dialog
        open={assetOpen}
        onClose={() => setAssetOpen(false)}
        title="Add boundary asset / LRU"
        footer={
          <>
            <button type="button" onClick={() => setAssetOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="add-asset-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Add asset</button>
          </>
        }
      >
        <form id="add-asset-form" onSubmit={handleAddAsset} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Code</label>
              <input type="text" required value={aCode} onChange={(e) => setACode(e.target.value)} placeholder="LRU-021" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Type</label>
              <Select value={aType} onChange={setAType} options={["Hardware LRU", "Network Appliance", "Bastion Host", "Software Component"].map((v) => ({ value: v, label: v }))} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Asset name</label>
            <input type="text" required value={aName} onChange={(e) => setAName(e.target.value)} placeholder="Encryption Key Loader" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Vendor</label>
              <input type="text" value={aVendor} onChange={(e) => setAVendor(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Version</label>
              <input type="text" value={aVer} onChange={(e) => setAVer(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={interOpen}
        onClose={() => setInterOpen(false)}
        title="Add system interconnection (ISA/MOU)"
        footer={
          <>
            <button type="button" onClick={() => setInterOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="add-inter-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Add agreement</button>
          </>
        }
      >
        <form id="add-inter-form" onSubmit={handleAddInterconnection} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Partner system</label>
            <input type="text" required value={iPartner} onChange={(e) => setIPartner(e.target.value)} placeholder="DISA PKI OCSP Responder" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Agreement</label>
              <Select value={iType} onChange={setIType} options={["ISA / MOU", "MOU", "MOA", "Test Range Agreement"].map((v) => ({ value: v, label: v }))} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Direction</label>
              <Select value={iDir} onChange={setIDir} options={["Inbound", "Outbound", "Bidirectional"].map((v) => ({ value: v, label: v }))} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Classification</label>
              <Select value={iCls} onChange={setICls} options={["CUI", "CUI // CTI", "SECRET"].map((v) => ({ value: v, label: v }))} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Expiration date</label>
            <DatePicker value={iExpires} onChange={setIExpires} ariaLabel="Agreement expiration" />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={ppsmOpen}
        onClose={() => setPpsmOpen(false)}
        title="Register PPSM port / protocol"
        footer={
          <>
            <button type="button" onClick={() => setPpsmOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="add-ppsm-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Add PPSM entry</button>
          </>
        }
      >
        <form id="add-ppsm-form" onSubmit={handleAddPpsm} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Port</label>
              <input type="text" required value={pPort} onChange={(e) => setPPort(e.target.value)} placeholder="5432" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Protocol</label>
              <Select value={pProto} onChange={setPProto} options={["TCP", "UDP", "ICMP"].map((v) => ({ value: v, label: v }))} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Direction</label>
              <Select value={pDir} onChange={setPDir} options={["Inbound", "Outbound", "Bidirectional"].map((v) => ({ value: v, label: v }))} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Service name</label>
            <input type="text" required value={pSvc} onChange={(e) => setPSvc(e.target.value)} placeholder="Telemetry TLS Bus" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Operational justification</label>
            <textarea rows={2} value={pJust} onChange={(e) => setPJust(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </form>
      </Dialog>

      <RecordPreviewDrawer
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        positionLabel={
          previewTarget?.kind === "asset" && bundle?.assets
            ? `${bundle.assets.findIndex((x) => x.id === previewTarget.id) + 1} of ${bundle.assets.length}`
            : previewTarget?.kind === "system" && bundle?.systems
              ? `${bundle.systems.findIndex((x) => x.id === previewTarget.id) + 1} of ${bundle.systems.length}`
              : undefined
        }
        onPrev={(() => {
          if (!previewTarget) return undefined;
          const list = previewTarget.kind === "system" ? bundle?.systems || [] : bundle?.assets || [];
          const idx = list.findIndex((x) => x.id === previewTarget.id);
          return idx > 0 ? () => setPreviewTarget({ kind: previewTarget.kind, id: list[idx - 1].id }) : undefined;
        })()}
        onNext={(() => {
          if (!previewTarget) return undefined;
          const list = previewTarget.kind === "system" ? bundle?.systems || [] : bundle?.assets || [];
          const idx = list.findIndex((x) => x.id === previewTarget.id);
          return idx >= 0 && idx < list.length - 1
            ? () => setPreviewTarget({ kind: previewTarget.kind, id: list[idx + 1].id })
            : undefined;
        })()}
      />
    </div>
  );
}
