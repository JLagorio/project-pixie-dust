import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  Layers,
  PackagePlus,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { Dialog } from "../components/primitives/Dialog";
import { EditableDate, EditableProse, EditableSelect } from "../components/primitives/Editable";
import { AsideLayout, DetailsCard, RecordPageHeader } from "../components/primitives/RecordLayout";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { DonutSummaryCard, ProgressSummaryCard } from "../components/primitives/Visualizations";
import type {
  ComponentRecord,
  ComponentWorkbenchResp,
  FrameworkOverlay,
  ProductAssessmentRecord,
  ProductRecord,
  ProductWorkbenchResp,
  RecordDetailBundle,
  SupplierRecord,
  Task,
} from "../types";

function useWorkspaceRecord<T>(kind: string, id: string) {
  const { revision, setActiveRecordBundle } = useApp();
  const [bundle, setBundle] = useState<RecordDetailBundle<T> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getRecordDetail<T>(kind, id)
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
  }, [kind, id, revision, setActiveRecordBundle]);

  useEffect(() => {
    return () => setActiveRecordBundle(null);
  }, [setActiveRecordBundle]);

  return { bundle, loading, error };
}

function WorkspaceRecordFallback({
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
      <div className="text-[15px] font-semibold text-[#1f2128]">Record not found</div>
      <p className="text-[13px] text-[#6e7380]">{error || "Unable to locate record."}</p>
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

/* ==================== 1. PRODUCT SHOW PAGE ==================== */

export function ProductShowPage({ id }: { id: string }) {
  const { users, toast, bump, revision, navigate, setActiveProgramId } = useApp();
  const { bundle, loading, error } = useWorkspaceRecord<ProductRecord>("product", id);
  const [wb, setWb] = useState<ProductWorkbenchResp | null>(null);
  const [wbError, setWbError] = useState<string | null>(null);
  const [cfgFilter, setCfgFilter] = useState<string>("ALL");
  const [asmtFilter, setAsmtFilter] = useState<string>("ALL");
  const [asmtQuery, setAsmtQuery] = useState<string>("");
  const [tab, setTab] = useState<"overview" | "parts" | "assessment" | "adopters">("overview");
  const [addPartOpen, setAddPartOpen] = useState(false);
  const [partCode, setPartCode] = useState("");
  const [partName, setPartName] = useState("");
  const [partKind, setPartKind] = useState("Subsystem");
  const [partCtls, setPartCtls] = useState("AC-3, AU-2, SC-13");
  const [partDesc, setPartDesc] = useState("");
  const [extractingId, setExtractingId] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);

  const [assessModal, setAssessModal] = useState<ProductAssessmentRecord | null>(null);
  const [assessDet, setAssessDet] = useState("Satisfied");
  const [assessRat, setAssessRat] = useState("");
  const [assessEv, setAssessEv] = useState("");
  const [newCtlOpen, setNewCtlOpen] = useState(false);
  const [newCtlCode, setNewCtlCode] = useState("");
  const [newCtlDet, setNewCtlDet] = useState("Satisfied");
  const [newCtlRat, setNewCtlRat] = useState("");

  useEffect(() => {
    let cancelled = false;
    setWbError(null);
    setCfgFilter("ALL");
    void api
      .getProductWorkbench(id)
      .then((res) => {
        if (!cancelled) setWb(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setWbError(err instanceof Error ? err.message : "Failed to load product workbench");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [id, revision]);

  const prod = wb?.product ?? bundle?.record ?? null;

  if (!bundle || !prod) {
    return (
      <WorkspaceRecordFallback
        loading={loading}
        error={error}
        backRoute="/products"
        backLabel="Back to products"
      />
    );
  }

  const elements = wb?.elements ?? [];
  const assessments = wb?.assessments ?? [];
  const adoptingPrograms = wb?.adopting_programs ?? [];

  const satCount = assessments.filter((a) => a.determination === "Satisfied").length;
  const partSatCount = assessments.filter((a) => a.determination === "Partially satisfied").length;
  const otsCount = assessments.filter((a) => a.determination === "Other than satisfied").length;
  const notAssessedCount = Math.max(0, assessments.length - satCount - partSatCount - otsCount);
  const satPct = assessments.length
    ? Math.round((satCount / assessments.length) * 100)
    : prod.compliance_pct;

  const saveProduct = async (patch: Partial<ProductRecord>, label = "Product updated") => {
    try {
      await api.updateProduct(prod.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleAddPart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partCode.trim() || !partName.trim()) return;
    try {
      const ctls = partCtls
        .split(/[\s,;]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      await api.createProductElement(prod.id, {
        code: partCode.trim().toUpperCase(),
        name: partName.trim(),
        kind: partKind,
        claimed_controls: ctls,
        description: partDesc.trim(),
      });
      setAddPartOpen(false);
      setPartCode("");
      setPartName("");
      setPartDesc("");
      toast("Added architecture part to product");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleExtractPart = async (elId: string) => {
    setExtractingId(elId);
    try {
      const cmp = await api.extractProductElement(prod.id, elId, { version: "1.0.0" });
      toast(`Extracted ${cmp.code} to Component Library`);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setExtractingId(null);
    }
  };

  const handlePublishAssessment = async () => {
    setPublishing(true);
    try {
      const updated = await api.publishProductAssessment(prod.id);
      setWb(updated);
      toast(`Published product assessment standing for ${prod.code}`);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setPublishing(false);
    }
  };

  const handleSaveAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assessModal) return;
    try {
      const updated = await api.upsertProductAssessment(prod.id, {
        control_code: assessModal.control_code,
        element_id: assessModal.element_id,
        determination: assessDet,
        rationale: assessRat,
        evidence_summary: assessEv,
      });
      setWb(updated);
      setAssessModal(null);
      toast(`Saved ${assessModal.control_code} → ${assessDet}`);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleAddControlAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCtlCode.trim()) return;
    try {
      const updated = await api.upsertProductAssessment(prod.id, {
        control_code: newCtlCode.trim().toUpperCase(),
        determination: newCtlDet,
        rationale: newCtlRat.trim(),
      });
      setWb(updated);
      setNewCtlOpen(false);
      setNewCtlCode("");
      setNewCtlRat("");
      toast(`Recorded ${newCtlCode.trim().toUpperCase()} assessment`);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: "Workspace", route: "/home" },
          { label: "Products", route: "/products" },
        ]}
        currentTrailLabel={prod.name}
        controlCode={prod.code}
        title={prod.name}
        badges={
          <>
            <StatusBadge label={prod.status} />
            {wb?.published && <StatusBadge label="Published standing" variant="dot" />}
          </>
        }
        facts={[
          { label: "Business line", value: prod.business_line },
          ...(wb?.version ? [{ label: "Version", value: `v${wb.version}` }] : []),
          { label: "Assessed", value: `${satCount}/${assessments.length} satisfied` },
          {
            label: "Reusable parts",
            value: `${elements.filter((e) => Boolean(e.extracted_component_id)).length}/${elements.filter((e) => e.kind.toLowerCase() !== "subsystem").length} extracted`,
          },
          { label: "Adopting programs", value: adoptingPrograms.length },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setAddPartOpen(true)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d5d9e2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] hover:border-[#b3bac8] hover:bg-[#fafbfc] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-[#5e6370]" />
              Add part
            </button>
            <button
              type="button"
              disabled={publishing}
              onClick={handlePublishAssessment}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] disabled:opacity-50 cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {publishing
                ? "Publishing…"
                : wb?.published
                  ? "Republish standing"
                  : "Publish assessment"}
            </button>
          </div>
        }
        tabs={[
          { key: "overview", label: "Overview" },
          { key: "parts", label: "Parts & extraction", count: elements.length },
          { key: "assessment", label: "Product assessment", count: assessments.length },
          { key: "adopters", label: "Adopting programs", count: adoptingPrograms.length },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      {wbError && (
        <div className="rounded-xl border border-[#f5c2c7] bg-[#fef2f2] px-4 py-3 text-xs font-medium text-[#991b1b]">
          Unable to load product workbench: {wbError}
        </div>
      )}

      {tab === "overview" && (
        <AsideLayout
          main={
            <div className="space-y-5">
              <div className="grid gap-4 lg:grid-cols-12 items-stretch">
                <div className="lg:col-span-5 flex flex-col [&>*]:h-full">
                  <DonutSummaryCard
                    title="Product assessment"
                    centerValue={`${satPct}%`}
                    centerLabel="Satisfied"
                    segments={[
                      { key: "Satisfied", label: "Satisfied", value: satCount, color: "#109868" },
                      {
                        key: "Partially satisfied",
                        label: "Partially satisfied",
                        value: partSatCount,
                        color: "#e58f00",
                      },
                      {
                        key: "Other than satisfied",
                        label: "Other than satisfied",
                        value: otsCount,
                        color: "#d93f3d",
                      },
                      ...(notAssessedCount > 0
                        ? [
                            {
                              key: "Not assessed",
                              label: "Not assessed",
                              value: notAssessedCount,
                              color: "#9aa0ae",
                            },
                          ]
                        : []),
                    ]}
                  />
                </div>
                <div className="lg:col-span-7 flex flex-col [&>*]:h-full">
                  <ProgressSummaryCard
                    title="Reuse readiness"
                    headline={`${satCount} controls`}
                    subtitle="Pre-assessed controls ready for program inheritance"
                    segments={[
                      { pct: satPct, color: "#109868" },
                      {
                        pct: assessments.length
                          ? Math.round((partSatCount / assessments.length) * 100)
                          : 0,
                        color: "#e58f00",
                      },
                    ]}
                    footerLeft={`${satCount} satisfied`}
                    footerRight={`${assessments.length} assessed`}
                    insetMetrics={[
                      {
                        label: "Reusable components",
                        fraction: `${elements.filter((e) => Boolean(e.extracted_component_id)).length}/${elements.filter((e) => e.kind.toLowerCase() !== "subsystem").length}`,
                        pct: (() => {
                          const leaf = elements.filter((e) => e.kind.toLowerCase() !== "subsystem");
                          const ext = leaf.filter((e) => Boolean(e.extracted_component_id));
                          return leaf.length ? Math.round((ext.length / leaf.length) * 100) : 0;
                        })(),
                        barColor: "#0b5cff",
                        onClick: () => setTab("parts"),
                      },
                      {
                        label: "Adopting programs",
                        fraction: `${adoptingPrograms.length}`,
                        detail:
                          adoptingPrograms.length > 0
                            ? adoptingPrograms.map((p) => p.program_code).join(", ")
                            : "Ready to pull in New Program Wizard",
                        onClick: () => setTab("adopters"),
                      },
                    ]}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-[#d5d9e2] bg-white p-5 space-y-3">
                <h2 className="text-[14px] font-semibold text-[#1f2128]">Product specification</h2>
                <EditableProse
                  value={prod.description}
                  ariaLabel="Product description"
                  rows={4}
                  onSave={(next) => saveProduct({ description: next }, "Description updated")}
                />
              </div>
            </div>
          }
          aside={
            <DetailsCard
              title="Product details"
              rows={[
                { label: "Code", value: <span className="font-mono text-xs">{prod.code}</span> },
                { label: "Business line", value: prod.business_line },
                {
                  label: "Owner",
                  value: (
                    <EditableSelect
                      value={prod.owner}
                      ariaLabel="Product owner"
                      options={users.map((u) => ({ value: u.name, label: u.name }))}
                      onSave={(next) => saveProduct({ owner: next }, "Owner updated")}
                    />
                  ),
                },
                { label: "Readiness", value: `${satPct}%` },
                {
                  label: "Status",
                  value: (
                    <EditableSelect
                      value={prod.status}
                      ariaLabel="Product status"
                      options={[
                        { value: "Authorized", label: "Authorized" },
                        { value: "Active", label: "Active" },
                        { value: "In Assessment", label: "In Assessment" },
                        { value: "Qualified", label: "Qualified" },
                      ]}
                      renderValue={(sel) => <StatusBadge label={sel?.label || prod.status} />}
                      onSave={(next) => saveProduct({ status: next }, "Status updated")}
                    />
                  ),
                },
                { label: "Updated", value: prod.updated_at.slice(0, 10) },
              ]}
            />
          }
        />
      )}

      {tab === "parts" && (() => {
        const filtered =
          cfgFilter === "ALL"
            ? elements
            : elements.filter((e) => e.configs.length === 0 || e.configs.includes(cfgFilter));
        const codeSet = new Set(filtered.map((e) => e.code));
        const kidsMap = new Map<string, typeof filtered>();
        for (const el of filtered) {
          const p = el.parent_code && codeSet.has(el.parent_code) ? el.parent_code : "";
          if (!kidsMap.has(p)) kidsMap.set(p, []);
          kidsMap.get(p)!.push(el);
        }
        const orderedRows: Array<{ el: (typeof filtered)[number]; depth: number }> = [];
        const walk = (p: string, depth: number) => {
          for (const child of kidsMap.get(p) || []) {
            orderedRows.push({ el: child, depth });
            walk(child.code, depth + 1);
          }
        };
        walk("", 0);

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[14px] font-semibold text-[#1f2128]">
                  Architecture parts ({filtered.length})
                </h2>
                {wb && wb.configs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pl-1">
                    <button
                      type="button"
                      onClick={() => setCfgFilter("ALL")}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                        cfgFilter === "ALL"
                          ? "bg-[#0b5cff] text-white"
                          : "border border-[#d5d9e2] bg-white text-[#4a4f5c] hover:bg-[#f5f7fa]"
                      }`}
                    >
                      All configurations
                    </button>
                    {wb.configs.map(([cc, cn]) => (
                      <button
                        key={cc}
                        type="button"
                        onClick={() => setCfgFilter(cc)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer ${
                          cfgFilter === cc
                            ? "bg-[#0b5cff] text-white"
                            : "border border-[#d5d9e2] bg-white text-[#4a4f5c] hover:bg-[#f5f7fa]"
                        }`}
                      >
                        {cc} · {cn}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setAddPartOpen(true)}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#d5d9e2] bg-white px-3 text-xs font-medium text-[#1f2128] hover:bg-[#fafbfc] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Add part
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#d5d9e2] bg-white">
              <table className="w-full min-w-[680px] border-collapse text-left">
                <thead className="border-b border-[#d5d9e2] bg-[#f7f8fa]">
                  <tr className="text-[12px] font-semibold text-[#555b69]">
                    <th className="h-9.5 px-4">Part</th>
                    <th className="h-9.5 px-3">Kind</th>
                    <th className="h-9.5 px-3">Configs</th>
                    <th className="h-9.5 px-3">Claimed controls</th>
                    <th className="h-9.5 px-4 text-right">Component Library</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e8ebf0]">
                  {orderedRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-xs text-[#6e7380]">
                        No architecture parts defined yet. Add a part to extract reusable components.
                      </td>
                    </tr>
                  ) : (
                    orderedRows.map(({ el, depth }) => {
                      const extracted = Boolean(el.extracted_component_id);
                      const isSubsystem = el.kind.toLowerCase() === "subsystem";
                      const previewCtls = el.claimed_controls.slice(0, 6);
                      const extraCtls = el.claimed_controls.length - previewCtls.length;
                      return (
                        <tr
                          key={el.id}
                          className={isSubsystem ? "bg-[#fafbfc]" : "hover:bg-[#fafbfc]"}
                        >
                          <td
                            className="py-3 pr-4 align-top"
                            style={{ paddingLeft: `${16 + depth * 22}px` }}
                          >
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-[#0b5cff]">
                                {el.code}
                              </span>
                              <span
                                className={`text-[13px] text-[#1f2128] ${
                                  isSubsystem ? "font-semibold" : "font-medium"
                                }`}
                              >
                                {el.name}
                              </span>
                            </div>
                            {el.description && (
                              <div className="mt-0.5 text-xs text-[#5e6370]">{el.description}</div>
                            )}
                          </td>
                          <td className="px-3 py-3 align-top whitespace-nowrap text-xs text-[#5e6370]">
                            {el.kind}
                          </td>
                          <td className="px-3 py-3 align-top whitespace-nowrap font-mono text-[11.5px] text-[#5e6370]">
                            {el.configs.length > 0 ? el.configs.join(", ") : "All"}
                          </td>
                          <td className="px-3 py-3 align-top">
                            {el.claimed_controls.length === 0 ? (
                              <span className="text-xs text-[#9aa0ae]">—</span>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1">
                                {previewCtls.map((cc) => (
                                  <span
                                    key={cc}
                                    className="rounded bg-[#f2f4f7] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#353a46]"
                                  >
                                    {cc}
                                  </span>
                                ))}
                                {extraCtls > 0 && (
                                  <span className="rounded bg-[#eef4ff] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#0b5cff]">
                                    +{extraCtls} more
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                            {isSubsystem ? (
                              <span className="text-xs text-[#9aa0ae]">Grouping</span>
                            ) : extracted ? (
                              <button
                                type="button"
                                onClick={() =>
                                  navigate(
                                    `/components/${encodeURIComponent(el.extracted_component_id)}`,
                                  )
                                }
                                className="inline-flex h-7 items-center gap-1 rounded-md border border-[#b7ebd5] bg-[#eaf7f0] px-2.5 text-xs font-medium text-[#0b7a53] hover:bg-[#daf2e5] cursor-pointer"
                              >
                                <Boxes className="h-3.5 w-3.5" />
                                In library{el.library_pin_version ? ` · v${el.library_pin_version}` : ""}
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={extractingId === el.id}
                                onClick={() => void handleExtractPart(el.id)}
                                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[#b9d0ff] bg-[#eef4ff] px-2.5 text-xs font-medium text-[#0b5cff] hover:bg-[#dfeaff] disabled:opacity-50 cursor-pointer"
                              >
                                <PackagePlus className="h-3.5 w-3.5" />
                                {extractingId === el.id ? "Extracting…" : "Extract component"}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {tab === "assessment" && (() => {
        const filteredAsmt = assessments.filter((a) => {
          if (asmtFilter !== "ALL" && a.determination !== asmtFilter) return false;
          if (asmtQuery.trim()) {
            const q = asmtQuery.trim().toLowerCase();
            return `${a.control_code} ${a.control_title} ${a.rationale}`.toLowerCase().includes(q);
          }
          return true;
        });

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={asmtQuery}
                  onChange={(e) => setAsmtQuery(e.target.value)}
                  placeholder="Search controls…"
                  className="h-8 w-52 rounded-lg border border-[#d5d9e2] bg-white px-2.5 text-xs text-[#1f2128]"
                />
                {(["ALL", "Satisfied", "Partially satisfied", "Other than satisfied"] as const).map(
                  (f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setAsmtFilter(f)}
                      className={`h-8 rounded-lg px-2.5 text-xs font-medium cursor-pointer ${
                        asmtFilter === f
                          ? "bg-[#0b5cff] text-white"
                          : "border border-[#d5d9e2] bg-white text-[#4a4f5c] hover:bg-[#f5f7fa]"
                      }`}
                    >
                      {f === "ALL" ? `All (${assessments.length})` : f}
                    </button>
                  ),
                )}
              </div>
              <button
                type="button"
                onClick={() => setNewCtlOpen(true)}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[#d5d9e2] bg-white px-3 text-xs font-medium text-[#1f2128] hover:bg-[#fafbfc] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Assess control
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#d5d9e2] bg-white">
              <table className="w-full min-w-[680px] border-collapse text-left">
                <thead className="border-b border-[#d5d9e2] bg-[#f7f8fa]">
                  <tr className="text-[12px] font-semibold text-[#555b69]">
                    <th className="h-9.5 px-4">Control</th>
                    <th className="h-9.5 px-3">Determination</th>
                    <th className="h-9.5 px-3">Rationale &amp; evidence</th>
                    <th className="h-9.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e8ebf0]">
                  {filteredAsmt.map((a) => (
                    <tr key={a.id} className="hover:bg-[#fafbfc]">
                      <td className="px-4 py-2.5 align-top whitespace-nowrap">
                        <span className="mr-2 font-mono text-xs font-semibold text-[#0b5cff]">
                          {a.control_code}
                        </span>
                        <span className="text-[13px] font-medium text-[#1f2128]">
                          {a.control_title}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 align-top whitespace-nowrap">
                        <StatusBadge label={a.determination} />
                      </td>
                      <td className="px-3 py-2.5 align-top text-xs text-[#4a4f5c]">
                        <div>{a.rationale || "—"}</div>
                        {a.evidence_summary && (
                          <div className="mt-0.5 text-[11px] text-[#6e7380]">
                            Evidence: {a.evidence_summary}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 align-top text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setAssessModal(a);
                            setAssessDet(a.determination);
                            setAssessRat(a.rationale);
                            setAssessEv(a.evidence_summary);
                          }}
                          className="rounded-md border border-[#d5d9e2] bg-white px-2.5 py-1 text-xs font-medium text-[#1f2128] hover:bg-[#f5f7fa] cursor-pointer"
                        >
                          Record
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {tab === "adopters" && (
        <div className="overflow-x-auto rounded-xl border border-[#d5d9e2] bg-white">
          <table className="w-full border-collapse text-left">
            <thead className="bg-[#f7f8fa] border-b border-[#d5d9e2]">
              <tr className="text-[12px] font-semibold text-[#555b69]">
                <th className="h-9.5 px-4">Program</th>
                <th className="h-9.5 px-3">Delta standing</th>
                <th className="h-9.5 px-3 text-right">Claimed controls</th>
                <th className="h-9.5 px-4 text-right">Adopted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e8ebf0]">
              {adoptingPrograms.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-xs text-[#6e7380]">
                    No programs have adopted this product yet. Pull it in via New Program setup.
                  </td>
                </tr>
              ) : (
                adoptingPrograms.map((p) => (
                  <tr
                    key={p.program_id}
                    onClick={() => {
                      setActiveProgramId(p.program_id, p.program_code);
                      navigate("/system", { programCode: p.program_code });
                    }}
                    className="hover:bg-[#fafbfc] cursor-pointer"
                  >
                    <td className="px-4 py-3 text-[13px] font-medium text-[#1f2128]">
                      <span className="font-mono text-xs font-semibold text-[#0b5cff] mr-2">
                        {p.program_code}
                      </span>
                      {p.program_name}
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge label={p.delta_status} />
                    </td>
                    <td className="px-3 py-3 text-right num text-xs font-medium text-[#1f2128]">
                      {p.claimed_count}
                    </td>
                    <td className="px-4 py-3 text-right num text-xs text-[#5e6370]">
                      {p.adopted_at.slice(0, 10)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Add Part Modal */}
      <Dialog
        open={addPartOpen}
        onClose={() => setAddPartOpen(false)}
        title="Add architecture part"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddPartOpen(false)}
              className="rounded-lg border border-[#d5d9e2] bg-white px-3.5 py-2 text-xs font-medium text-[#353a46] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-product-part-form"
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Add part
            </button>
          </>
        }
      >
        <form id="add-product-part-form" onSubmit={handleAddPart} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#353a46]">Part code *</label>
              <input
                required
                value={partCode}
                onChange={(e) => setPartCode(e.target.value)}
                placeholder="e.g. X800-NAV"
                className="w-full rounded-lg border border-[#d5d9e2] px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#353a46]">Kind</label>
              <input
                value={partKind}
                onChange={(e) => setPartKind(e.target.value)}
                className="w-full rounded-lg border border-[#d5d9e2] px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#353a46]">Name *</label>
            <input
              required
              value={partName}
              onChange={(e) => setPartName(e.target.value)}
              placeholder="e.g. Anti-Spoof Navigation Module"
              className="w-full rounded-lg border border-[#d5d9e2] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#353a46]">
              Claimed NIST controls
            </label>
            <input
              value={partCtls}
              onChange={(e) => setPartCtls(e.target.value)}
              placeholder="AC-3, CM-7, SC-8"
              className="w-full rounded-lg border border-[#d5d9e2] px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#353a46]">Description</label>
            <textarea
              rows={2}
              value={partDesc}
              onChange={(e) => setPartDesc(e.target.value)}
              className="w-full rounded-lg border border-[#d5d9e2] px-3 py-2 text-sm"
            />
          </div>
        </form>
      </Dialog>

      {/* Record Control Determination Modal */}
      <Dialog
        open={Boolean(assessModal)}
        onClose={() => setAssessModal(null)}
        title={`Assess ${assessModal?.control_code || ""}`}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAssessModal(null)}
              className="rounded-lg border border-[#d5d9e2] bg-white px-3.5 py-2 text-xs font-medium text-[#353a46] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="record-prod-asmt-form"
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Save determination
            </button>
          </>
        }
      >
        <form id="record-prod-asmt-form" onSubmit={handleSaveAssessment} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#353a46]">Determination</label>
            <Select
              value={assessDet}
              onChange={setAssessDet}
              options={[
                { value: "Satisfied", label: "Satisfied" },
                { value: "Partially satisfied", label: "Partially satisfied" },
                { value: "Other than satisfied", label: "Other than satisfied" },
                { value: "Not assessed", label: "Not assessed" },
              ]}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#353a46]">Rationale</label>
            <textarea
              rows={3}
              value={assessRat}
              onChange={(e) => setAssessRat(e.target.value)}
              className="w-full rounded-lg border border-[#d5d9e2] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#353a46]">
              Supporting evidence
            </label>
            <input
              value={assessEv}
              onChange={(e) => setAssessEv(e.target.value)}
              placeholder="e.g. FIPS 140-3 cert, STIG scan, formal separation proof"
              className="w-full rounded-lg border border-[#d5d9e2] px-3 py-2 text-sm"
            />
          </div>
        </form>
      </Dialog>

      {/* Add Control Assessment Modal */}
      <Dialog
        open={newCtlOpen}
        onClose={() => setNewCtlOpen(false)}
        title="Assess control on product"
        footer={
          <>
            <button
              type="button"
              onClick={() => setNewCtlOpen(false)}
              className="rounded-lg border border-[#d5d9e2] bg-white px-3.5 py-2 text-xs font-medium text-[#353a46] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-prod-ctl-form"
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Save determination
            </button>
          </>
        }
      >
        <form id="add-prod-ctl-form" onSubmit={handleAddControlAssessment} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#353a46]">Control code *</label>
            <input
              required
              value={newCtlCode}
              onChange={(e) => setNewCtlCode(e.target.value)}
              placeholder="e.g. AC-17, IA-5"
              className="w-full rounded-lg border border-[#d5d9e2] px-3 py-2 font-mono text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#353a46]">Determination</label>
            <Select
              value={newCtlDet}
              onChange={setNewCtlDet}
              options={[
                { value: "Satisfied", label: "Satisfied" },
                { value: "Partially satisfied", label: "Partially satisfied" },
                { value: "Other than satisfied", label: "Other than satisfied" },
                { value: "Not assessed", label: "Not assessed" },
              ]}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#353a46]">Rationale</label>
            <textarea
              rows={2}
              value={newCtlRat}
              onChange={(e) => setNewCtlRat(e.target.value)}
              className="w-full rounded-lg border border-[#d5d9e2] px-3 py-2 text-sm"
            />
          </div>
        </form>
      </Dialog>
    </div>
  );
}

/* ==================== 2. SHARED COMPONENT SHOW PAGE ==================== */

export function ComponentShowPage({ id }: { id: string }) {
  const { activeProgramId, programs, toast, bump, revision, navigate, setActiveProgramId } =
    useApp();
  const { bundle, loading, error } = useWorkspaceRecord<ComponentRecord>("component", id);
  const [wb, setWb] = useState<ComponentWorkbenchResp | null>(null);
  const [tab, setTab] = useState<"overview" | "claims">("overview");
  const [busy, setBusy] = useState(false);
  const [pullOpen, setPullOpen] = useState(false);
  const [targetProgramId, setTargetProgramId] = useState(activeProgramId || "");
  const [pullDelta, setPullDelta] = useState<"Inherited" | "Modified here">("Inherited");
  const [pullNote, setPullNote] = useState("");

  useEffect(() => {
    let cancelled = false;
    void api
      .getComponentWorkbench(id)
      .then((res) => {
        if (!cancelled) setWb(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id, revision]);

  const cmp = wb?.component ?? bundle?.record ?? null;

  if (!bundle || !cmp) {
    return (
      <WorkspaceRecordFallback
        loading={loading}
        error={error}
        backRoute="/components"
        backLabel="Back to components"
      />
    );
  }

  const claims = wb?.claims ?? [];
  const sourceProduct = wb?.source_product ?? null;

  const acceptOffer = async () => {
    setBusy(true);
    try {
      await api.updateComponent(cmp.id, {
        action: "adopt",
        program_id: activeProgramId || "PRG-1090",
      });
      toast("Accepted component offer");
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handlePullIntoProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    const pid = targetProgramId || programs[0]?.program.id;
    if (!pid) return;
    setBusy(true);
    try {
      await api.adoptIntoProgram(pid, {
        source_kind: "component",
        source_id: cmp.id,
        delta_status: pullDelta,
        modified_note: pullNote.trim(),
      });
      const targetProg = programs.find((p) => p.program.id === pid);
      toast(`Pulled ${cmp.code} into ${targetProg?.program.code || pid} (${pullDelta})`);
      setPullOpen(false);
      setPullNote("");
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
          { label: "Workspace", route: "/home" },
          { label: "Components", route: "/components" },
        ]}
        currentTrailLabel={cmp.name}
        controlCode={cmp.code}
        title={cmp.name}
        badges={<StatusBadge label={cmp.status} />}
        facts={[
          { label: "Version", value: `v${cmp.version}` },
          { label: "Claimed controls", value: claims.length },
          { label: "Adopted", value: `${cmp.adopted_programs.length} programs` },
          ...(sourceProduct
            ? [{ label: "Extracted from", value: `${sourceProduct.code} · ${sourceProduct.name}` }]
            : []),
        ]}
        tabs={[
          { key: "overview", label: "Overview & adoption", count: cmp.adopted_programs.length },
          { key: "claims", label: "Claimed controls", count: claims.length },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {cmp.status === "Offer pending" && (
              <button
                type="button"
                disabled={busy}
                onClick={acceptOffer}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b9163] px-3 text-[12.5px] font-medium text-white hover:bg-[#087a53] cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Accept offer
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setTargetProgramId(activeProgramId || programs[0]?.program.id || "");
                setPullOpen(true);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              <Layers className="h-3.5 w-3.5" />
              Pull into program
            </button>
          </div>
        }
      />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <div className="space-y-4">
                <div className="rounded-xl border border-[#d5d9e2] bg-white p-5 space-y-3">
                  <h2 className="text-[14px] font-semibold text-[#1f2128]">Component overview</h2>
                  <p className="text-[13px] leading-relaxed text-[#4a4f5c]">
                    {cmp.description || "Reusable component in the workspace library."}
                  </p>
                  {sourceProduct && (
                    <div className="flex items-center justify-between rounded-lg bg-[#f5f7fa] px-3.5 py-2.5 text-xs">
                      <span className="text-[#5e6370]">Extracted from product</span>
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/products/${encodeURIComponent(sourceProduct.id)}`)
                        }
                        className="font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                      >
                        {sourceProduct.code} · {sourceProduct.name} →
                      </button>
                    </div>
                  )}
                  <div className="pt-2">
                    <div className="text-xs font-medium text-[#6e7380]">Adopting programs</div>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {cmp.adopted_programs.length === 0 ? (
                        <span className="text-xs text-[#6e7380]">No programs adopted yet.</span>
                      ) : (
                        cmp.adopted_programs.map((pid) => {
                          const match = programs.find(
                            (p) => p.program.id === pid || p.program.code === pid,
                          );
                          return (
                            <button
                              key={pid}
                              type="button"
                              onClick={() => {
                                if (match) {
                                  setActiveProgramId(match.program.id, match.program.code);
                                  navigate("/system", { programCode: match.program.code });
                                }
                              }}
                              className="rounded-lg border border-[#d5d9e2] bg-[#fafbfc] px-2.5 py-1 text-xs font-medium text-[#1f2128] hover:border-[#0b5cff] hover:text-[#0b5cff] cursor-pointer"
                            >
                              {match ? `${match.program.code} · ${match.program.name}` : pid}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
            {tab === "claims" && (
              <div className="overflow-hidden rounded-xl border border-[#d5d9e2] bg-white">
                <table className="w-full border-collapse text-left">
                  <thead className="bg-[#f7f8fa] border-b border-[#d5d9e2]">
                    <tr className="text-[12px] font-semibold text-[#555b69]">
                      <th className="h-9.5 px-4">Control</th>
                      <th className="h-9.5 px-3">Inherited standing</th>
                      <th className="h-9.5 px-4">Rationale</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e8ebf0]">
                    {claims.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-4 py-8 text-center text-xs text-[#6e7380]">
                          No claimed controls recorded on this component.
                        </td>
                      </tr>
                    ) : (
                      claims.map((cl) => (
                        <tr key={cl.control_code}>
                          <td className="px-4 py-2.5 whitespace-nowrap">
                            <span className="font-mono text-xs font-semibold text-[#0b5cff] mr-2">
                              {cl.control_code}
                            </span>
                            <span className="text-[13px] font-medium text-[#1f2128]">
                              {cl.control_title}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <StatusBadge label={cl.determination} />
                          </td>
                          <td className="px-4 py-2.5 text-xs text-[#5e6370]">{cl.rationale}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </>
        }
        aside={
          <DetailsCard
            title="Component details"
            rows={[
              { label: "Code", value: <span className="font-mono text-xs">{cmp.code}</span> },
              { label: "Kind", value: cmp.kind },
              { label: "Version", value: `v${cmp.version}` },
              { label: "Offered version", value: cmp.offered_version || "—" },
              { label: "Owner", value: cmp.owner },
              { label: "Status", value: <StatusBadge label={cmp.status} /> },
              { label: "Claimed controls", value: claims.length },
              { label: "Adopted count", value: cmp.adopted_programs.length },
            ]}
          />
        }
      />

      <Dialog
        open={pullOpen}
        onClose={() => setPullOpen(false)}
        title={`Pull ${cmp.code} into program`}
        footer={
          <>
            <button
              type="button"
              onClick={() => setPullOpen(false)}
              className="rounded-lg border border-[#d5d9e2] bg-white px-3.5 py-2 text-xs font-medium text-[#353a46] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="pull-cmp-form"
              disabled={busy || !targetProgramId}
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white disabled:opacity-50 cursor-pointer"
            >
              {busy ? "Pulling…" : "Pull & inherit controls"}
            </button>
          </>
        }
      >
        <form id="pull-cmp-form" onSubmit={handlePullIntoProgram} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#353a46]">Target program</label>
            <Select
              value={targetProgramId}
              onChange={setTargetProgramId}
              options={programs.map((p) => ({
                value: p.program.id,
                label: `${p.program.code} · ${p.program.name}`,
              }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#353a46]">Adoption mode</label>
            <Select
              value={pullDelta}
              onChange={(v) => setPullDelta(v as "Inherited" | "Modified here")}
              options={[
                { value: "Inherited", label: "Inherited (carry over assessed controls)" },
                {
                  value: "Modified here",
                  label: "Modified here (flag delta controls for assessment)",
                },
              ]}
            />
          </div>
          {pullDelta === "Modified here" && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#353a46]">
                Modification summary
              </label>
              <input
                value={pullNote}
                onChange={(e) => setPullNote(e.target.value)}
                placeholder="Describe customer-specific modifications"
                className="w-full rounded-lg border border-[#d5d9e2] px-3 py-2 text-sm"
              />
            </div>
          )}
        </form>
      </Dialog>
    </div>
  );
}

/* ==================== 3. SUPPLIER SHOW PAGE ==================== */

export function SupplierShowPage({ id }: { id: string }) {
  const { toast, bump } = useApp();
  const { bundle, loading, error } = useWorkspaceRecord<SupplierRecord>("supplier", id);
  const sup = bundle?.record ?? null;

  if (!bundle || !sup) {
    return (
      <WorkspaceRecordFallback
        loading={loading}
        error={error}
        backRoute="/suppliers"
        backLabel="Back to suppliers"
      />
    );
  }

  const saveSupplier = async (patch: Partial<SupplierRecord>, label = "Supplier updated") => {
    try {
      await api.updateSupplier(sup.id, patch);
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
          { label: "Workspace", route: "/home" },
          { label: "Suppliers", route: "/suppliers" },
        ]}
        currentTrailLabel={sup.name}
        controlCode={sup.code}
        title={sup.name}
        subtitle={`${sup.cmmc_level} · Contact ${sup.contact}`}
        badges={
          <>
            <StatusBadge label={sup.scrm_status} />
            <StatusBadge label={sup.risk_level} />
          </>
        }
        facts={[
          { label: "CMMC", value: sup.cmmc_level },
          { label: "800-171 Score", value: `${sup.nist_171_score} / 110` },
          { label: "Contact", value: sup.contact || "—" },
        ]}
      />

      <AsideLayout
        main={
          <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-[#1f2128]">SCRM review notes</h2>
              <span className="text-[12px] text-[#6e7380]">Click to edit · Auto-saves</span>
            </div>
            <EditableProse
              value={sup.notes}
              ariaLabel="SCRM review notes"
              rows={4}
              onSave={(next) => saveSupplier({ notes: next }, "Notes updated")}
            />
          </div>
        }
        aside={
          <DetailsCard
            title="Supplier details"
            rows={[
              { label: "Code", value: <span className="font-mono text-xs">{sup.code}</span> },
              { label: "CMMC", value: sup.cmmc_level },
              { label: "NIST 800-171", value: `${sup.nist_171_score} / 110` },
              {
                label: "SCRM status",
                value: (
                  <EditableSelect
                    value={sup.scrm_status}
                    ariaLabel="SCRM status"
                    options={[
                      { value: "Cleared", label: "Cleared" },
                      { value: "Monitoring", label: "Monitoring" },
                      { value: "Pending review", label: "Pending review" },
                      { value: "Restricted", label: "Restricted" },
                    ]}
                    renderValue={(sel) => <StatusBadge label={sel?.label || sup.scrm_status} />}
                    onSave={(next) => saveSupplier({ scrm_status: next }, "SCRM status updated")}
                  />
                ),
              },
              {
                label: "Risk level",
                value: (
                  <EditableSelect
                    value={sup.risk_level}
                    ariaLabel="Risk level"
                    options={[
                      { value: "Low", label: "Low" },
                      { value: "Moderate", label: "Moderate" },
                      { value: "High", label: "High" },
                    ]}
                    renderValue={(sel) => <StatusBadge label={sel?.label || sup.risk_level} />}
                    onSave={(next) => saveSupplier({ risk_level: next }, "Risk level updated")}
                  />
                ),
              },
              { label: "Contact", value: sup.contact },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== 4. FRAMEWORK SHOW PAGE ==================== */

export function FrameworkShowPage({ id }: { id: string }) {
  const { activeProgramId, activeProgram, toast, bump } = useApp();
  const { bundle, loading, error } = useWorkspaceRecord<FrameworkOverlay>("framework", id);
  const fw = bundle?.record ?? null;
  const [busy, setBusy] = useState(false);

  if (!bundle || !fw) {
    return (
      <WorkspaceRecordFallback
        loading={loading}
        error={error}
        backRoute="/frameworks"
        backLabel="Back to frameworks"
      />
    );
  }

  const applyToActive = async () => {
    if (!activeProgramId) return;
    setBusy(true);
    try {
      await api.applyFramework(fw.id, activeProgramId);
      toast(`Applied ${fw.name} to active program`);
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
          { label: "Workspace", route: "/home" },
          { label: "Frameworks & overlays", route: "/frameworks" },
        ]}
        currentTrailLabel={fw.name}
        controlCode={fw.code}
        title={fw.name}
        subtitle={`${fw.kind} · ${fw.control_count} controls`}
        badges={<StatusBadge label={fw.status} />}
        facts={[
          { label: "Kind", value: fw.kind },
          { label: "Controls", value: fw.control_count },
          { label: "Applied", value: `${fw.applied_programs.length} programs` },
        ]}
        actions={
          <button
            type="button"
            disabled={busy || !activeProgramId}
            onClick={applyToActive}
            className="h-9 rounded-lg bg-[#0b5cff] px-4 text-[13px] font-semibold text-white hover:bg-[#094ed6] cursor-pointer"
          >
            {busy ? "Applying…" : `Apply to ${activeProgram?.program.code || "active program"}`}
          </button>
        }
      />

      <AsideLayout
        main={
          <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
            <h2 className="text-[15px] font-semibold text-[#1f2128]">Framework description</h2>
            <p className="text-[13.5px] leading-relaxed text-[#4a4f5c]">
              {fw.description || "Control catalog / overlay baseline."}
            </p>
            <div>
              <div className="text-[12px] font-medium text-[#6e7380]">Applied programs</div>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {fw.applied_programs.length === 0 ? (
                  <span className="text-[13px] text-[#6e7380]">
                    Not applied to any program yet.
                  </span>
                ) : (
                  fw.applied_programs.map((p) => (
                    <span
                      key={p}
                      className="rounded-full bg-[#f4f5f7] px-3 py-1 text-[12px] font-semibold text-[#1f2128]"
                    >
                      {p}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        }
        aside={
          <DetailsCard
            title="Framework details"
            rows={[
              { label: "Code", value: <span className="font-mono text-xs">{fw.code}</span> },
              { label: "Kind", value: fw.kind },
              { label: "Controls", value: fw.control_count },
              { label: "Status", value: <StatusBadge label={fw.status} /> },
              { label: "Applied count", value: fw.applied_programs.length },
              { label: "Updated", value: fw.updated_at.slice(0, 10) },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== 5. TASK SHOW PAGE ==================== */

export function TaskShowPage({ id }: { id: string }) {
  const { users, toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useWorkspaceRecord<Task>("task", id);
  const task = bundle?.record ?? null;

  if (!bundle || !task) {
    return (
      <WorkspaceRecordFallback
        loading={loading}
        error={error}
        backRoute="/my-work"
        backLabel="Back to my work"
      />
    );
  }

  const saveTask = async (patch: Partial<Task>, label = "Task updated") => {
    try {
      await api.updateTask(task.id, patch);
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
          { label: "Workspace", route: "/home" },
          { label: "My work", route: "/my-work" },
        ]}
        currentTrailLabel={task.title}
        title={task.title}
        subtitle={`${task.kind} · Owner ${task.owner}`}
        badges={
          <>
            <StatusBadge label={task.priority} />
            <StatusBadge label={task.status} />
          </>
        }
        actions={
          <button
            type="button"
            onClick={async () => {
              await api.deleteTask(task.id);
              toast("Task deleted");
              bump();
              navigate("/my-work");
            }}
            className="h-9 rounded-lg border border-[#f5c2c0] bg-[#fff5f5] px-3.5 text-[12.5px] font-semibold text-[#d33b39] hover:bg-[#ffebeb] cursor-pointer"
          >
            Delete
          </button>
        }
        facts={[
          { label: "Kind", value: task.kind },
          { label: "Priority", value: task.priority },
          { label: "Owner", value: task.owner || "Unassigned" },
        ]}
      />

      <AsideLayout
        main={
          <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-semibold text-[#1f2128]">
                Task notes &amp; progress
              </h2>
              <span className="text-[12px] text-[#6e7380]">Click to edit · Auto-saves</span>
            </div>
            <EditableProse
              value={task.notes}
              ariaLabel="Task notes"
              rows={4}
              onSave={(next) => saveTask({ notes: next }, "Notes saved")}
            />
          </div>
        }
        aside={
          <DetailsCard
            title="Task details"
            rows={[
              { label: "Kind", value: task.kind },
              {
                label: "Priority",
                value: (
                  <EditableSelect
                    value={task.priority}
                    ariaLabel="Task priority"
                    options={[
                      { value: "Critical", label: "Critical" },
                      { value: "High", label: "High" },
                      { value: "Normal", label: "Normal" },
                    ]}
                    renderValue={(sel) => <StatusBadge label={sel?.label || task.priority} />}
                    onSave={(next) => saveTask({ priority: next }, "Priority updated")}
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={task.status}
                    ariaLabel="Task status"
                    options={[
                      { value: "Open", label: "Open" },
                      { value: "In progress", label: "In progress" },
                      { value: "Done", label: "Done" },
                    ]}
                    renderValue={(sel) => <StatusBadge label={sel?.label || task.status} />}
                    onSave={(next) => saveTask({ status: next }, "Status updated")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={task.owner}
                    ariaLabel="Task owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveTask({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Due date",
                value: (
                  <EditableDate
                    value={task.due_date}
                    ariaLabel="Task due date"
                    onSave={(next) => saveTask({ due_date: next }, "Due date updated")}
                  />
                ),
              },
              { label: "Program", value: bundle.program_code || "Workspace" },
            ]}
          />
        }
      />
    </div>
  );
}
