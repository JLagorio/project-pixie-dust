import React, { useEffect, useState } from "react";
import { Check, GitCompare, Plus, Send } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type {
  ComponentRecord,
  ProductCatalogEntry,
  ProductRecord,
  SupplierRecord,
} from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { Dialog } from "../components/primitives/Dialog";
import { Drawer } from "../components/primitives/Drawer";
import { LineTabs } from "../components/primitives/LineTabs";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { MiniProgressRing, OwnerCell } from "../components/primitives/Visualizations";

type Tab = "products" | "components" | "suppliers";

export function ProductsPage({ initialTab = "products" }: { initialTab?: Tab }) {
  const { revision, bump, toast, activeProgramId, navigate, actor } = useApp();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [catalogMap, setCatalogMap] = useState<Record<string, ProductCatalogEntry>>({});
  const [components, setComponents] = useState<ComponentRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);

  const [addProdOpen, setAddProdOpen] = useState(false);
  const [pCode, setPCode] = useState("");
  const [pName, setPName] = useState("");
  const [pLine, setPLine] = useState("Airborne Mission Systems");
  const [pPct, setPPct] = useState("85");
  const [pDesc, setPDesc] = useState("");
  const [selectedProd, setSelectedProd] = useState<ProductRecord | null>(null);
  const [previewCmp, setPreviewCmp] = useState<ComponentRecord | null>(null);
  const [previewSup, setPreviewSup] = useState<SupplierRecord | null>(null);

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
  const [sScore, setSScore] = useState("106");
  const [sContact, setSContact] = useState("");
  const [sNotes, setSNotes] = useState("");

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void Promise.all([
      api.listProducts(),
      api.listProductCatalog().catch(() => [] as ProductCatalogEntry[]),
      api.listComponents(),
      api.listSuppliers(),
    ])
      .then(([p, cat, c, s]) => {
        setProducts(p);
        const map: Record<string, ProductCatalogEntry> = {};
        for (const entry of cat) map[entry.product.id] = entry;
        setCatalogMap(map);
        setComponents(c);
        setSuppliers(s);
      })
      .catch(() => {});
  }, [revision]);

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

  const prodCols: ColumnDef<ProductRecord>[] = [
    {
      key: "name",
      header: "Product",
      sortValue: (p) => p.name,
      render: (p) => (
        <div className="min-w-0">
          <div className="font-semibold text-[#1f2128]">{p.name}</div>
          <div className="font-mono text-[11.5px] text-[#6e7380]">{p.code}</div>
        </div>
      ),
    },
    {
      key: "line",
      header: "Business line",
      nowrap: true,
      sortValue: (p) => p.business_line,
      render: (p) => <span className="text-xs text-[#4a4f5c]">{p.business_line}</span>,
    },
    {
      key: "parts",
      header: "Parts",
      nowrap: true,
      sortValue: (p) => catalogMap[p.id]?.elements.length ?? 0,
      render: (p) => {
        const entry = catalogMap[p.id];
        if (!entry) return <span className="text-xs text-[#8f95a3]">—</span>;
        const extracted = entry.elements.filter((e) => Boolean(e.extracted_component_id)).length;
        return (
          <span className="num text-xs text-[#4a4f5c]">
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
        <span className="num text-xs font-medium text-[#4a4f5c]">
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
      render: (c) => <span className="font-semibold text-slate-900">{c.name}</span>,
    },
    {
      key: "kind",
      header: "Kind",
      nowrap: true,
      sortValue: (c) => c.kind,
      render: (c) => <span className="text-xs text-slate-600">{c.kind}</span>,
    },
    {
      key: "owner",
      header: "Owner",
      nowrap: true,
      sortValue: (c) => c.owner,
      render: (c) => <span className="text-xs text-slate-700">{c.owner}</span>,
    },
    {
      key: "version",
      header: "Baseline / Offer",
      sortValue: (c) => c.version,
      render: (c) => (
        <span className="font-mono text-xs text-slate-800">
          {c.offered_version ? `v${c.version} → v${c.offered_version}` : `v${c.version}`}
        </span>
      ),
    },
    {
      key: "adopted",
      header: "Programs",
      render: (c) => (
        <span className="text-xs text-slate-600">{c.adopted_programs.join(", ") || "—"}</span>
      ),
    },
    { key: "status", header: "Status", nowrap: true, sortValue: (c) => c.status, render: (c) => <StatusBadge label={c.status} /> },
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
            <button
              type="button"
              onClick={() => void handleAdopt(c)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
            >
              <Check className="h-3 w-3 shrink-0" />
              Adopt
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setOfferTarget(c);
              setOfferVer(c.offered_version || `${c.version}-r1`);
            }}
            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#e3e5e9] bg-white px-2.5 py-1 text-xs font-medium text-[#1f2128] hover:bg-[#f6f7f8] cursor-pointer"
          >
            <Send className="h-3 w-3 shrink-0" />
            Offer version
          </button>
        </div>
      ),
    },
  ];

  const supCols: ColumnDef<SupplierRecord>[] = [
    {
      key: "name",
      header: "Supplier",
      sortValue: (s) => s.name,
      render: (s) => <span className="font-semibold text-slate-900">{s.name}</span>,
    },
    {
      key: "contact",
      header: "Contact",
      nowrap: true,
      sortValue: (s) => s.contact,
      render: (s) => <span className="text-xs text-slate-600">{s.contact}</span>,
    },
    { key: "cmmc", header: "CMMC", nowrap: true, sortValue: (s) => s.cmmc_level, render: (s) => <StatusBadge label={s.cmmc_level} /> },
    {
      key: "sprs",
      header: "SPRS / 800-171",
      nowrap: true,
      sortValue: (s) => s.nist_171_score,
      render: (s) => <span className="num whitespace-nowrap font-mono text-xs font-semibold text-slate-800">{s.nist_171_score} / 110</span>,
    },
    { key: "scrm", header: "SCRM Status", nowrap: true, sortValue: (s) => s.scrm_status, render: (s) => <StatusBadge label={s.scrm_status} /> },
    { key: "risk", header: "Risk", nowrap: true, sortValue: (s) => s.risk_level, render: (s) => <StatusBadge label={s.risk_level} /> },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Products &amp; supply chain</h1>
        <div className="flex flex-wrap items-center gap-2">
          {tab === "products" && (
            <button
              type="button"
              onClick={() => setAddProdOpen(true)}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add product
            </button>
          )}
          {tab === "components" && (
            <>
              <button
                type="button"
                onClick={() => setDeltaOpen(true)}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d6dae2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#fafbfc] cursor-pointer"
              >
                <GitCompare className="h-3.5 w-3.5 text-[#5e6370]" />
                Variant delta
              </button>
              <button
                type="button"
                onClick={() => setUpstreamOpen(true)}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d6dae2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#fafbfc] cursor-pointer"
              >
                <Send className="h-3.5 w-3.5 text-[#5e6370]" />
                Offer upstream
              </button>
              <button
                type="button"
                onClick={() => setAddCmpOpen(true)}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Register component
              </button>
            </>
          )}
          {tab === "suppliers" && (
            <button
              type="button"
              onClick={() => setAddSupOpen(true)}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add supplier
            </button>
          )}
        </div>
      </div>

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

      {tab === "products" && (
        <DataTable
          rows={products}
          columns={prodCols}
          rowKey={(p) => p.id}
          storageKey="workspace-products"
          searchText={(p) => `${p.code} ${p.name} ${p.business_line} ${p.owner}`}
          onRowClick={(p) => navigate(`/products/${encodeURIComponent(p.id)}`)}
          onPreview={(p) => setSelectedProd(p)}
          previewLabel={(p) => `Preview ${p.name}`}
          emptyTitle="No products registered"
        />
      )}

      {tab === "components" && (
        <DataTable
          rows={components}
          columns={cmpCols}
          rowKey={(c) => c.id}
          searchText={(c) => `${c.code} ${c.name} ${c.kind} ${c.version}`}
          onRowClick={(c) => navigate(`/components/${encodeURIComponent(c.id)}`)}
          onPreview={(c) => setPreviewCmp(c)}
          previewLabel={(c) => `Preview ${c.name}`}
          emptyTitle="No shared components"
        />
      )}

      {tab === "suppliers" && (
        <DataTable
          rows={suppliers}
          columns={supCols}
          rowKey={(s) => s.id}
          searchText={(s) => `${s.code} ${s.name} ${s.cmmc_level} ${s.scrm_status}`}
          onRowClick={(s) => navigate(`/suppliers/${encodeURIComponent(s.id)}`)}
          onPreview={(s) => setPreviewSup(s)}
          previewLabel={(s) => `Preview ${s.name}`}
          emptyTitle="No suppliers registered"
        />
      )}

      <Drawer
        open={Boolean(selectedProd)}
        onClose={() => setSelectedProd(null)}
        recordKind="Product"
        title={selectedProd ? selectedProd.name : ""}
        positionLabel={
          selectedProd
            ? `${products.findIndex((x) => x.id === selectedProd.id) + 1} of ${products.length}`
            : undefined
        }
        onPrev={(() => {
          if (!selectedProd) return undefined;
          const idx = products.findIndex((x) => x.id === selectedProd.id);
          return idx > 0 ? () => setSelectedProd(products[idx - 1]) : undefined;
        })()}
        onNext={(() => {
          if (!selectedProd) return undefined;
          const idx = products.findIndex((x) => x.id === selectedProd.id);
          return idx >= 0 && idx < products.length - 1
            ? () => setSelectedProd(products[idx + 1])
            : undefined;
        })()}
        onOpenFull={
          selectedProd
            ? () => {
                const pid = selectedProd.id;
                setSelectedProd(null);
                navigate(`/products/${encodeURIComponent(pid)}`);
              }
            : undefined
        }
      >
        {selectedProd && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              {selectedProd.description}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
              <Select
                value={selectedProd.status}
                onChange={async (st) => {
                  const updated = await api.updateProduct(selectedProd.id, { status: st });
                  setSelectedProd(updated);
                  bump();
                  toast(`Updated ${updated.code} status to ${st}`);
                }}
                options={["Active", "In Assessment", "Fielded", "Sunset"].map((v) => ({
                  value: v,
                  label: v,
                }))}
              />
            </div>
          </div>
        )}
      </Drawer>

      <Dialog
        open={addProdOpen}
        onClose={() => setAddProdOpen(false)}
        title="Add product"
        footer={
          <>
            <button type="button" onClick={() => setAddProdOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="add-prod-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Add product</button>
          </>
        }
      >
        <form id="add-prod-form" onSubmit={handleCreateProduct} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Code</label>
              <input type="text" required value={pCode} onChange={(e) => setPCode(e.target.value)} placeholder="PROD-RADAR" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Readiness %</label>
              <input type="number" min={0} max={100} value={pPct} onChange={(e) => setPPct(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Name</label>
            <input type="text" required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="AESA Radar Processor" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Business line</label>
            <input type="text" value={pLine} onChange={(e) => setPLine(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <textarea rows={2} value={pDesc} onChange={(e) => setPDesc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={addCmpOpen}
        onClose={() => setAddCmpOpen(false)}
        title="Register shared component"
        footer={
          <>
            <button type="button" onClick={() => setAddCmpOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="add-cmp-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Register</button>
          </>
        }
      >
        <form id="add-cmp-form" onSubmit={handleCreateComponent} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Code</label>
              <input type="text" required value={cCode} onChange={(e) => setCCode(e.target.value)} placeholder="CMP-KMS" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Version</label>
              <input type="text" value={cVer} onChange={(e) => setCVer(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Name</label>
            <input type="text" required value={cName} onChange={(e) => setCName(e.target.value)} placeholder="HSM Key Zeroize Service" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Kind</label>
            <Select value={cKind} onChange={setCKind} options={["Cryptographic Module", "Telemetry Agent", "Identity Provider", "Firmware", "Middleware"].map((v) => ({ value: v, label: v }))} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Description</label>
            <textarea rows={2} value={cDesc} onChange={(e) => setCDesc(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(offerTarget)}
        onClose={() => setOfferTarget(null)}
        title={`Offer new version · ${offerTarget?.code || ""}`}
        footer={
          <>
            <button type="button" onClick={() => setOfferTarget(null)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="offer-ver-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Send version offer</button>
          </>
        }
      >
        <form id="offer-ver-form" onSubmit={handleOfferSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Offered version</label>
            <input type="text" required value={offerVer} onChange={(e) => setOfferVer(e.target.value)} placeholder="3.5.1-fips" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={deltaOpen}
        onClose={() => setDeltaOpen(false)}
        title="Component Variant Delta Comparison"
        subtitle={`Adopting baseline drift vs ${activeProgramId}`}
        footer={
          <button type="button" onClick={() => setDeltaOpen(false)} className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0a4fdb] cursor-pointer">
            Close
          </button>
        }
      >
        <div className="max-h-72 space-y-2 overflow-y-auto text-xs">
          {components.map((c) => {
            const adoptedHere = c.adopted_programs.includes(activeProgramId);
            const hasDrift = Boolean(c.offered_version && c.offered_version !== c.version);
            return (
              <div key={c.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{c.code} · {c.name}</span>
                  <StatusBadge label={hasDrift ? "Upgrade pending" : adoptedHere ? "Aligned" : "Available"} />
                </div>
                <div className="font-mono text-[11px] text-slate-600">
                  Baseline: v{c.version} {c.offered_version ? `→ Offered: v${c.offered_version}` : ""} · Adopted in {c.adopted_programs.length} program(s)
                </div>
              </div>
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
            <button type="button" onClick={() => setUpstreamOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              Cancel
            </button>
            <button
              type="button"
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
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Submit upstream offer
            </button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block font-medium text-slate-700">Target control</label>
            <input value={upCtl} onChange={(e) => setUpCtl(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm" />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">Offer title</label>
            <input value={upTitle} onChange={(e) => setUpTitle(e.target.value)} placeholder="Backport FIPS SSH hardening to common baseline" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">Proposed shared narrative</label>
            <textarea rows={3} value={upNarr} onChange={(e) => setUpNarr(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </div>
      </Dialog>

      <Dialog
        open={addSupOpen}
        onClose={() => setAddSupOpen(false)}
        title="Add SCRM supplier"
        footer={
          <>
            <button type="button" onClick={() => setAddSupOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="add-sup-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Add supplier</button>
          </>
        }
      >
        <form id="add-sup-form" onSubmit={handleCreateSupplier} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Code</label>
              <input type="text" required value={sCode} onChange={(e) => setSCode(e.target.value)} placeholder="SUP-ORION" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">CMMC Level</label>
              <Select value={sCmmc} onChange={setSCmmc} options={["CMMC Level 1", "CMMC Level 2", "CMMC Level 3"].map((v) => ({ value: v, label: v }))} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Supplier name</label>
              <input type="text" required value={sName} onChange={(e) => setSName(e.target.value)} placeholder="Orion RF Subsystems" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">SPRS score</label>
              <input type="number" max={110} min={-203} value={sScore} onChange={(e) => setSScore(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Contact</label>
            <input type="email" value={sContact} onChange={(e) => setSContact(e.target.value)} placeholder="scrm@orion.example" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Notes</label>
            <textarea rows={2} value={sNotes} onChange={(e) => setSNotes(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </form>
      </Dialog>

      <Drawer
        open={Boolean(previewCmp)}
        onClose={() => setPreviewCmp(null)}
        recordKind="Component"
        title={previewCmp?.name || ""}
        positionLabel={
          previewCmp
            ? `${components.findIndex((x) => x.id === previewCmp.id) + 1} of ${components.length}`
            : undefined
        }
        onPrev={(() => {
          if (!previewCmp) return undefined;
          const idx = components.findIndex((x) => x.id === previewCmp.id);
          return idx > 0 ? () => setPreviewCmp(components[idx - 1]) : undefined;
        })()}
        onNext={(() => {
          if (!previewCmp) return undefined;
          const idx = components.findIndex((x) => x.id === previewCmp.id);
          return idx >= 0 && idx < components.length - 1
            ? () => setPreviewCmp(components[idx + 1])
            : undefined;
        })()}
        onOpenFull={
          previewCmp
            ? () => {
                const cid = previewCmp.id;
                setPreviewCmp(null);
                navigate(`/components/${encodeURIComponent(cid)}`);
              }
            : undefined
        }
      >
        {previewCmp && (
          <div className="space-y-4 text-[13px]">
            <StatusBadge label={previewCmp.status} />
            <p className="rounded-[10px] border border-[#e3e5e9] bg-[#f8f9fb] p-3.5 text-[#1f2128]">
              {previewCmp.description || "Shared inheritance baseline component."}
            </p>
            <dl className="divide-y divide-[#f0f1f4] rounded-[10px] border border-[#e3e5e9] bg-white px-4">
              <div className="flex justify-between py-2.5">
                <dt className="text-[#6e7380]">Code</dt>
                <dd className="font-mono font-medium text-[#1f2128]">{previewCmp.code}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-[#6e7380]">Version</dt>
                <dd className="font-mono font-medium text-[#1f2128]">v{previewCmp.version}</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-[#6e7380]">Owner</dt>
                <dd className="font-medium text-[#1f2128]">{previewCmp.owner}</dd>
              </div>
            </dl>
          </div>
        )}
      </Drawer>

      <Drawer
        open={Boolean(previewSup)}
        onClose={() => setPreviewSup(null)}
        recordKind="Supplier"
        title={previewSup?.name || ""}
        positionLabel={
          previewSup
            ? `${suppliers.findIndex((x) => x.id === previewSup.id) + 1} of ${suppliers.length}`
            : undefined
        }
        onPrev={(() => {
          if (!previewSup) return undefined;
          const idx = suppliers.findIndex((x) => x.id === previewSup.id);
          return idx > 0 ? () => setPreviewSup(suppliers[idx - 1]) : undefined;
        })()}
        onNext={(() => {
          if (!previewSup) return undefined;
          const idx = suppliers.findIndex((x) => x.id === previewSup.id);
          return idx >= 0 && idx < suppliers.length - 1
            ? () => setPreviewSup(suppliers[idx + 1])
            : undefined;
        })()}
        onOpenFull={
          previewSup
            ? () => {
                const sid = previewSup.id;
                setPreviewSup(null);
                navigate(`/suppliers/${encodeURIComponent(sid)}`);
              }
            : undefined
        }
      >
        {previewSup && (
          <div className="space-y-4 text-[13px]">
            <div className="flex flex-wrap gap-2">
              <StatusBadge label={previewSup.cmmc_level} />
              <StatusBadge label={previewSup.scrm_status} />
            </div>
            <p className="rounded-[10px] border border-[#e3e5e9] bg-[#f8f9fb] p-3.5 text-[#1f2128]">
              {previewSup.notes || "No SCRM notes recorded."}
            </p>
            <dl className="divide-y divide-[#f0f1f4] rounded-[10px] border border-[#e3e5e9] bg-white px-4">
              <div className="flex justify-between py-2.5">
                <dt className="text-[#6e7380]">SPRS score</dt>
                <dd className="num font-mono font-medium text-[#1f2128]">{previewSup.nist_171_score} / 110</dd>
              </div>
              <div className="flex justify-between py-2.5">
                <dt className="text-[#6e7380]">Contact</dt>
                <dd className="font-medium text-[#1f2128]">{previewSup.contact}</dd>
              </div>
            </dl>
          </div>
        )}
      </Drawer>
    </div>
  );
}
