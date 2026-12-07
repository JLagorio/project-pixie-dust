import React, { useEffect, useState } from "react";
import { AlertCircle, Download, Layers, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { BoundaryArchitectureMap } from "../components/boundary/BoundaryArchitectureMap";
import { SystemDecompositionTree } from "../components/boundary/SystemDecompositionTree";
import { useApp } from "../context/AppContext";
import type {
  ComponentRecord,
  Interconnection,
  InventoryAsset,
  ItcscField,
  LruSoftwareArtifact,
  PpsmEntry,
  ProductCatalogEntry,
  ProductRecord,
  ProgramAdoptionRecord,
  ProgramAdoptionsResp,
  SystemHubBundle,
  SystemRecord,
} from "../types";
import { ConfirmDialog } from "../components/primitives/ConfirmDialog";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import { EditableProse, EditableSelect } from "../components/primitives/Editable";
import { LineTabs } from "../components/primitives/LineTabs";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { DonutSummaryCard, ProgressSummaryCard } from "../components/primitives/Visualizations";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { PPSM_CAL_LEVELS, toSelectOptions } from "../lib/vocabulary";

type SysTab =
  | "decomposition"
  | "inventory"
  | "reuse"
  | "boundary"
  | "providers"
  | "interconnections";

type DeleteTarget =
  | { kind: "asset"; id: string; label: string }
  | { kind: "interconnection"; id: string; label: string }
  | { kind: "ppsm"; id: string; label: string };

export function SystemHubPage({ initialTab = "decomposition" }: { initialTab?: SysTab }) {
  const { activeProgramId, activeProgram, revision, bump, toast, navigate } = useApp();
  const [tab, setTab] = useState<SysTab>(initialTab);
  const [bundle, setBundle] = useState<SystemHubBundle | null>(null);
  const [adoptionsData, setAdoptionsData] = useState<ProgramAdoptionsResp | null>(null);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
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
  const [editingInter, setEditingInter] = useState<Interconnection | null>(null);
  const [iPartner, setIPartner] = useState("");
  const [iType, setIType] = useState("ISA / MOU");
  const [iDir, setIDir] = useState("Bidirectional");
  const [iCls, setICls] = useState("CUI");
  const [iExpires, setIExpires] = useState("2027-12-31");
  const [iStatus, setIStatus] = useState("Active");
  const [iNotes, setINotes] = useState("");

  const [ppsmOpen, setPpsmOpen] = useState(false);
  const [editingPpsm, setEditingPpsm] = useState<PpsmEntry | null>(null);
  const [pPort, setPPort] = useState("");
  const [pProto, setPProto] = useState("TCP");
  const [pSvc, setPSvc] = useState("");
  const [pDir, setPDir] = useState("Inbound");
  const [pSrcZone, setPSrcZone] = useState("");
  const [pDstZone, setPDstZone] = useState("");
  const [pCal, setPCal] = useState<string>(PPSM_CAL_LEVELS[0]);
  const [pStatus, setPStatus] = useState("Approved");
  const [pJust, setPJust] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void Promise.all([
      api.getSystemHub(activeProgramId),
      api.getProgramAdoptions(activeProgramId),
      api.listProducts().catch(() => [] as ProductRecord[]),
    ])
      .then(([res, adopt, prods]) => {
        if (cancelled) return;
        setBundle(res);
        setAdoptionsData(adopt);
        setProducts(prods);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load system hub");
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
    if (!pullOpen) return;
    let cancelled = false;
    void Promise.all([api.listProductCatalog(), api.listComponents()])
      .then(([prods, cmps]) => {
        if (cancelled) return;
        setCatalogProducts(prods);
        setCatalogComponents(cmps);
        if (
          pullKind === "product" &&
          prods.length > 0 &&
          !prods.some((p) => p.product.id === pullSourceId)
        ) {
          setPullSourceId(prods[0].product.id);
        } else if (
          pullKind === "component" &&
          cmps.length > 0 &&
          !cmps.some((c) => c.id === pullSourceId)
        ) {
          setPullSourceId(cmps[0].id);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          toast(err instanceof Error ? err.message : "Failed to load product catalog", "error");
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pullOpen, pullKind]);

  const sysCols: ColumnDef<SystemRecord>[] = [
    {
      key: "code",
      header: "Code",
      sortValue: (s) => s.code,
      render: (s) => <span className="font-mono text-xs font-semibold text-primary">{s.code}</span>,
    },
    {
      key: "name",
      header: "System / Subsystem",
      sortValue: (s) => s.name,
      render: (s) => <span className="font-medium text-foreground">{s.name}</span>,
    },
    { key: "kind", header: "Kind", sortValue: (s) => s.kind, render: (s) => s.kind },
    {
      key: "baseline",
      header: "Baseline",
      sortValue: (s) => s.baseline_name,
      render: (s) => s.baseline_name || "—",
    },
    {
      key: "owner",
      header: "Owner",
      sortValue: (s) => s.owner,
      render: (s) => s.owner || "—",
    },
    {
      key: "status",
      header: "Status",
      sortValue: (s) => s.status,
      render: (s) => <StatusBadge label={s.status} />,
    },
  ];

  const switchTab = (next: SysTab) => {
    setTab(next);
    if (next === "decomposition") navigate("/system");
    else if (next === "inventory") navigate("/inventory");
    else if (next === "reuse") navigate("/reuse");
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
          <div className="font-semibold text-foreground">{a.source_name}</div>
          <div className="font-mono text-[11.5px] text-muted-foreground">{a.source_code}</div>
        </div>
      ),
    },
    {
      key: "kind",
      header: "Type",
      nowrap: true,
      sortValue: (a) => a.source_kind,
      render: (a) => (
        <span className="text-xs font-medium capitalize text-muted-foreground">
          {a.source_kind}
        </span>
      ),
    },
    {
      key: "ver",
      header: "Version",
      nowrap: true,
      sortValue: (a) => a.version,
      render: (a) => (
        <span className="font-mono text-xs text-muted-foreground">{a.version || "—"}</span>
      ),
    },
    {
      key: "claims",
      header: "Claimed controls",
      sortValue: (a) => a.claimed_controls.length,
      render: (a) => (
        <div className="space-y-0.5">
          <div className="num text-xs font-semibold text-foreground">
            {a.claimed_controls.length} controls
          </div>
          {a.claimed_controls.length > 0 && (
            <div className="max-w-[260px] truncate font-mono text-[11px] text-muted-foreground">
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
            <div className="max-w-[220px] truncate text-[11px] text-muted-foreground">
              {a.modified_note}
            </div>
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
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={(e) => {
            e.stopPropagation();
            void handleToggleDelta(a);
          }}
        >
          <RefreshCw className="h-3 w-3" />
          {a.delta_status === "Modified here" ? "Restore inherited" : "Mark modified"}
        </Button>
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

  const openCreateInterconnection = () => {
    setEditingInter(null);
    setIPartner("");
    setIType("ISA / MOU");
    setIDir("Bidirectional");
    setICls("CUI");
    setIExpires("2027-12-31");
    setIStatus("Active");
    setINotes("");
    setInterOpen(true);
  };

  const openEditInterconnection = (ic: Interconnection) => {
    setEditingInter(ic);
    setIPartner(ic.partner_system);
    setIType(ic.agreement_type);
    setIDir(ic.direction);
    setICls(ic.classification);
    setIExpires(ic.expires_on || "2027-12-31");
    setIStatus(ic.status || "Active");
    setINotes(ic.notes || "");
    setInterOpen(true);
  };

  const handleSaveInterconnection = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingInter) {
        const updated = await api.updateInterconnection(editingInter.id, {
          partner_system: iPartner,
          agreement_type: iType,
          direction: iDir,
          classification: iCls,
          expires_on: iExpires,
          status: iStatus,
          notes: iNotes,
        });
        setInterOpen(false);
        setEditingInter(null);
        bump();
        toast(`Updated interconnection ${updated.code}`);
      } else {
        const created = await api.createInterconnection(activeProgramId, {
          partner_system: iPartner,
          agreement_type: iType,
          direction: iDir,
          classification: iCls,
          expires_on: iExpires,
          notes: iNotes,
        });
        setInterOpen(false);
        setIPartner("");
        setINotes("");
        bump();
        toast(`Added interconnection ${created.code}`);
      }
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const openCreatePpsm = () => {
    setEditingPpsm(null);
    setPPort("");
    setPProto("TCP");
    setPSvc("");
    setPDir("Inbound");
    setPSrcZone("");
    setPDstZone("");
    setPCal(PPSM_CAL_LEVELS[0]);
    setPStatus("Approved");
    setPJust("");
    setPpsmOpen(true);
  };

  const openEditPpsm = (entry: PpsmEntry) => {
    setEditingPpsm(entry);
    setPPort(entry.port);
    setPProto(entry.protocol);
    setPSvc(entry.service_name);
    setPDir(entry.direction);
    setPSrcZone(entry.source_zone || "");
    setPDstZone(entry.dest_zone || "");
    setPCal(entry.cal_level || PPSM_CAL_LEVELS[0]);
    setPStatus(entry.status || "Approved");
    setPJust(entry.justification || "");
    setPpsmOpen(true);
  };

  const handleSavePpsm = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingPpsm) {
        const updated = await api.updatePpsm(editingPpsm.id, {
          port: pPort,
          protocol: pProto,
          service_name: pSvc,
          direction: pDir,
          source_zone: pSrcZone,
          dest_zone: pDstZone,
          cal_level: pCal,
          status: pStatus,
          justification: pJust,
        });
        setPpsmOpen(false);
        setEditingPpsm(null);
        bump();
        toast(`Updated PPSM ${updated.protocol}/${updated.port}`);
      } else {
        const created = await api.createPpsm(activeProgramId, {
          port: pPort,
          protocol: pProto,
          service_name: pSvc,
          direction: pDir,
          source_zone: pSrcZone || undefined,
          dest_zone: pDstZone || undefined,
          cal_level: pCal,
          justification: pJust,
        });
        setPpsmOpen(false);
        setPPort("");
        setPSvc("");
        setPJust("");
        bump();
        toast(`Added PPSM ${created.protocol}/${created.port}`);
      }
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.kind === "asset") {
        await api.deleteInventoryAsset(deleteTarget.id);
      } else if (deleteTarget.kind === "interconnection") {
        await api.deleteInterconnection(deleteTarget.id);
      } else {
        await api.deletePpsm(deleteTarget.id);
      }
      toast(`Removed ${deleteTarget.label}`);
      setDeleteTarget(null);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setDeleting(false);
    }
  };

  const assetCols: ColumnDef<InventoryAsset>[] = [
    {
      key: "name",
      header: "Asset / LRU",
      sortValue: (a) => a.name,
      render: (a) => <span className="font-semibold text-foreground">{a.name}</span>,
    },
    {
      key: "type",
      header: "Type",
      nowrap: true,
      sortValue: (a) => a.asset_type,
      render: (a) => <span className="text-xs text-muted-foreground">{a.asset_type}</span>,
    },
    {
      key: "vendor",
      header: "Vendor",
      nowrap: true,
      sortValue: (a) => a.vendor,
      render: (a) => <span className="text-xs text-muted-foreground">{a.vendor}</span>,
    },
    {
      key: "ver",
      header: "Baseline / Version",
      sortValue: (a) => a.version,
      render: (a) => <span className="font-mono text-xs">{a.version}</span>,
    },
    {
      key: "enc",
      header: "Enclave",
      nowrap: true,
      sortValue: (a) => a.enclave,
      render: (a) => (
        <span className="whitespace-nowrap text-xs text-foreground">{a.enclave}</span>
      ),
    },
    {
      key: "sbom",
      header: "SBOM",
      nowrap: true,
      sortValue: (a) => a.sbom_status,
      render: (a) => <StatusBadge label={a.sbom_status} />,
    },
    {
      key: "act",
      header: "Actions",
      align: "right",
      nowrap: true,
      render: (a) => (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={(e) => {
            e.stopPropagation();
            setDeleteTarget({ kind: "asset", id: a.id, label: `${a.code} (${a.name})` });
          }}
          aria-label={`Remove ${a.code}`}
          className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      ),
    },
  ];

  const interCols: ColumnDef<Interconnection>[] = [
    {
      key: "partner",
      header: "Partner system",
      sortValue: (i) => i.partner_system,
      render: (i) => <span className="font-semibold text-foreground">{i.partner_system}</span>,
    },
    {
      key: "type",
      header: "Agreement",
      nowrap: true,
      sortValue: (i) => i.agreement_type,
      render: (i) => <span className="text-xs text-muted-foreground">{i.agreement_type}</span>,
    },
    {
      key: "dir",
      header: "Direction",
      nowrap: true,
      sortValue: (i) => i.direction,
      render: (i) => <span className="text-xs text-muted-foreground">{i.direction}</span>,
    },
    {
      key: "cls",
      header: "Classification",
      nowrap: true,
      sortValue: (i) => i.classification,
      render: (i) => <StatusBadge label={i.classification} />,
    },
    {
      key: "exp",
      header: "Expires",
      nowrap: true,
      sortValue: (i) => i.expires_on,
      render: (i) => (
        <span className="num whitespace-nowrap text-xs text-muted-foreground">{i.expires_on}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (i) => i.status,
      render: (i) => <StatusBadge label={i.status} />,
    },
    {
      key: "act",
      header: "Actions",
      align: "right",
      nowrap: true,
      render: (i) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => openEditInterconnection(i)}
            aria-label={`Edit ${i.partner_system}`}
            className="text-muted-foreground hover:text-foreground"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() =>
              setDeleteTarget({
                kind: "interconnection",
                id: i.id,
                label: `${i.code} (${i.partner_system})`,
              })
            }
            aria-label={`Delete ${i.partner_system}`}
            className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const ppsmCols: ColumnDef<PpsmEntry>[] = [
    {
      key: "port",
      header: "Port / Protocol",
      nowrap: true,
      sortValue: (p) => p.port,
      render: (p) => (
        <span className="whitespace-nowrap font-mono font-semibold text-foreground">
          {p.protocol}/{p.port}
        </span>
      ),
    },
    {
      key: "svc",
      header: "Service",
      sortValue: (p) => p.service_name,
      render: (p) => <span className="font-medium text-foreground">{p.service_name}</span>,
    },
    {
      key: "flow",
      header: "Flow",
      nowrap: true,
      sortValue: (p) => p.source_zone,
      render: (p) => (
        <span className="text-xs text-muted-foreground">
          {p.source_zone} → {p.dest_zone}
        </span>
      ),
    },
    {
      key: "dir",
      header: "Direction",
      nowrap: true,
      sortValue: (p) => p.direction,
      render: (p) => (
        <span className="whitespace-nowrap text-xs text-muted-foreground">{p.direction}</span>
      ),
    },
    {
      key: "cal",
      header: "CAL",
      nowrap: true,
      sortValue: (p) => p.cal_level || "",
      render: (p) =>
        p.cal_level ? (
          <StatusBadge label={p.cal_level} />
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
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
      key: "act",
      header: "Actions",
      align: "right",
      nowrap: true,
      render: (p) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() => openEditPpsm(p)}
            aria-label={`Edit port ${p.port}`}
            className="text-muted-foreground hover:text-foreground"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={() =>
              setDeleteTarget({
                kind: "ppsm",
                id: p.id,
                label: `PPSM ${p.protocol}/${p.port}`,
              })
            }
            aria-label={`Delete port ${p.port}`}
            className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>System &amp; boundary</h1>
        <div className="flex flex-wrap gap-2">
          {(tab === "inventory" || tab === "reuse") && (
            <Button
              type="button"
              variant={tab === "reuse" ? "default" : "outline"}
              size="sm"
              onClick={() => setPullOpen(true)}
            >
              <Layers className="h-3.5 w-3.5" />
              Pull from library
            </Button>
          )}
          {tab === "inventory" && (
            <Button type="button" size="sm" onClick={() => setAssetOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Add asset
            </Button>
          )}
          {tab === "interconnections" && (
            <>
              <Button type="button" variant="outline" size="sm" onClick={openCreateInterconnection}>
                <Plus className="h-3.5 w-3.5" />
                Add ISA / MOU
              </Button>
              <Button type="button" size="sm" onClick={openCreatePpsm}>
                <Plus className="h-3.5 w-3.5" />
                Add PPSM port
              </Button>
            </>
          )}
        </div>
      </div>

      <LineTabs
        ariaLabel="System and boundary views"
        tabs={[
          {
            id: "decomposition" as SysTab,
            label: "Decomposition & SBOM",
            count:
              bundle?.system_rollups?.length ??
              (bundle?.systems.filter((s) => !(s.parent_system_id || "").trim()).length || 0),
          },
          { id: "inventory" as SysTab, label: "Inventory", count: bundle?.assets.length || 0 },
          {
            id: "reuse" as SysTab,
            label: "Reuse & delta",
            count: adoptionsData?.adoptions.length || 0,
          },
          { id: "boundary" as SysTab, label: "Boundary & ITCSC", count: bundle?.itcsc.length || 0 },
          { id: "providers" as SysTab, label: "Providers", count: bundle?.providers.length || 0 },
          {
            id: "interconnections" as SysTab,
            label: "Interconnections & PPSM",
            count: bundle?.ppsm.length || 0,
          },
        ]}
        active={tab}
        onChange={switchTab}
      />

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load system hub</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {tab === "decomposition" && (
        <SystemDecompositionTree
          programId={activeProgramId}
          systems={bundle?.systems ?? []}
          assets={bundle?.assets ?? []}
          softwareArtifacts={bundle?.software_artifacts ?? []}
          systemRollups={bundle?.system_rollups ?? []}
          products={products}
          onRefresh={bump}
        />
      )}

      {tab === "reuse" && (
        <div className="space-y-4">
          {loading && !adoptionsData ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <Skeleton className="h-44 w-full rounded-xl" />
              <Skeleton className="h-44 w-full rounded-xl" />
            </div>
          ) : (
            adoptionsData && (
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
                      color: "var(--success)",
                    },
                    {
                      key: "modified",
                      label: "Modified here (delta)",
                      value: adoptionsData.summary.modified_count,
                      color: "var(--warning)",
                    },
                    {
                      key: "program",
                      label: "Program-specific",
                      value: adoptionsData.summary.program_only_count,
                      color: "var(--muted-foreground)",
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
                          ? (adoptionsData.summary.inherited_count /
                              adoptionsData.summary.total_controls) *
                            100
                          : 0,
                      color: "var(--success)",
                    },
                    {
                      pct:
                        adoptionsData.summary.total_controls > 0
                          ? (adoptionsData.summary.modified_count /
                              adoptionsData.summary.total_controls) *
                            100
                          : 0,
                      color: "var(--warning)",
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
            )
          )}

          <DataTable
            loading={loading}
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
                <h2 className="text-sm font-semibold text-foreground">
                  Systems &amp; subsystems ({bundle.systems.length})
                </h2>
                <span className="text-xs text-muted-foreground">
                  Click any system for controls, requirements, evidence &amp; hardware scope
                </span>
              </div>
              <DataTable
                loading={loading}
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
            <h2 className="text-sm font-semibold text-foreground">
              Hardware &amp; LRU inventory ({bundle?.assets.length || 0})
            </h2>
            <DataTable
              loading={loading}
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

          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                Software, firmware &amp; CycloneDX SBOMs ({bundle?.software_artifacts?.length || 0})
              </h2>
              <Button
                type="button"
                variant="outline"
                size="xs"
                className="rounded-full"
                onClick={() => switchTab("decomposition")}
              >
                Open 4-tier SBOM explorer →
              </Button>
            </div>
            <DataTable<LruSoftwareArtifact>
              loading={loading}
              rows={bundle?.software_artifacts || []}
              rowKey={(sw) => sw.id}
              searchText={(sw) => `${sw.code} ${sw.name} ${sw.supplier} ${sw.version}`}
              emptyTitle="No software/firmware artifacts registered"
              columns={[
                {
                  key: "code",
                  header: "Code",
                  sortValue: (sw) => sw.code,
                  render: (sw) => (
                    <span className="font-mono text-xs font-semibold text-primary">{sw.code}</span>
                  ),
                },
                {
                  key: "name",
                  header: "Artifact",
                  sortValue: (sw) => sw.name,
                  render: (sw) => (
                    <div>
                      <div className="font-medium text-foreground">{sw.name}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {sw.artifact_kind} · {sw.supplier || "Internal"}
                      </div>
                    </div>
                  ),
                },
                {
                  key: "ver",
                  header: "Version",
                  sortValue: (sw) => sw.version,
                  render: (sw) => (
                    <span className="font-mono text-xs">
                      v{sw.version}
                      {sw.target_version && sw.target_version !== sw.version
                        ? ` → v${sw.target_version}`
                        : ""}
                    </span>
                  ),
                },
                {
                  key: "pkgs",
                  header: "Packages / CVEs",
                  sortValue: (sw) => sw.packages?.length ?? 0,
                  render: (sw) => {
                    const cves = (sw.packages ?? []).filter(
                      (p) =>
                        p.cve_id.trim().length > 0 &&
                        !["clean", "mitigated", "patched"].includes((p.status || "").toLowerCase()),
                    ).length;
                    return (
                      <span className="text-xs tabular-nums text-muted-foreground">
                        {sw.packages?.length ?? 0} pkgs
                        {cves > 0 ? (
                          <span className="ml-1.5 rounded-full bg-danger-soft px-2 py-0.5 font-medium text-danger">
                            {cves} CVE
                          </span>
                        ) : null}
                      </span>
                    );
                  },
                },
                {
                  key: "status",
                  header: "SBOM Status",
                  sortValue: (sw) => sw.sbom_status,
                  render: (sw) => <StatusBadge label={sw.sbom_status} />,
                },
                {
                  key: "dl",
                  header: "Export",
                  align: "right",
                  render: (sw) => (
                    <a
                      href={api.softwareSbomDownloadUrl(sw.id)}
                      download={`${sw.code}-sbom.cdx.json`}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex h-6 items-center gap-1 rounded-full border border-border bg-card px-2.5 text-[11px] font-medium text-foreground hover:border-info-border hover:bg-primary-soft hover:text-primary"
                    >
                      <Download className="h-3 w-3" />
                      .cdx.json
                    </a>
                  ),
                },
              ]}
            />
          </section>
        </div>
      )}

      {tab === "boundary" && (
        <div className="space-y-5">
          {loading && !bundle ? (
            <Skeleton className="h-64 w-full rounded-xl" />
          ) : (
            <BoundaryArchitectureMap
              programName={activeProgram?.program.name || activeProgramId}
              programCode={activeProgram?.program.code || activeProgramId}
              systems={bundle?.systems ?? []}
              assets={bundle?.assets ?? []}
              softwareArtifacts={bundle?.software_artifacts ?? []}
              systemRollups={bundle?.system_rollups ?? []}
              interconnections={bundle?.interconnections ?? []}
              ppsm={bundle?.ppsm ?? []}
              providers={bundle?.providers ?? []}
              itcsc={bundle?.itcsc ?? []}
              onScaApprove={async () => {
                try {
                  await api.reviewBoundary(activeProgramId);
                  toast("SCA boundary review recorded");
                  bump();
                } catch (err) {
                  toast((err as Error).message, "error");
                }
              }}
              onSelectSystem={(sid) => navigate(`/systems/${encodeURIComponent(sid)}`)}
            />
          )}

          {(bundle?.itcsc || []).map((field: ItcscField) => (
            <Card key={field.id} className="min-w-0 py-5">
              <CardContent className="space-y-2.5 px-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm font-semibold text-foreground">{field.label}</div>
                  <EditableSelect
                    ariaLabel={`${field.label} status`}
                    value={field.status}
                    options={["Draft", "In review", "Verified"].map((v) => ({
                      value: v,
                      label: v,
                    }))}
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
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {tab === "providers" && (
        <div className="grid gap-4 md:grid-cols-3">
          {loading && !bundle ? (
            Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-40 w-full rounded-xl" />
            ))
          ) : (bundle?.providers || []).length === 0 ? (
            <Card className="md:col-span-3">
              <CardContent className="py-10 text-center text-xs text-muted-foreground">
                No common control providers linked to this program yet.
              </CardContent>
            </Card>
          ) : (
            (bundle?.providers || []).map((prv) => (
              <Card key={prv.id} className="min-w-0 py-5">
                <CardContent className="space-y-3 px-5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="whitespace-nowrap text-xs font-semibold text-primary">
                        {prv.code}
                      </div>
                      <div className="truncate text-sm font-semibold text-foreground">
                        {prv.name}
                      </div>
                    </div>
                    <StatusBadge label={prv.status} />
                  </div>
                  <p className="text-xs text-muted-foreground">{prv.notes}</p>
                  <div className="flex flex-wrap gap-1">
                    {prv.inherited_controls.map((c) => (
                      <Badge
                        key={c}
                        variant="secondary"
                        className="font-mono text-[11px] font-normal"
                      >
                        {c}
                      </Badge>
                    ))}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    ATO expires {prv.ato_expires}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {tab === "interconnections" && (
        <div className="space-y-6">
          <div>
            <h2 className="mb-3 text-sm font-semibold text-foreground">
              Interconnection Agreements (ISA / MOU / MOA)
            </h2>
            <DataTable
              loading={loading}
              rows={bundle?.interconnections || []}
              columns={interCols}
              rowKey={(i) => i.id}
              searchText={(i) => `${i.code} ${i.partner_system} ${i.agreement_type}`}
              emptyTitle="No external interconnections"
            />
          </div>
          <div>
            <h2 className="mb-3 text-sm font-semibold text-foreground">
              Ports, Protocols &amp; Services Management (PPSM)
            </h2>
            <DataTable
              loading={loading}
              rows={bundle?.ppsm || []}
              columns={ppsmCols}
              rowKey={(p) => p.id}
              searchText={(p) => `${p.port} ${p.protocol} ${p.service_name} ${p.cal_level || ""}`}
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
            <Button type="button" variant="outline" size="sm" onClick={() => setPullOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="pull-library-form"
              size="sm"
              disabled={pullBusy || !pullSourceId}
            >
              {pullBusy ? "Pulling…" : "Pull & inherit controls"}
            </Button>
          </>
        }
      >
        <form id="pull-library-form" onSubmit={handlePullFromLibrary} className="space-y-3.5">
          <div className="space-y-1.5">
            <Label className="text-xs">Library source</Label>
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
                      ? "border-primary bg-info-soft text-primary"
                      : "border-border bg-card text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {k === "product" ? "Assessed product" : "Reusable component"}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">
              {pullKind === "product" ? "Select product" : "Select component"}
            </Label>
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

          <div className="space-y-1.5">
            <Label className="text-xs">Adoption mode</Label>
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
            <div className="space-y-1.5">
              <Label htmlFor="pull-note" className="text-xs">
                Modification note
              </Label>
              <Textarea
                id="pull-note"
                rows={2}
                value={pullNote}
                onChange={(e) => setPullNote(e.target.value)}
                placeholder="Describe what changed for this program..."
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
            <Button type="button" variant="outline" size="sm" onClick={() => setAssetOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-asset-form" size="sm">
              Add asset
            </Button>
          </>
        }
      >
        <form id="add-asset-form" onSubmit={handleAddAsset} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="asset-code" className="text-xs">
                Code
              </Label>
              <Input
                id="asset-code"
                type="text"
                required
                value={aCode}
                onChange={(e) => setACode(e.target.value)}
                placeholder="LRU-021"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Type</Label>
              <Select
                value={aType}
                onChange={setAType}
                options={toSelectOptions([
                  "Hardware LRU",
                  "Network Appliance",
                  "Bastion Host",
                  "Software Component",
                ])}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="asset-name" className="text-xs">
              Asset name
            </Label>
            <Input
              id="asset-name"
              type="text"
              required
              value={aName}
              onChange={(e) => setAName(e.target.value)}
              placeholder="Encryption Key Loader"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="asset-vendor" className="text-xs">
                Vendor
              </Label>
              <Input
                id="asset-vendor"
                type="text"
                value={aVendor}
                onChange={(e) => setAVendor(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="asset-version" className="text-xs">
                Version
              </Label>
              <Input
                id="asset-version"
                type="text"
                value={aVer}
                onChange={(e) => setAVer(e.target.value)}
              />
            </div>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={interOpen}
        onClose={() => {
          setInterOpen(false);
          setEditingInter(null);
        }}
        title={
          editingInter
            ? `Edit interconnection · ${editingInter.code}`
            : "Add system interconnection (ISA/MOU)"
        }
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setInterOpen(false);
                setEditingInter(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form="add-inter-form" size="sm">
              {editingInter ? "Save changes" : "Add agreement"}
            </Button>
          </>
        }
      >
        <form id="add-inter-form" onSubmit={handleSaveInterconnection} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="inter-partner" className="text-xs">
              Partner system
            </Label>
            <Input
              id="inter-partner"
              type="text"
              required
              value={iPartner}
              onChange={(e) => setIPartner(e.target.value)}
              placeholder="DISA PKI OCSP Responder"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Agreement</Label>
              <Select
                value={iType}
                onChange={setIType}
                options={toSelectOptions(["ISA / MOU", "MOU", "MOA", "Test Range Agreement"])}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Direction</Label>
              <Select
                value={iDir}
                onChange={setIDir}
                options={toSelectOptions(["Inbound", "Outbound", "Bidirectional"])}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Classification</Label>
              <Select
                value={iCls}
                onChange={setICls}
                options={toSelectOptions(["CUI", "CUI // CTI", "SECRET"])}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Expiration date</Label>
              <DatePicker value={iExpires} onChange={setIExpires} ariaLabel="Agreement expiration" />
            </div>
            {editingInter && (
              <div className="space-y-1.5">
                <Label className="text-xs">Status</Label>
                <Select
                  value={iStatus}
                  onChange={setIStatus}
                  options={toSelectOptions(["Active", "Pending", "Expiring", "Expired", "Draft"])}
                />
              </div>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="inter-notes" className="text-xs">
              Notes
            </Label>
            <Textarea
              id="inter-notes"
              rows={2}
              value={iNotes}
              onChange={(e) => setINotes(e.target.value)}
              placeholder="Interface security controls, crypto tunnel details, or MOA terms…"
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={ppsmOpen}
        onClose={() => {
          setPpsmOpen(false);
          setEditingPpsm(null);
        }}
        title={
          editingPpsm
            ? `Edit PPSM · ${editingPpsm.protocol}/${editingPpsm.port}`
            : "Register PPSM port / protocol"
        }
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setPpsmOpen(false);
                setEditingPpsm(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form="add-ppsm-form" size="sm">
              {editingPpsm ? "Save changes" : "Add PPSM entry"}
            </Button>
          </>
        }
      >
        <form id="add-ppsm-form" onSubmit={handleSavePpsm} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="ppsm-port" className="text-xs">
                Port
              </Label>
              <Input
                id="ppsm-port"
                type="text"
                required
                value={pPort}
                onChange={(e) => setPPort(e.target.value)}
                placeholder="5432"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Protocol</Label>
              <Select
                value={pProto}
                onChange={setPProto}
                options={toSelectOptions(["TCP", "UDP", "ICMP"])}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Direction</Label>
              <Select
                value={pDir}
                onChange={setPDir}
                options={toSelectOptions(["Inbound", "Outbound", "Bidirectional"])}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ppsm-svc" className="text-xs">
                Service name
              </Label>
              <Input
                id="ppsm-svc"
                type="text"
                required
                value={pSvc}
                onChange={(e) => setPSvc(e.target.value)}
                placeholder="Telemetry TLS Bus"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">PPSM CAL level</Label>
              <Select
                value={pCal}
                onChange={setPCal}
                options={toSelectOptions(PPSM_CAL_LEVELS)}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ppsm-src" className="text-xs">
                Source zone
              </Label>
              <Input
                id="ppsm-src"
                type="text"
                value={pSrcZone}
                onChange={(e) => setPSrcZone(e.target.value)}
                placeholder="Mission Enclave"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ppsm-dst" className="text-xs">
                Destination zone
              </Label>
              <Input
                id="ppsm-dst"
                type="text"
                value={pDstZone}
                onChange={(e) => setPDstZone(e.target.value)}
                placeholder="Core Services"
              />
            </div>
          </div>
          {editingPpsm && (
            <div className="space-y-1.5">
              <Label className="text-xs">Status</Label>
              <Select
                value={pStatus}
                onChange={setPStatus}
                options={toSelectOptions(["Approved", "Pending", "Restricted", "Denied"])}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="ppsm-just" className="text-xs">
              Operational justification
            </Label>
            <Textarea
              id="ppsm-just"
              rows={2}
              value={pJust}
              onChange={(e) => setPJust(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        title={deleteTarget ? `Remove ${deleteTarget.label}?` : "Confirm removal"}
        message={
          deleteTarget
            ? `This permanently deletes ${deleteTarget.label} from the program system hub.`
            : ""
        }
        confirmLabel="Remove"
        tone="danger"
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />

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
