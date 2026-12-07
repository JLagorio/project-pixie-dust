import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, Check, GitCompare, Plus, Send } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import {
  PRODUCT_STATUSES,
  SUPPLIER_RISK_LEVELS,
  toSelectOptions,
} from "../lib/vocabulary";
import type {
  ComponentRecord,
  ProductCatalogEntry,
  ProductRecord,
  SupplierRecord,
} from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { Dialog } from "../components/primitives/Dialog";
import { LineTabs } from "../components/primitives/LineTabs";
import {
  RecordPreviewDrawer,
  type PreviewTarget,
} from "../components/primitives/RecordPreviewDrawer";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { MiniProgressRing, OwnerCell } from "../components/primitives/Visualizations";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

type Tab = "products" | "components" | "suppliers";

export function ProductsPage({ initialTab = "products" }: { initialTab?: Tab }) {
  const { revision, bump, toast, activeProgramId, navigate, actor } = useApp();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [catalogMap, setCatalogMap] = useState<Record<string, ProductCatalogEntry>>({});
  const [components, setComponents] = useState<ComponentRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);

  const [addProdOpen, setAddProdOpen] = useState(false);
  const [pCode, setPCode] = useState("");
  const [pName, setPName] = useState("");
  const [pLine, setPLine] = useState("Airborne Mission Systems");
  const [pStatus, setPStatus] = useState<string>(PRODUCT_STATUSES[0]);
  const [pPct, setPPct] = useState("85");
  const [pDesc, setPDesc] = useState("");

  const [addCmpOpen, setAddCmpOpen] = useState(false);
  const [cCode, setCCode] = useState("");
  const [cName, setCName] = useState("");
  const [cKind, setCKind] = useState("Cryptographic Module");
  const [cVer, setCVer] = useState("1.0.0");
  const [cDesc, setCDesc] = useState("");
  const [offerTarget, setOfferTarget] = useState<ComponentRecord | null>(null);
  const [offerVer, setOfferVer] = useState("");
  const [deltaOpen, setDeltaOpen] = useState(false);
  const [upstreamOpen, setUpstreamOpen] = useState(false);
  const [upCtl, setUpCtl] = useState("SI-2");
  const [upTitle, setUpTitle] = useState("");
  const [upNarr, setUpNarr] = useState("");

  const [addSupOpen, setAddSupOpen] = useState(false);
  const [sCode, setSCode] = useState("");
  const [sName, setSName] = useState("");
  const [sCmmc, setSCmmc] = useState("CMMC Level 2");
  const [sRisk, setSRisk] = useState<string>(SUPPLIER_RISK_LEVELS[0]);
  const [sScore, setSScore] = useState("106");
  const [sContact, setSContact] = useState("");
  const [sNotes, setSNotes] = useState("");

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      api.listProducts(),
      api.listProductCatalog(),
      api.listComponents(),
      api.listSuppliers(),
    ])
      .then(([p, cat, c, s]) => {
        if (cancelled) return;
        setProducts(p);
        const map: Record<string, ProductCatalogEntry> = {};
        for (const entry of cat) map[entry.product.id] = entry;
        setCatalogMap(map);
        setComponents(c);
        setSuppliers(s);
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : "Failed to load catalog records";
          setError(msg);
          toast(msg, "error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [revision, toast]);

  const switchTab = (next: Tab) => {
    setTab(next);
    if (next === "products") navigate("/products");
    else if (next === "components") navigate("/components");
    else navigate("/suppliers");
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createProduct({
        code: pCode,
        name: pName,
        business_line: pLine,
        status: pStatus,
        compliance_pct: Number(pPct) || 80,
        owner: actor,
        description: pDesc,
      });
      setAddProdOpen(false);
      setPCode("");
      setPName("");
      setPDesc("");
      bump();
      toast(`Created product ${created.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleCreateComponent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createComponent({
        code: cCode,
        name: cName,
        kind: cKind,
        version: cVer,
        owner: actor,
        description: cDesc,
      });
      setAddCmpOpen(false);
      setCCode("");
      setCName("");
      setCDesc("");
      bump();
      toast(`Registered component ${created.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleOfferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offerTarget) return;
    try {
      await api.updateComponent(offerTarget.id, {
        action: "offer",
        offered_version: offerVer,
      });
      setOfferTarget(null);
      setOfferVer("");
      bump();
      toast(`Submitted version offer for ${offerTarget.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleAdopt = async (cmp: ComponentRecord) => {
    try {
      await api.updateComponent(cmp.id, {
        action: "adopt",
        program_id: activeProgramId,
      });
      bump();
      toast(`Adopted ${cmp.code} ${cmp.offered_version || cmp.version}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createSupplier({
        code: sCode,
        name: sName,
        cmmc_level: sCmmc,
        risk_level: sRisk,
        nist_171_score: Number(sScore) || 100,
        contact: sContact,
        notes: sNotes,
      });
      setAddSupOpen(false);
      setSCode("");
      setSName("");
      setSContact("");
      setSNotes("");
      bump();
      toast(`Added supplier ${created.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const previewNav = useMemo(() => {
    if (!previewTarget) return {};
    const list =
      previewTarget.kind === "product"
        ? products
        : previewTarget.kind === "component"
          ? components
          : suppliers;
    const idx = list.findIndex((item) => item.id === previewTarget.id);
    if (idx < 0) return {};
    const kind = previewTarget.kind;
    return {
      positionLabel: `${idx + 1} of ${list.length}`,
      onPrev: idx > 0 ? () => setPreviewTarget({ kind, id: list[idx - 1].id }) : undefined,
      onNext:
        idx < list.length - 1 ? () => setPreviewTarget({ kind, id: list[idx + 1].id }) : undefined,
    };
  }, [previewTarget, products, components, suppliers]);

  const prodCols: ColumnDef<ProductRecord>[] = [
    {
      key: "name",
      header: "Product",
      sortValue: (p) => p.name,
      render: (p) => (
        <div className="min-w-0">
          <div className="font-semibold text-foreground">{p.name}</div>
          <div className="font-mono text-[11.5px] text-muted-foreground">{p.code}</div>
        </div>
      ),
    },
    {
      key: "line",
      header: "Business line",
      nowrap: true,
      sortValue: (p) => p.business_line,
      render: (p) => <span className="text-xs text-muted-foreground">{p.business_line}</span>,
    },
    {
      key: "parts",
      header: "Parts",
      nowrap: true,
      sortValue: (p) => catalogMap[p.id]?.elements.length ?? 0,
      render: (p) => {
        const entry = catalogMap[p.id];
        if (!entry) return <span className="text-xs text-muted-foreground">—</span>;
        const extracted = entry.elements.filter((e) => Boolean(e.extracted_component_id)).length;
        return (
          <span className="num text-xs text-muted-foreground">
            {entry.elements.length} ({extracted} extracted)
          </span>
        );
      },
    },
    {
      key: "pct",
      header: "Product assessment",
      nowrap: true,
      sortValue: (p) => p.compliance_pct,
      render: (p) => {
        const entry = catalogMap[p.id];
        const label =
          entry && entry.assessed_count > 0
            ? `${p.compliance_pct}% (${entry.satisfied_count}/${entry.assessed_count})`
            : `${p.compliance_pct}%`;
        return <MiniProgressRing pct={p.compliance_pct} label={label} />;
      },
    },
    {
      key: "programs",
      header: "Programs",
      align: "right",
      nowrap: true,
      sortValue: (p) => catalogMap[p.id]?.adopting_program_count ?? 0,
      render: (p) => (
        <span className="num text-xs font-medium text-muted-foreground">
          {catalogMap[p.id]?.adopting_program_count ?? 0}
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
      key: "status",
      header: "Standing",
      nowrap: true,
      sortValue: (p) => p.status,
      render: (p) => <StatusBadge label={p.status} variant="dot" />,
    },
  ];

  const cmpCols: ColumnDef<ComponentRecord>[] = [
    {
      key: "name",
      header: "Component",
      sortValue: (c) => c.name,
      render: (c) => <span className="font-semibold text-foreground">{c.name}</span>,
    },
    {
      key: "kind",
      header: "Kind",
      nowrap: true,
      sortValue: (c) => c.kind,
      render: (c) => <span className="text-xs text-muted-foreground">{c.kind}</span>,
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (c) => c.owner,
      render: (c) => <span className="text-xs text-foreground">{c.owner}</span>,
    },
    {
      key: "version",
      header: "Baseline / Offer",
      sortValue: (c) => c.version,
      render: (c) => (
        <span className="font-mono text-xs text-foreground">
          {c.offered_version ? `v${c.version} → v${c.offered_version}` : `v${c.version}`}
        </span>
      ),
    },
    {
      key: "adopted",
      header: "Programs",
      render: (c) => (
        <span className="text-xs text-muted-foreground">{c.adopted_programs.join(", ") || "—"}</span>
      ),
    },
    {
      key: "status",
      header: "Status",
      nowrap: true,
      sortValue: (c) => c.status,
      render: (c) => <StatusBadge label={c.status} />,
    },
    {
      key: "act",
      header: "Actions",
      align: "right",
      nowrap: true,
      render: (c) => (
        <div
          className="flex items-center justify-end gap-1.5 whitespace-nowrap"
          onClick={(e) => e.stopPropagation()}
        >
          {c.status === "Offer pending" && (
            <Button
              type="button"
              size="xs"
              onClick={() => void handleAdopt(c)}
              className="bg-success text-success-foreground hover:bg-success/90"
            >
              <Check className="h-3 w-3 shrink-0" />
              Adopt
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => {
              setOfferTarget(c);
              setOfferVer(c.offered_version || `${c.version}-r1`);
            }}
          >
            <Send className="h-3 w-3 shrink-0" />
            Offer version
          </Button>
        </div>
      ),
    },
  ];

  const supCols: ColumnDef<SupplierRecord>[] = [
    {
      key: "name",
      header: "Supplier",
      sortValue: (s) => s.name,
      render: (s) => <span className="font-semibold text-foreground">{s.name}</span>,
    },
    {
      key: "contact",
      header: "Contact",
      nowrap: true,
      sortValue: (s) => s.contact,
      render: (s) => <span className="text-xs text-muted-foreground">{s.contact}</span>,
    },
    {
      key: "cmmc",
      header: "CMMC",
      nowrap: true,
      sortValue: (s) => s.cmmc_level,
      render: (s) => <StatusBadge label={s.cmmc_level} />,
    },
    {
      key: "sprs",
      header: "SPRS / 800-171",
      nowrap: true,
      sortValue: (s) => s.nist_171_score,
      render: (s) => (
        <span className="num whitespace-nowrap font-mono text-xs font-semibold text-foreground">
          {s.nist_171_score} / 110
        </span>
      ),
    },
    {
      key: "scrm",
      header: "SCRM Status",
      nowrap: true,
      sortValue: (s) => s.scrm_status,
      render: (s) => <StatusBadge label={s.scrm_status} />,
    },
    {
      key: "risk",
      header: "Risk",
      nowrap: true,
      sortValue: (s) => s.risk_level,
      render: (s) => <StatusBadge label={s.risk_level} />,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Products &amp; supply chain</h1>
        <div className="flex flex-wrap items-center gap-2">
          {tab === "products" && (
            <Button size="sm" onClick={() => setAddProdOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Add product
            </Button>
          )}
          {tab === "components" && (
            <>
              <Button variant="outline" size="sm" onClick={() => setDeltaOpen(true)}>
                <GitCompare className="h-3.5 w-3.5 text-muted-foreground" />
                Variant delta
              </Button>
              <Button variant="outline" size="sm" onClick={() => setUpstreamOpen(true)}>
                <Send className="h-3.5 w-3.5 text-muted-foreground" />
                Offer upstream
              </Button>
              <Button size="sm" onClick={() => setAddCmpOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Register component
              </Button>
            </>
          )}
          {tab === "suppliers" && (
            <Button size="sm" onClick={() => setAddSupOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Add supplier
            </Button>
          )}
        </div>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load catalog records</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <LineTabs
        ariaLabel="Products views"
        tabs={[
          { id: "products" as Tab, label: "Products", count: products.length },
          { id: "components" as Tab, label: "Components", count: components.length },
          { id: "suppliers" as Tab, label: "Suppliers", count: suppliers.length },
        ]}
        active={tab}
        onChange={switchTab}
      />

      {loading && products.length === 0 && components.length === 0 && suppliers.length === 0 ? (
        <Card className="py-5">
          <CardContent className="space-y-3">
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      ) : (
        <>
          {tab === "products" && (
            <DataTable
              rows={products}
              loading={loading}
              columns={prodCols}
              rowKey={(p) => p.id}
              storageKey="workspace-products"
              searchText={(p) => `${p.code} ${p.name} ${p.business_line} ${p.owner}`}
              onRowClick={(p) => navigate(`/products/${encodeURIComponent(p.id)}`)}
              onPreview={(p) => setPreviewTarget({ kind: "product", id: p.id })}
              previewLabel={(p) => `Preview ${p.name}`}
              emptyTitle="No products registered"
              filters={[
                {
                  key: "status",
                  label: "Standing",
                  options: toSelectOptions(PRODUCT_STATUSES),
                  match: (p, v) => p.status === v,
                },
              ]}
            />
          )}

          {tab === "components" && (
            <DataTable
              rows={components}
              loading={loading}
              columns={cmpCols}
              rowKey={(c) => c.id}
              searchText={(c) => `${c.code} ${c.name} ${c.kind} ${c.version}`}
              onRowClick={(c) => navigate(`/components/${encodeURIComponent(c.id)}`)}
              onPreview={(c) => setPreviewTarget({ kind: "component", id: c.id })}
              previewLabel={(c) => `Preview ${c.name}`}
              emptyTitle="No shared components"
            />
          )}

          {tab === "suppliers" && (
            <DataTable
              rows={suppliers}
              loading={loading}
              columns={supCols}
              rowKey={(s) => s.id}
              searchText={(s) => `${s.code} ${s.name} ${s.cmmc_level} ${s.scrm_status}`}
              onRowClick={(s) => navigate(`/suppliers/${encodeURIComponent(s.id)}`)}
              onPreview={(s) => setPreviewTarget({ kind: "supplier", id: s.id })}
              previewLabel={(s) => `Preview ${s.name}`}
              emptyTitle="No suppliers registered"
              filters={[
                {
                  key: "risk",
                  label: "Risk",
                  options: toSelectOptions(SUPPLIER_RISK_LEVELS),
                  match: (s, v) => s.risk_level === v,
                },
              ]}
            />
          )}
        </>
      )}

      <Dialog
        open={addProdOpen}
        onClose={() => setAddProdOpen(false)}
        title="Add product"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setAddProdOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="add-prod-form">
              Add product
            </Button>
          </>
        }
      >
        <form id="add-prod-form" onSubmit={handleCreateProduct} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="prod-code" className="text-xs">Code</Label>
              <Input
                id="prod-code"
                type="text"
                required
                value={pCode}
                onChange={(e) => setPCode(e.target.value)}
                placeholder="PROD-RADAR"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="prod-pct" className="text-xs">Readiness %</Label>
              <Input
                id="prod-pct"
                type="number"
                min={0}
                max={100}
                value={pPct}
                onChange={(e) => setPPct(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prod-name" className="text-xs">Name</Label>
            <Input
              id="prod-name"
              type="text"
              required
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              placeholder="AESA Radar Processor"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="prod-line" className="text-xs">Business line</Label>
              <Input
                id="prod-line"
                type="text"
                value={pLine}
                onChange={(e) => setPLine(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Standing</Label>
              <Select
                value={pStatus}
                onChange={setPStatus}
                options={toSelectOptions(PRODUCT_STATUSES)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="prod-desc" className="text-xs">Description</Label>
            <Textarea
              id="prod-desc"
              rows={2}
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={addCmpOpen}
        onClose={() => setAddCmpOpen(false)}
        title="Register shared component"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setAddCmpOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="add-cmp-form">
              Register
            </Button>
          </>
        }
      >
        <form id="add-cmp-form" onSubmit={handleCreateComponent} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cmp-code" className="text-xs">Code</Label>
              <Input
                id="cmp-code"
                type="text"
                required
                value={cCode}
                onChange={(e) => setCCode(e.target.value)}
                placeholder="CMP-KMS"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cmp-ver" className="text-xs">Version</Label>
              <Input
                id="cmp-ver"
                type="text"
                value={cVer}
                onChange={(e) => setCVer(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cmp-name" className="text-xs">Name</Label>
            <Input
              id="cmp-name"
              type="text"
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              placeholder="HSM Key Zeroize Service"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Kind</Label>
            <Select
              value={cKind}
              onChange={setCKind}
              options={[
                "Cryptographic Module",
                "Telemetry Agent",
                "Identity Provider",
                "Firmware",
                "Middleware",
              ].map((v) => ({ value: v, label: v }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cmp-desc" className="text-xs">Description</Label>
            <Textarea
              id="cmp-desc"
              rows={2}
              value={cDesc}
              onChange={(e) => setCDesc(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(offerTarget)}
        onClose={() => setOfferTarget(null)}
        title={`Offer new version · ${offerTarget?.code || ""}`}
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setOfferTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="offer-ver-form">
              Send version offer
            </Button>
          </>
        }
      >
        <form id="offer-ver-form" onSubmit={handleOfferSubmit} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="offer-ver" className="text-xs">Offered version</Label>
            <Input
              id="offer-ver"
              type="text"
              required
              value={offerVer}
              onChange={(e) => setOfferVer(e.target.value)}
              placeholder="3.5.1-fips"
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={deltaOpen}
        onClose={() => setDeltaOpen(false)}
        title="Component Variant Delta Comparison"
        subtitle={`Adopting baseline drift vs ${activeProgramId}`}
        footer={
          <Button type="button" size="sm" onClick={() => setDeltaOpen(false)}>
            Close
          </Button>
        }
      >
        <div className="max-h-72 space-y-2 overflow-y-auto text-xs">
          {components.map((c) => {
            const adoptedHere = c.adopted_programs.includes(activeProgramId);
            const hasDrift = Boolean(c.offered_version && c.offered_version !== c.version);
            return (
              <Card key={c.id} className="gap-1 bg-muted/50 py-3">
                <CardContent className="space-y-1 px-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">
                      {c.code} · {c.name}
                    </span>
                    <StatusBadge
                      label={hasDrift ? "Upgrade pending" : adoptedHere ? "Aligned" : "Available"}
                    />
                  </div>
                  <div className="font-mono text-[11px] text-muted-foreground">
                    Baseline: v{c.version}{" "}
                    {c.offered_version ? `→ Offered: v${c.offered_version}` : ""} · Adopted in{" "}
                    {c.adopted_programs.length} program(s)
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </Dialog>

      <Dialog
        open={upstreamOpen}
        onClose={() => setUpstreamOpen(false)}
        title="Offer Narrative / Fix Upstream to Review Queue"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setUpstreamOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={async () => {
                if (!upTitle.trim() || !upNarr.trim()) return;
                try {
                  await api.offerUpstream(activeProgramId, {
                    control_code: upCtl.trim(),
                    title: upTitle.trim(),
                    narrative: upNarr.trim(),
                  });
                  setUpstreamOpen(false);
                  setUpTitle("");
                  setUpNarr("");
                  toast("Offered update upstream into Review Queue");
                  bump();
                } catch (err) {
                  toast(err instanceof Error ? err.message : "Failed to offer upstream", "error");
                }
              }}
            >
              Submit upstream offer
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="space-y-1.5">
            <Label htmlFor="up-ctl" className="text-xs">Target control</Label>
            <Input
              id="up-ctl"
              value={upCtl}
              onChange={(e) => setUpCtl(e.target.value)}
              className="font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="up-title" className="text-xs">Offer title</Label>
            <Input
              id="up-title"
              value={upTitle}
              onChange={(e) => setUpTitle(e.target.value)}
              placeholder="Backport FIPS SSH hardening to common baseline"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="up-narr" className="text-xs">Proposed shared narrative</Label>
            <Textarea
              id="up-narr"
              rows={3}
              value={upNarr}
              onChange={(e) => setUpNarr(e.target.value)}
            />
          </div>
        </div>
      </Dialog>

      <Dialog
        open={addSupOpen}
        onClose={() => setAddSupOpen(false)}
        title="Add SCRM supplier"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setAddSupOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" form="add-sup-form">
              Add supplier
            </Button>
          </>
        }
      >
        <form id="add-sup-form" onSubmit={handleCreateSupplier} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sup-code" className="text-xs">Code</Label>
              <Input
                id="sup-code"
                type="text"
                required
                value={sCode}
                onChange={(e) => setSCode(e.target.value)}
                placeholder="SUP-ORION"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">CMMC Level</Label>
              <Select
                value={sCmmc}
                onChange={setSCmmc}
                options={["CMMC Level 1", "CMMC Level 2", "CMMC Level 3"].map((v) => ({
                  value: v,
                  label: v,
                }))}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sup-name" className="text-xs">Supplier name</Label>
              <Input
                id="sup-name"
                type="text"
                required
                value={sName}
                onChange={(e) => setSName(e.target.value)}
                placeholder="Orion RF Subsystems"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sup-score" className="text-xs">SPRS score</Label>
              <Input
                id="sup-score"
                type="number"
                max={110}
                min={-203}
                value={sScore}
                onChange={(e) => setSScore(e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sup-contact" className="text-xs">Contact</Label>
              <Input
                id="sup-contact"
                type="email"
                value={sContact}
                onChange={(e) => setSContact(e.target.value)}
                placeholder="scrm@orion.example"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Risk level</Label>
              <Select
                value={sRisk}
                onChange={setSRisk}
                options={toSelectOptions(SUPPLIER_RISK_LEVELS)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-notes" className="text-xs">Notes</Label>
            <Textarea
              id="sup-notes"
              rows={2}
              value={sNotes}
              onChange={(e) => setSNotes(e.target.value)}
            />
          </div>
        </form>
      </Dialog>

      <RecordPreviewDrawer
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        positionLabel={previewNav.positionLabel}
        onPrev={previewNav.onPrev}
        onNext={previewNav.onNext}
      />
    </div>
  );
}
