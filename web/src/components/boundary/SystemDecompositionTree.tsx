import React, { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cpu,
  Download,
  ExternalLink,
  FileCode2,
  Folder,
  FolderTree,
  Layers,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import type {
  InventoryAsset,
  LruSoftwareArtifact,
  ProductRecord,
  SystemBoundaryRollup,
  SystemRecord,
} from "../../types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "cn";
import { Dialog } from "../primitives/Dialog";
import { Drawer } from "../primitives/Drawer";
import { RowActionsMenu } from "../primitives/RowActionsMenu";
import { Select } from "../primitives/Select";
import { StatusBadge } from "../primitives/StatusBadge";

interface SystemDecompositionTreeProps {
  programId: string;
  systems: SystemRecord[];
  assets: InventoryAsset[];
  softwareArtifacts: LruSoftwareArtifact[];
  systemRollups?: SystemBoundaryRollup[];
  products?: ProductRecord[];
  initialSystemFilter?: string;
  allowAddSystem?: boolean;
  embedded?: boolean;
  onRefresh: () => void | Promise<void>;
}

function getOpenCves(sw: LruSoftwareArtifact) {
  return (sw.packages ?? []).filter(
    (p) =>
      p.cve_id.trim().length > 0 &&
      !["clean", "mitigated", "patched"].includes((p.status || "").toLowerCase()),
  );
}

function shortVersion(ver: string | undefined): string {
  const s = (ver || "").trim();
  if (!s) return "—";
  const arrowIdx = s.indexOf(" -> ");
  return arrowIdx > 0 ? s.slice(0, arrowIdx) : s;
}

function triggerDownload(url: string, filename: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function SystemDecompositionTree({
  programId,
  systems,
  assets,
  softwareArtifacts,
  systemRollups = [],
  products = [],
  initialSystemFilter = "all",
  allowAddSystem = true,
  embedded = false,
  onRefresh,
}: SystemDecompositionTreeProps) {
  const { navigate, toast, refresh } = useApp();

  const [systemFilter, setSystemFilter] = useState<string>(initialSystemFilter || "all");
  const [search, setSearch] = useState("");
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // SBOM & CVE Inspector Drawer
  const [activeSwId, setActiveSwId] = useState<string | null>(null);
  const [pkgFormOpen, setPkgFormOpen] = useState(false);
  const [pkgName, setPkgName] = useState("");
  const [pkgVer, setPkgVer] = useState("");
  const [pkgFixed, setPkgFixed] = useState("");
  const [pkgLicense, setPkgLicense] = useState("MIT");
  const [pkgCve, setPkgCve] = useState("");
  const [pkgSev, setPkgSev] = useState("High");
  const [pkgCvss, setPkgCvss] = useState("");
  const [savingPkg, setSavingPkg] = useState(false);

  // Add Top-Level System modal
  const [sysOpen, setSysOpen] = useState(false);
  const [sysMode, setSysMode] = useState<"product" | "custom">("product");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [seedFromProduct, setSeedFromProduct] = useState(true);
  const [sysCode, setSysCode] = useState("");
  const [sysName, setSysName] = useState("");
  const [sysKind, setSysKind] = useState("Flight Avionics");
  const [sysOwner, setSysOwner] = useState("Chief Engineer");
  const [sysDesc, setSysDesc] = useState("");
  const [savingSys, setSavingSys] = useState(false);

  // Add Subsystem modal
  const [subParentId, setSubParentId] = useState<string | null>(null);
  const [subCode, setSubCode] = useState("");
  const [subName, setSubName] = useState("");
  const [subOwner, setSubOwner] = useState("Subsystem Lead");
  const [subDesc, setSubDesc] = useState("");
  const [savingSub, setSavingSub] = useState(false);

  // Add LRU modal
  const [lruTargetSysId, setLruTargetSysId] = useState<string | null>(null);
  const [lruCode, setLruCode] = useState("");
  const [lruName, setLruName] = useState("");
  const [lruType, setLruType] = useState("Hardware LRU");
  const [lruVendor, setLruVendor] = useState("");
  const [lruVer, setLruVer] = useState("1.0");
  const [lruEnclave, setLruEnclave] = useState("Avionics Core");
  const [savingLru, setSavingLru] = useState(false);

  // Add Software / Firmware modal
  const [swTargetAsset, setSwTargetAsset] = useState<InventoryAsset | null>(null);
  const [swCode, setSwCode] = useState("");
  const [swName, setSwName] = useState("");
  const [swKind, setSwKind] = useState("Firmware");
  const [swVer, setSwVer] = useState("1.0.0");
  const [swTargetVer, setSwTargetVer] = useState("");
  const [swSupplier, setSwSupplier] = useState("");
  const [savingSw, setSavingSw] = useState(false);

  useEffect(() => {
    if (initialSystemFilter) {
      setSystemFilter(initialSystemFilter);
    }
  }, [initialSystemFilter]);

  useEffect(() => {
    if (products.length > 0 && !selectedProductId) {
      setSelectedProductId(products[0].id);
    }
  }, [products, selectedProductId]);

  const rootSystems = useMemo(() => {
    const roots = systems.filter((s) => !(s.parent_system_id || "").trim());
    return roots.length > 0 ? roots : systems;
  }, [systems]);

  const subsystemsByParent = useMemo(() => {
    const map = new Map<string, SystemRecord[]>();
    for (const s of systems) {
      const pid = (s.parent_system_id || "").trim();
      if (!pid) continue;
      const list = map.get(pid) ?? [];
      list.push(s);
      map.set(pid, list);
    }
    return map;
  }, [systems]);

  const assetsBySystem = useMemo(() => {
    const map = new Map<string, InventoryAsset[]>();
    for (const a of assets) {
      const sid = (a.system_id || "").trim() || "__unassigned__";
      const list = map.get(sid) ?? [];
      list.push(a);
      map.set(sid, list);
    }
    return map;
  }, [assets]);

  const swByAsset = useMemo(() => {
    const map = new Map<string, LruSoftwareArtifact[]>();
    for (const sw of softwareArtifacts) {
      const list = map.get(sw.asset_id) ?? [];
      list.push(sw);
      map.set(sw.asset_id, list);
    }
    return map;
  }, [softwareArtifacts]);

  const rollupBySystemId = useMemo(() => {
    const map = new Map<string, SystemBoundaryRollup>();
    for (const r of systemRollups) {
      map.set(r.system_id, r);
    }
    return map;
  }, [systemRollups]);

  const activeSw = useMemo(
    () => softwareArtifacts.find((s) => s.id === activeSwId) ?? null,
    [softwareArtifacts, activeSwId],
  );

  const visibleRoots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rootSystems.filter((root) => {
      if (systemFilter !== "all" && root.id !== systemFilter) return false;
      if (!q) return true;
      if (`${root.code} ${root.name} ${root.kind}`.toLowerCase().includes(q)) return true;
      const subs = subsystemsByParent.get(root.id) ?? [];
      const scopedSysIds = new Set([root.id, ...subs.map((s) => s.id)]);
      if (subs.some((s) => `${s.code} ${s.name}`.toLowerCase().includes(q))) return true;
      const scopedAssets = assets.filter((a) => scopedSysIds.has(a.system_id || ""));
      if (
        scopedAssets.some((a) =>
          `${a.code} ${a.name} ${a.vendor}`.toLowerCase().includes(q),
        )
      ) {
        return true;
      }
      const assetIds = new Set(scopedAssets.map((a) => a.id));
      return softwareArtifacts.some(
        (sw) =>
          (scopedSysIds.has(sw.system_id) || assetIds.has(sw.asset_id)) &&
          (`${sw.code} ${sw.name} ${sw.version}`.toLowerCase().includes(q) ||
            (sw.packages ?? []).some((p) =>
              `${p.package_name} ${p.cve_id}`.toLowerCase().includes(q),
            )),
      );
    });
  }, [rootSystems, systemFilter, search, subsystemsByParent, assets, softwareArtifacts]);

  const reloadAll = async () => {
    await Promise.resolve(onRefresh());
    refresh();
  };

  const toggleNode = (id: string) => {
    setCollapsedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const setAllCollapsed = (collapsed: boolean) => {
    if (!collapsed) {
      setCollapsedIds({});
      return;
    }
    const next: Record<string, boolean> = {};
    for (const s of systems) next[s.id] = true;
    for (const a of assets) next[`asset:${a.id}`] = true;
    setCollapsedIds(next);
  };

  const handleGenerateSbom = async (sw: LruSoftwareArtifact) => {
    setBusyId(`sbom:${sw.id}`);
    try {
      await api.generateSoftwareSbom(sw.id);
      toast(`Generated CycloneDX 1.5 SBOM for ${sw.code}`, "success");
      await reloadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not generate SBOM", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handlePromoteCve = async (pkgId: string) => {
    setBusyId(`promote:${pkgId}`);
    try {
      const fnd = await api.promoteCveToFinding(pkgId);
      toast(`Created Vulnerability Finding ${fnd.id}`, "success");
      await reloadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not raise finding", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleAddPackage = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeSw || !pkgName.trim() || !pkgVer.trim()) return;
    setSavingPkg(true);
    try {
      await api.addSbomPackage(activeSw.id, {
        package_name: pkgName.trim(),
        version: pkgVer.trim(),
        fixed_version: pkgFixed.trim(),
        license: pkgLicense.trim() || "Proprietary",
        cve_id: pkgCve.trim(),
        cve_severity: pkgCve.trim() ? pkgSev : "",
        cvss_score: pkgCvss.trim(),
      });
      toast(`Added ${pkgName.trim()}@${pkgVer.trim()} to SBOM`, "success");
      setPkgName("");
      setPkgVer("");
      setPkgFixed("");
      setPkgCve("");
      setPkgCvss("");
      setPkgFormOpen(false);
      await reloadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to add package", "error");
    } finally {
      setSavingPkg(false);
    }
  };

  const handleDeletePackage = async (pkgId: string) => {
    setBusyId(`delpkg:${pkgId}`);
    try {
      await api.deleteSbomPackage(pkgId);
      toast("Removed SBOM package", "success");
      await reloadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to remove package", "error");
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateSystem = async (e: FormEvent) => {
    e.preventDefault();
    const chosenProduct = products.find((p) => p.id === selectedProductId);
    const finalName =
      sysName.trim() || (sysMode === "product" && chosenProduct ? chosenProduct.name : "");
    if (!finalName) {
      toast("Select a product or enter a system name", "error");
      return;
    }
    setSavingSys(true);
    try {
      await api.createSystem(programId, {
        code: sysCode.trim() || undefined,
        name: finalName,
        kind: sysKind,
        owner: sysOwner.trim() || "Chief Engineer",
        description: sysDesc.trim(),
        product_id: sysMode === "product" ? selectedProductId : undefined,
        seed_from_product: sysMode === "product" ? seedFromProduct : false,
        boundary_status: "In Boundary",
        assessment_status: "Not Assessed",
      });
      toast(
        sysMode === "product" && seedFromProduct
          ? `Added ${finalName} with subsystems, LRUs & firmware`
          : `Added system ${finalName} to boundary`,
        "success",
      );
      setSysOpen(false);
      setSysCode("");
      setSysName("");
      setSysDesc("");
      await reloadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not add system", "error");
    } finally {
      setSavingSys(false);
    }
  };

  const handleCreateSubsystem = async (e: FormEvent) => {
    e.preventDefault();
    if (!subParentId || !subName.trim()) return;
    setSavingSub(true);
    try {
      await api.createSystem(programId, {
        parent_system_id: subParentId,
        code: subCode.trim() || undefined,
        name: subName.trim(),
        kind: "Subsystem",
        owner: subOwner.trim() || "Subsystem Lead",
        description: subDesc.trim(),
        boundary_status: "In Boundary",
        assessment_status: "In Assessment",
      });
      toast(`Added subsystem ${subName.trim()}`, "success");
      setSubParentId(null);
      setSubCode("");
      setSubName("");
      setSubDesc("");
      await reloadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not add subsystem", "error");
    } finally {
      setSavingSub(false);
    }
  };

  const handleCreateLru = async (e: FormEvent) => {
    e.preventDefault();
    if (!lruTargetSysId || !lruName.trim()) return;
    setSavingLru(true);
    try {
      await api.createInventoryAsset(programId, {
        system_id: lruTargetSysId,
        code: lruCode.trim() || undefined,
        name: lruName.trim(),
        asset_type: lruType,
        vendor: lruVendor.trim() || "Internal",
        version: lruVer.trim() || "1.0",
        enclave: lruEnclave.trim() || "Boundary",
        sbom_status: "Draft",
      });
      toast(`Added LRU ${lruName.trim()}`, "success");
      setLruTargetSysId(null);
      setLruCode("");
      setLruName("");
      setLruVendor("");
      await reloadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not add LRU", "error");
    } finally {
      setSavingLru(false);
    }
  };

  const handleCreateSoftware = async (e: FormEvent) => {
    e.preventDefault();
    if (!swTargetAsset || !swName.trim()) return;
    setSavingSw(true);
    try {
      await api.createSoftwareArtifact(programId, {
        asset_id: swTargetAsset.id,
        system_id: swTargetAsset.system_id,
        code: swCode.trim() || undefined,
        name: swName.trim(),
        artifact_kind: swKind,
        version: swVer.trim() || "1.0.0",
        target_version: swTargetVer.trim() || undefined,
        supplier: swSupplier.trim() || swTargetAsset.vendor || undefined,
      });
      toast(`Added ${swKind} ${swName.trim()} to ${swTargetAsset.code}`, "success");
      setSwTargetAsset(null);
      setSwCode("");
      setSwName("");
      setSwTargetVer("");
      await reloadAll();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not add software artifact", "error");
    } finally {
      setSavingSw(false);
    }
  };

  const q = search.trim().toLowerCase();

  const renderAssetRows = (asset: InventoryAsset) => {
    const allSw = swByAsset.get(asset.id) ?? [];
    const swList = allSw.filter((sw) => {
      if (!q) return true;
      if (`${sw.code} ${sw.name} ${sw.version}`.toLowerCase().includes(q)) return true;
      return (sw.packages ?? []).some((p) =>
        `${p.package_name} ${p.cve_id}`.toLowerCase().includes(q),
      );
    });
    const assetKey = `asset:${asset.id}`;
    const isCollapsed = !!collapsedIds[assetKey];
    const hasOpenCves = allSw.some((sw) => getOpenCves(sw).length > 0);
    const lruVersion = shortVersion(asset.version);

    return (
      <React.Fragment key={asset.id}>
        <tr className="border-b border-border/70 transition-colors hover:bg-muted/25">
          <td className="py-2.5 pr-3 pl-12">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => toggleNode(assetKey)}
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                aria-label={isCollapsed ? "Expand LRU" : "Collapse LRU"}
              >
                {isCollapsed ? (
                  <ChevronRight className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
              <Cpu className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <button
                type="button"
                onClick={() => navigate(`/inventory/${encodeURIComponent(asset.id)}`)}
                className="truncate text-left text-[13px] font-medium text-foreground hover:underline"
              >
                {asset.name}
              </button>
            </div>
          </td>
          <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground whitespace-nowrap">
            {asset.code}
          </td>
          <td className="px-3 py-2.5 text-xs text-muted-foreground whitespace-nowrap">
            {asset.asset_type || "Hardware LRU"}
          </td>
          <td className="px-3 py-2.5 text-xs text-muted-foreground truncate max-w-[175px]">
            {asset.vendor || "—"}
          </td>
          <td
            className="px-3 py-2.5 font-mono text-xs text-muted-foreground whitespace-nowrap"
            title={asset.version || undefined}
          >
            {lruVersion}
          </td>
          <td className="px-3 py-2.5 whitespace-nowrap">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
              {isCollapsed && hasOpenCves && (
                <span className="h-2 w-2 rounded-full bg-danger" title="Contains open CVEs" />
              )}
              {allSw.length} {allSw.length === 1 ? "image" : "images"}
            </span>
          </td>
          <td className="py-2.5 pr-3 pl-2 text-right" onClick={(e) => e.stopPropagation()}>
            <RowActionsMenu
              ariaLabel={`Actions for ${asset.name}`}
              items={[
                {
                  label: "Open LRU",
                  icon: <ExternalLink className="h-3.5 w-3.5" />,
                  onClick: () => navigate(`/inventory/${encodeURIComponent(asset.id)}`),
                },
                {
                  label: "Add firmware / software",
                  icon: <Plus className="h-3.5 w-3.5" />,
                  onClick: () => {
                    setSwTargetAsset(asset);
                    setSwSupplier(asset.vendor || "");
                  },
                },
              ]}
            />
          </td>
        </tr>

        {!isCollapsed &&
          swList.map((sw) => {
            const cves = getOpenCves(sw);
            const hasTargetUpdate = Boolean(sw.target_version && sw.target_version !== sw.version);
            const isUpdateStatus =
              (sw.sbom_status || "").toLowerCase().includes("update") || hasTargetUpdate;

            return (
              <tr
                key={sw.id}
                onClick={() => setActiveSwId(sw.id)}
                className="cursor-pointer border-b border-border/70 transition-colors hover:bg-muted/30"
              >
                <td className="py-2 pr-3 pl-[72px]">
                  <div className="flex min-w-0 items-center gap-2">
                    <FileCode2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate text-[13px] text-foreground">{sw.name}</span>
                  </div>
                </td>
                <td className="px-3 py-2 font-mono text-xs text-muted-foreground whitespace-nowrap">
                  {sw.code}
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground whitespace-nowrap">
                  {sw.artifact_kind}
                </td>
                <td className="px-3 py-2 text-xs text-muted-foreground truncate max-w-[175px]">
                  {sw.supplier || "—"}
                </td>
                <td
                  className="px-3 py-2 font-mono text-xs text-foreground whitespace-nowrap tabular-nums"
                  title={hasTargetUpdate ? `Target: ${sw.target_version}` : undefined}
                >
                  <span>v{sw.version}</span>
                  {hasTargetUpdate && (
                    <span className="ml-1 text-[11px] text-muted-foreground">↑</span>
                  )}
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {cves.length > 0 ? (
                    <StatusBadge
                      label={cves.length === 1 ? cves[0].cve_id : `${cves.length} CVEs`}
                      tone="bad"
                    />
                  ) : isUpdateStatus ? (
                    <StatusBadge label="Update available" variant="dot" tone="warn" />
                  ) : (
                    <StatusBadge label="Verified" variant="dot" tone="ok" />
                  )}
                </td>
                <td className="py-2 pr-3 pl-2 text-right" onClick={(e) => e.stopPropagation()}>
                  <RowActionsMenu
                    ariaLabel={`Actions for ${sw.name}`}
                    items={[
                      {
                        label: "Inspect SBOM & CVEs",
                        icon: <FileCode2 className="h-3.5 w-3.5" />,
                        onClick: () => setActiveSwId(sw.id),
                      },
                      {
                        label: "Generate SBOM",
                        icon: <RefreshCw className="h-3.5 w-3.5" />,
                        onClick: () => void handleGenerateSbom(sw),
                      },
                      {
                        label: "Download CycloneDX (.cdx.json)",
                        icon: <Download className="h-3.5 w-3.5" />,
                        onClick: () =>
                          triggerDownload(
                            api.softwareSbomDownloadUrl(sw.id),
                            `${sw.code}-sbom.cdx.json`,
                          ),
                      },
                    ]}
                  />
                </td>
              </tr>
            );
          })}
      </React.Fragment>
    );
  };

  return (
    <div className="space-y-3">
      {/* Compact neutral toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search systems, LRUs, CVEs…"
              className="h-8 rounded-lg bg-card pl-8 text-[12.5px]"
            />
          </div>

          {rootSystems.length > 1 && (
            <div className="inline-flex rounded-lg bg-muted/60 p-0.5">
              <button
                type="button"
                onClick={() => setSystemFilter("all")}
                className={cn(
                  "rounded-md px-2.5 py-1 text-xs transition-colors",
                  systemFilter === "all"
                    ? "bg-card font-medium text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                All
              </button>
              {rootSystems.map((root) => (
                <button
                  key={root.id}
                  type="button"
                  onClick={() => setSystemFilter(root.id)}
                  className={cn(
                    "rounded-md px-2.5 py-1 font-mono text-[11.5px] transition-colors",
                    systemFilter === root.id
                      ? "bg-card font-medium text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {root.code}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAllCollapsed(false)}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Expand all
          </button>
          <span className="text-border">·</span>
          <button
            type="button"
            onClick={() => setAllCollapsed(true)}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            Collapse all
          </button>
          {!embedded && allowAddSystem && (
            <Button
              type="button"
              size="sm"
              className="ml-1 rounded-full"
              onClick={() => setSysOpen(true)}
            >
              <Plus className="mr-1 h-3.5 w-3.5" />
              Add system
            </Button>
          )}
        </div>
      </div>

      {/* 4-tier Tree Table */}
      {visibleRoots.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
          <FolderTree className="mx-auto h-8 w-8 text-muted-foreground/50" />
          <p className="mt-2 text-sm font-semibold text-foreground">No matching systems</p>
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            Clear your search filter or add a system to the program boundary.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-[0_1px_2px_rgba(16,24,40,0.03)]">
          <table className="w-full min-w-[820px] border-collapse text-left">
            <thead>
              <tr className="border-b border-border bg-muted/30 text-[11.5px] font-medium text-muted-foreground">
                <th className="py-2.5 pr-3 pl-3 font-medium">Name</th>
                <th className="w-[125px] px-3 py-2.5 font-medium">Code</th>
                <th className="w-[140px] px-3 py-2.5 font-medium">Type</th>
                <th className="w-[175px] px-3 py-2.5 font-medium">Owner / Vendor</th>
                <th className="w-[125px] px-3 py-2.5 font-medium">Version</th>
                <th className="w-[160px] px-3 py-2.5 font-medium">Status</th>
                <th className="w-[44px] py-2.5 pr-3 pl-2 text-right font-medium">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleRoots.map((root) => {
                const subs = subsystemsByParent.get(root.id) ?? [];
                const directAssets = assetsBySystem.get(root.id) ?? [];
                const rollup = rollupBySystemId.get(root.id);
                const rootCollapsed = !!collapsedIds[root.id];

                return (
                  <React.Fragment key={root.id}>
                    {/* Depth 0: System */}
                    <tr className="border-b border-border/70 bg-muted/20 transition-colors hover:bg-muted/35">
                      <td className="py-2.5 pr-3 pl-3">
                        <div className="flex min-w-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => toggleNode(root.id)}
                            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                            aria-label={rootCollapsed ? "Expand system" : "Collapse system"}
                          >
                            {rootCollapsed ? (
                              <ChevronRight className="h-4 w-4" />
                            ) : (
                              <ChevronDown className="h-4 w-4" />
                            )}
                          </button>
                          <Layers className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                          <button
                            type="button"
                            onClick={() => navigate(`/systems/${encodeURIComponent(root.id)}`)}
                            className="truncate text-left text-[13.5px] font-semibold text-foreground hover:underline"
                          >
                            {root.name}
                          </button>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground whitespace-nowrap">
                        {root.code}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                        {root.kind || "System"}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-muted-foreground truncate max-w-[175px]">
                        {root.owner || "—"}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground whitespace-nowrap">
                        {rollup?.product_code || "—"}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <StatusBadge label={root.assessment_status || "In Assessment"} />
                      </td>
                      <td
                        className="py-2.5 pr-3 pl-2 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <RowActionsMenu
                          ariaLabel={`Actions for ${root.name}`}
                          items={[
                            {
                              label: "Open system",
                              icon: <ExternalLink className="h-3.5 w-3.5" />,
                              onClick: () => navigate(`/systems/${encodeURIComponent(root.id)}`),
                            },
                            {
                              label: "Add subsystem",
                              icon: <Plus className="h-3.5 w-3.5" />,
                              onClick: () => setSubParentId(root.id),
                            },
                            {
                              label: "Add LRU",
                              icon: <Plus className="h-3.5 w-3.5" />,
                              onClick: () => setLruTargetSysId(root.id),
                            },
                            {
                              label: "Download System SBOM",
                              icon: <Download className="h-3.5 w-3.5" />,
                              onClick: () =>
                                triggerDownload(
                                  api.systemSbomDownloadUrl(root.id),
                                  `${root.code}-system-sbom.cdx.json`,
                                ),
                            },
                          ]}
                        />
                      </td>
                    </tr>

                    {/* Depth 1: Subsystems */}
                    {!rootCollapsed &&
                      subs.map((sub) => {
                        const subAssets = assetsBySystem.get(sub.id) ?? [];
                        const subCollapsed = !!collapsedIds[sub.id];
                        const subHasOpenCve = subAssets.some((a) =>
                          (swByAsset.get(a.id) ?? []).some((sw) => getOpenCves(sw).length > 0),
                        );

                        return (
                          <React.Fragment key={sub.id}>
                            <tr className="border-b border-border/70 transition-colors hover:bg-muted/25">
                              <td className="py-2.5 pr-3 pl-7">
                                <div className="flex min-w-0 items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => toggleNode(sub.id)}
                                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                                    aria-label={
                                      subCollapsed ? "Expand subsystem" : "Collapse subsystem"
                                    }
                                  >
                                    {subCollapsed ? (
                                      <ChevronRight className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  <Folder className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate(`/systems/${encodeURIComponent(sub.id)}`)
                                    }
                                    className="truncate text-left text-[13px] font-medium text-foreground hover:underline"
                                  >
                                    {sub.name}
                                  </button>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground whitespace-nowrap">
                                {sub.code}
                              </td>
                              <td className="px-3 py-2.5 text-xs text-muted-foreground whitespace-nowrap">
                                Subsystem
                              </td>
                              <td className="px-3 py-2.5 text-xs text-muted-foreground truncate max-w-[175px]">
                                {sub.owner || "—"}
                              </td>
                              <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground whitespace-nowrap">
                                —
                              </td>
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                                  {subCollapsed && subHasOpenCve && (
                                    <span
                                      className="h-2 w-2 rounded-full bg-danger"
                                      title="Contains open CVEs"
                                    />
                                  )}
                                  {subAssets.length} {subAssets.length === 1 ? "LRU" : "LRUs"}
                                </span>
                              </td>
                              <td
                                className="py-2.5 pr-3 pl-2 text-right"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <RowActionsMenu
                                  ariaLabel={`Actions for ${sub.name}`}
                                  items={[
                                    {
                                      label: "Open subsystem",
                                      icon: <ExternalLink className="h-3.5 w-3.5" />,
                                      onClick: () =>
                                        navigate(`/systems/${encodeURIComponent(sub.id)}`),
                                    },
                                    {
                                      label: "Add LRU",
                                      icon: <Plus className="h-3.5 w-3.5" />,
                                      onClick: () => setLruTargetSysId(sub.id),
                                    },
                                  ]}
                                />
                              </td>
                            </tr>

                            {!subCollapsed && subAssets.map((a) => renderAssetRows(a))}
                          </React.Fragment>
                        );
                      })}

                    {!rootCollapsed && directAssets.map((a) => renderAssetRows(a))}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Slide-out SBOM & CVE Inspector Drawer */}
      <Drawer
        open={!!activeSw}
        onClose={() => {
          setActiveSwId(null);
          setPkgFormOpen(false);
        }}
        title={activeSw ? `${activeSw.code} · ${activeSw.name}` : "SBOM & CVE Inspector"}
        subtitle={
          activeSw
            ? `${activeSw.artifact_kind} · v${activeSw.version} · ${activeSw.supplier}`
            : undefined
        }
        recordKind="CycloneDX 1.5 SBOM"
        widthClass="max-w-[700px]"
        actions={
          activeSw ? (
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="xs"
                className="rounded-full"
                disabled={busyId === `sbom:${activeSw.id}`}
                onClick={() => handleGenerateSbom(activeSw)}
              >
                <RefreshCw
                  className={cn(
                    "mr-1 h-3 w-3",
                    busyId === `sbom:${activeSw.id}` && "animate-spin",
                  )}
                />
                Generate SBOM
              </Button>
              <a
                href={api.softwareSbomDownloadUrl(activeSw.id)}
                download={`${activeSw.code}-sbom.cdx.json`}
                className="inline-flex h-7 items-center gap-1 rounded-full bg-primary px-3 text-[12px] font-medium text-primary-foreground hover:bg-primary/90"
              >
                <Download className="h-3.5 w-3.5" />
                Download .cdx.json
              </a>
            </div>
          ) : undefined
        }
      >
        {activeSw && (
          <div className="space-y-4">
            <div className="grid gap-3 rounded-xl border border-border bg-muted/20 p-3.5 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Status & Format
                </p>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge label={activeSw.sbom_status} />
                  <span className="text-[12.5px] text-foreground">
                    {activeSw.sbom_format || "CycloneDX 1.5"}
                  </span>
                </div>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  SHA-256 Digest
                </p>
                <p className="mt-1 truncate font-mono text-[12px] text-foreground">
                  {activeSw.sha256 || "Pending digest"}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Generated At
                </p>
                <p className="mt-0.5 text-[12.5px] text-foreground">
                  {activeSw.sbom_generated_at || "—"}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Target Release
                </p>
                <p className="mt-0.5 font-mono text-[12.5px] text-foreground">
                  {activeSw.target_version ? `v${activeSw.target_version}` : `Up to date (v${activeSw.version})`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <h4 className="text-[13.5px] font-semibold text-foreground">
                SBOM Components & CVEs ({activeSw.packages?.length ?? 0})
              </h4>
              <Button
                type="button"
                variant="outline"
                size="xs"
                className="rounded-full"
                onClick={() => setPkgFormOpen((v) => !v)}
              >
                <Plus className="mr-1 h-3 w-3" />
                {pkgFormOpen ? "Cancel" : "Add package / CVE"}
              </Button>
            </div>

            {pkgFormOpen && (
              <form
                onSubmit={handleAddPackage}
                className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5"
              >
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <div>
                    <Label className="text-[11.5px]">Package name *</Label>
                    <Input
                      required
                      value={pkgName}
                      onChange={(e) => setPkgName(e.target.value)}
                      placeholder="e.g. openssl"
                      className="mt-1 h-8 text-[12.5px]"
                    />
                  </div>
                  <div>
                    <Label className="text-[11.5px]">Version *</Label>
                    <Input
                      required
                      value={pkgVer}
                      onChange={(e) => setPkgVer(e.target.value)}
                      placeholder="3.0.13"
                      className="mt-1 h-8 text-[12.5px]"
                    />
                  </div>
                  <div>
                    <Label className="text-[11.5px]">License</Label>
                    <Input
                      value={pkgLicense}
                      onChange={(e) => setPkgLicense(e.target.value)}
                      placeholder="Apache-2.0"
                      className="mt-1 h-8 text-[12.5px]"
                    />
                  </div>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-4">
                  <div>
                    <Label className="text-[11.5px]">CVE ID (optional)</Label>
                    <Input
                      value={pkgCve}
                      onChange={(e) => setPkgCve(e.target.value)}
                      placeholder="CVE-2024-xxxx"
                      className="mt-1 h-8 text-[12.5px]"
                    />
                  </div>
                  <div>
                    <Label className="text-[11.5px]">Severity</Label>
                    <Select
                      value={pkgSev}
                      onChange={setPkgSev}
                      options={[
                        { value: "Critical", label: "Critical" },
                        { value: "High", label: "High" },
                        { value: "Medium", label: "Medium" },
                        { value: "Low", label: "Low" },
                      ]}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[11.5px]">CVSS</Label>
                    <Input
                      value={pkgCvss}
                      onChange={(e) => setPkgCvss(e.target.value)}
                      placeholder="8.1"
                      className="mt-1 h-8 text-[12.5px]"
                    />
                  </div>
                  <div>
                    <Label className="text-[11.5px]">Fixed version</Label>
                    <Input
                      value={pkgFixed}
                      onChange={(e) => setPkgFixed(e.target.value)}
                      placeholder="3.0.14"
                      className="mt-1 h-8 text-[12.5px]"
                    />
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" size="xs" className="rounded-full" disabled={savingPkg}>
                    {savingPkg ? "Adding…" : "Save component"}
                  </Button>
                </div>
              </form>
            )}

            <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
              {(activeSw.packages?.length ?? 0) === 0 ? (
                <p className="p-6 text-center text-[13px] text-muted-foreground">
                  No third-party packages recorded in this SBOM yet.
                </p>
              ) : (
                activeSw.packages.map((pkg) => {
                  const isVuln =
                    Boolean(pkg.cve_id.trim()) ||
                    pkg.status.toLowerCase() === "vulnerable";
                  return (
                    <div
                      key={pkg.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13px] font-semibold text-foreground">
                            {pkg.package_name}
                          </span>
                          <span className="font-mono text-[11.5px] text-muted-foreground">
                            @{pkg.version}
                          </span>
                          <span className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                            {pkg.license || "Proprietary"}
                          </span>
                          {pkg.cve_id ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-danger">
                              <AlertTriangle className="h-3 w-3" />
                              {pkg.cve_id}
                              {pkg.cve_severity ? ` · ${pkg.cve_severity}` : ""}
                              {pkg.cvss_score ? ` (${pkg.cvss_score})` : ""}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success">
                              <CheckCircle2 className="h-3 w-3" />
                              Clean
                            </span>
                          )}
                        </div>
                        <p className="truncate font-mono text-[11px] text-muted-foreground">
                          {pkg.purl}
                          {pkg.fixed_version ? ` · Fix: v${pkg.fixed_version}` : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {pkg.finding_id ? (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSwId(null);
                              navigate(`/findings/${encodeURIComponent(pkg.finding_id)}`);
                            }}
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 px-2.5 py-1 text-[11.5px] font-medium text-foreground hover:underline"
                          >
                            Finding {pkg.finding_id}
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        ) : isVuln ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            className="rounded-full border-danger/40 text-danger hover:bg-danger-soft"
                            disabled={busyId === `promote:${pkg.id}`}
                            onClick={() => handlePromoteCve(pkg.id)}
                          >
                            Raise Finding
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          disabled={busyId === `delpkg:${pkg.id}`}
                          onClick={() => handleDeletePackage(pkg.id)}
                          aria-label="Remove package"
                          className="text-muted-foreground hover:text-danger"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Add Top-Level System Modal */}
      <Dialog
        open={sysOpen}
        onClose={() => setSysOpen(false)}
        title="Add system to program boundary"
        wide
      >
        <form onSubmit={handleCreateSystem} className="space-y-4">
          <div className="inline-flex rounded-full border border-border bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => setSysMode("product")}
              className={cn(
                "rounded-full px-3.5 py-1 text-[12.5px] font-medium transition-colors",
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
                "rounded-full px-3.5 py-1 text-[12.5px] font-medium transition-colors",
                sysMode === "custom"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Custom System
            </button>
          </div>

          {sysMode === "product" && (
            <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
              <div>
                <Label>Product template</Label>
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
                  className="mt-1"
                />
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-foreground">
                <input
                  type="checkbox"
                  checked={seedFromProduct}
                  onChange={(e) => setSeedFromProduct(e.target.checked)}
                  className="h-4 w-4 rounded border-border text-primary"
                />
                <Sparkles className="h-3.5 w-3.5 text-muted-foreground" />
                <span>Auto-decompose subsystems, LRUs &amp; firmware</span>
              </label>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>System name</Label>
              <Input
                value={sysName}
                onChange={(e) => setSysName(e.target.value)}
                placeholder="e.g. Airborne Avionics Suite"
                className="mt-1"
              />
            </div>
            <div>
              <Label>System code (optional)</Label>
              <Input
                value={sysCode}
                onChange={(e) => setSysCode(e.target.value)}
                placeholder="Auto-generated if blank"
                className="mt-1"
              />
            </div>
            <div>
              <Label>System type</Label>
              <Select
                value={sysKind}
                onChange={setSysKind}
                options={[
                  { value: "Flight Avionics", label: "Flight Avionics" },
                  { value: "Ground Support Enclave", label: "Ground Support Enclave" },
                  { value: "Mission Payload", label: "Mission Payload" },
                  { value: "Platform Compute", label: "Platform Compute" },
                ]}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Owner</Label>
              <Input
                value={sysOwner}
                onChange={(e) => setSysOwner(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          <div>
            <Label>Scope notes</Label>
            <Textarea
              rows={2}
              value={sysDesc}
              onChange={(e) => setSysDesc(e.target.value)}
              className="mt-1"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => setSysOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" className="rounded-full" disabled={savingSys}>
              {savingSys ? "Adding…" : "Add to boundary"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add Subsystem Modal */}
      <Dialog
        open={!!subParentId}
        onClose={() => setSubParentId(null)}
        title="Add Subsystem"
      >
        <form onSubmit={handleCreateSubsystem} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Subsystem name *</Label>
              <Input
                required
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                placeholder="e.g. Sensor & EW Bay"
                className="mt-1"
              />
            </div>
            <div>
              <Label>Code (optional)</Label>
              <Input
                value={subCode}
                onChange={(e) => setSubCode(e.target.value)}
                placeholder="Auto if blank"
                className="mt-1"
              />
            </div>
          </div>
          <div>
            <Label>Owner</Label>
            <Input
              value={subOwner}
              onChange={(e) => setSubOwner(e.target.value)}
              className="mt-1"
            />
          </div>
          <div>
            <Label>Description</Label>
            <Textarea
              rows={2}
              value={subDesc}
              onChange={(e) => setSubDesc(e.target.value)}
              className="mt-1"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => setSubParentId(null)}
            >
              Cancel
            </Button>
            <Button type="submit" className="rounded-full" disabled={savingSub}>
              {savingSub ? "Adding…" : "Create subsystem"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add LRU Modal */}
      <Dialog
        open={!!lruTargetSysId}
        onClose={() => setLruTargetSysId(null)}
        title="Add Hardware / Virtual LRU"
      >
        <form onSubmit={handleCreateLru} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>LRU name *</Label>
              <Input
                required
                value={lruName}
                onChange={(e) => setLruName(e.target.value)}
                placeholder="e.g. Primary Flight Processor"
                className="mt-1"
              />
            </div>
            <div>
              <Label>Code (optional)</Label>
              <Input
                value={lruCode}
                onChange={(e) => setLruCode(e.target.value)}
                placeholder="Auto if blank"
                className="mt-1"
              />
            </div>
            <div>
              <Label>LRU type</Label>
              <Select
                value={lruType}
                onChange={setLruType}
                options={[
                  { value: "Hardware LRU", label: "Hardware LRU" },
                  { value: "Processor Card", label: "Processor Card" },
                  { value: "FPGA / Mission Module", label: "FPGA / Mission Module" },
                  { value: "Network Appliance", label: "Network Appliance" },
                  { value: "Virtual Appliance", label: "Virtual Appliance" },
                ]}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Vendor</Label>
              <Input
                value={lruVendor}
                onChange={(e) => setLruVendor(e.target.value)}
                placeholder="e.g. Curtiss-Wright"
                className="mt-1"
              />
            </div>
            <div>
              <Label>Hardware rev</Label>
              <Input
                value={lruVer}
                onChange={(e) => setLruVer(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Enclave</Label>
              <Input
                value={lruEnclave}
                onChange={(e) => setLruEnclave(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => setLruTargetSysId(null)}
            >
              Cancel
            </Button>
            <Button type="submit" className="rounded-full" disabled={savingLru}>
              {savingLru ? "Adding…" : "Add LRU"}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Add Software / Firmware Modal */}
      <Dialog
        open={!!swTargetAsset}
        onClose={() => setSwTargetAsset(null)}
        title="Add Software / Firmware"
        subtitle={swTargetAsset ? `${swTargetAsset.code} · ${swTargetAsset.name}` : undefined}
      >
        <form onSubmit={handleCreateSoftware} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>Name *</Label>
              <Input
                required
                value={swName}
                onChange={(e) => setSwName(e.target.value)}
                placeholder="e.g. VxWorks Flight Image"
                className="mt-1"
              />
            </div>
            <div>
              <Label>Code (optional)</Label>
              <Input
                value={swCode}
                onChange={(e) => setSwCode(e.target.value)}
                placeholder="Auto if blank"
                className="mt-1"
              />
            </div>
            <div>
              <Label>Kind</Label>
              <Select
                value={swKind}
                onChange={setSwKind}
                options={[
                  { value: "Firmware", label: "Firmware" },
                  { value: "RTOS / OS", label: "RTOS / OS" },
                  { value: "Application", label: "Application" },
                  { value: "Bootloader", label: "Bootloader" },
                  { value: "FPGA Bitstream", label: "FPGA Bitstream" },
                ]}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Version</Label>
              <Input
                value={swVer}
                onChange={(e) => setSwVer(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <Label>Target version</Label>
              <Input
                value={swTargetVer}
                onChange={(e) => setSwTargetVer(e.target.value)}
                placeholder="Optional"
                className="mt-1"
              />
            </div>
            <div>
              <Label>Supplier</Label>
              <Input
                value={swSupplier}
                onChange={(e) => setSwSupplier(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => setSwTargetAsset(null)}
            >
              Cancel
            </Button>
            <Button type="submit" className="rounded-full" disabled={savingSw}>
              {savingSw ? "Saving…" : "Add firmware"}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
