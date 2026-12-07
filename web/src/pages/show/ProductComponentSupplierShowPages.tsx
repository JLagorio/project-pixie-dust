import { useEffect, useState } from "react";
import { AlertCircle, ArrowUpRight, Boxes, CheckCircle2, Layers, PackagePlus, Plus, ShieldCheck } from "lucide-react";
import { api } from "@/api/client";
import { Dialog } from "@/components/primitives/Dialog";
import { EditableProse, EditableSelect } from "@/components/primitives/Editable";
import { AsideLayout, DetailsCard, RecordPageHeader } from "@/components/primitives/RecordLayout";
import { Select } from "@/components/primitives/Select";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { DonutSummaryCard, ProgressSummaryCard } from "@/components/primitives/Visualizations";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/context/AppContext";
import { RecordLoadShell, useRecordBundle } from "@/hooks/useRecordBundle";
import { PRODUCT_STATUSES, SUPPLIER_RISK_LEVELS } from "@/lib/vocabulary";
import type {
  ComponentRecord,
  ComponentWorkbenchResp,
  ProductAssessmentRecord,
  ProductRecord,
  ProductWorkbenchResp,
  SupplierRecord,
} from "@/types";
import { SectionCard, toOptions } from "./showShared";

/* ==================== PRODUCT SHOW PAGE ==================== */

export function ProductShowPage({ id }: { id: string }) {
  const { users, toast, bump, revision, navigate, setActiveProgramId } = useApp();
  const { bundle, loading, error } = useRecordBundle<ProductRecord>("product", id, false);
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
      <RecordLoadShell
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
            <Button type="button" variant="outline" size="sm" onClick={() => setAddPartOpen(true)}>
              <Plus className="h-3.5 w-3.5 text-muted-foreground" />
              Add part
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={publishing}
              onClick={handlePublishAssessment}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {publishing
                ? "Publishing…"
                : wb?.published
                  ? "Republish standing"
                  : "Publish assessment"}
            </Button>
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
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>Unable to load product workbench: {wbError}</AlertDescription>
        </Alert>
      )}

      {tab === "overview" && (
        <AsideLayout
          main={
            <div className="space-y-5">
              <div className="grid items-stretch gap-4 lg:grid-cols-12">
                <div className="flex flex-col lg:col-span-5 [&>*]:h-full">
                  <DonutSummaryCard
                    title="Product assessment"
                    centerValue={`${satPct}%`}
                    centerLabel="Satisfied"
                    segments={[
                      {
                        key: "Satisfied",
                        label: "Satisfied",
                        value: satCount,
                        color: "var(--chart-2)",
                      },
                      {
                        key: "Partially satisfied",
                        label: "Partially satisfied",
                        value: partSatCount,
                        color: "var(--chart-3)",
                      },
                      {
                        key: "Other than satisfied",
                        label: "Other than satisfied",
                        value: otsCount,
                        color: "var(--chart-4)",
                      },
                      ...(notAssessedCount > 0
                        ? [
                            {
                              key: "Not assessed",
                              label: "Not assessed",
                              value: notAssessedCount,
                              color: "var(--chart-5)",
                            },
                          ]
                        : []),
                    ]}
                  />
                </div>
                <div className="flex flex-col lg:col-span-7 [&>*]:h-full">
                  <ProgressSummaryCard
                    title="Reuse readiness"
                    headline={`${satCount} controls`}
                    subtitle="Pre-assessed controls ready for program inheritance"
                    segments={[
                      { pct: satPct, color: "var(--chart-2)" },
                      {
                        pct: assessments.length
                          ? Math.round((partSatCount / assessments.length) * 100)
                          : 0,
                        color: "var(--chart-3)",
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
                        barColor: "var(--chart-1)",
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

              <SectionCard title="Product specification">
                <EditableProse
                  value={prod.description}
                  ariaLabel="Product description"
                  rows={4}
                  onSave={(next) => saveProduct({ description: next }, "Description updated")}
                />
              </SectionCard>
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
                      options={toOptions(PRODUCT_STATUSES)}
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

      {tab === "parts" &&
        (() => {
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
                  <h2 className="text-[14px] font-semibold text-foreground">
                    Architecture parts ({filtered.length})
                  </h2>
                  {wb && wb.configs.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pl-1">
                      <Button
                        type="button"
                        size="xs"
                        variant={cfgFilter === "ALL" ? "default" : "outline"}
                        onClick={() => setCfgFilter("ALL")}
                      >
                        All configurations
                      </Button>
                      {wb.configs.map(([cc, cn]) => (
                        <Button
                          key={cc}
                          type="button"
                          size="xs"
                          variant={cfgFilter === cc ? "default" : "outline"}
                          onClick={() => setCfgFilter(cc)}
                        >
                          {cc} · {cn}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAddPartOpen(true)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add part
                </Button>
              </div>

              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <Table className="min-w-[680px]">
                  <TableHeader className="bg-muted/60">
                    <TableRow>
                      <TableHead className="px-4">Part</TableHead>
                      <TableHead className="px-3">Kind</TableHead>
                      <TableHead className="px-3">Configs</TableHead>
                      <TableHead className="px-3">Claimed controls</TableHead>
                      <TableHead className="px-4 text-right">Component Library</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {orderedRows.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="px-4 py-8 text-center text-xs text-muted-foreground">
                          No architecture parts defined yet. Add a part to extract reusable components.
                        </TableCell>
                      </TableRow>
                    ) : (
                      orderedRows.map(({ el, depth }) => {
                        const extracted = Boolean(el.extracted_component_id);
                        const isSubsystem = el.kind.toLowerCase() === "subsystem";
                        const previewCtls = el.claimed_controls.slice(0, 6);
                        const extraCtls = el.claimed_controls.length - previewCtls.length;
                        return (
                          <TableRow key={el.id} className={isSubsystem ? "bg-muted/30" : undefined}>
                            <TableCell
                              className="py-3 pr-4 align-top whitespace-normal"
                              style={{ paddingLeft: `${16 + depth * 22}px` }}
                            >
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-xs font-semibold text-primary">
                                  {el.code}
                                </span>
                                <span
                                  className={`text-[13px] text-foreground ${
                                    isSubsystem ? "font-semibold" : "font-medium"
                                  }`}
                                >
                                  {el.name}
                                </span>
                              </div>
                              {el.description && (
                                <div className="mt-0.5 text-xs text-muted-foreground">
                                  {el.description}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="px-3 py-3 align-top text-xs text-muted-foreground">
                              {el.kind}
                            </TableCell>
                            <TableCell className="px-3 py-3 align-top font-mono text-[11.5px] text-muted-foreground">
                              {el.configs.length > 0 ? el.configs.join(", ") : "All"}
                            </TableCell>
                            <TableCell className="px-3 py-3 align-top whitespace-normal">
                              {el.claimed_controls.length === 0 ? (
                                <span className="text-xs text-muted-foreground">—</span>
                              ) : (
                                <div className="flex flex-wrap items-center gap-1">
                                  {previewCtls.map((cc) => (
                                    <Badge key={cc} variant="secondary" className="font-mono text-[11px]">
                                      {cc}
                                    </Badge>
                                  ))}
                                  {extraCtls > 0 && (
                                    <Badge
                                      variant="secondary"
                                      className="bg-primary-soft font-mono text-[11px] text-primary"
                                    >
                                      +{extraCtls} more
                                    </Badge>
                                  )}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="px-4 py-3 align-top text-right">
                              {isSubsystem ? (
                                <span className="text-xs text-muted-foreground">Grouping</span>
                              ) : extracted ? (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  className="border-success-border bg-success-soft text-success hover:bg-success-soft/80"
                                  onClick={() =>
                                    navigate(
                                      `/components/${encodeURIComponent(el.extracted_component_id)}`,
                                    )
                                  }
                                >
                                  <Boxes className="h-3.5 w-3.5" />
                                  In library
                                  {el.library_pin_version ? ` · v${el.library_pin_version}` : ""}
                                  <ArrowUpRight className="h-3 w-3" />
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  disabled={extractingId === el.id}
                                  className="border-info-border bg-primary-soft text-primary hover:bg-primary-soft/80"
                                  onClick={() => void handleExtractPart(el.id)}
                                >
                                  <PackagePlus className="h-3.5 w-3.5" />
                                  {extractingId === el.id ? "Extracting…" : "Extract component"}
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          );
        })()}

      {tab === "assessment" &&
        (() => {
          const filteredAsmt = assessments.filter((a) => {
            if (asmtFilter !== "ALL" && a.determination !== asmtFilter) return false;
            if (asmtQuery.trim()) {
              const q = asmtQuery.trim().toLowerCase();
              return `${a.control_code} ${a.control_title} ${a.rationale}`
                .toLowerCase()
                .includes(q);
            }
            return true;
          });

          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="text"
                    value={asmtQuery}
                    onChange={(e) => setAsmtQuery(e.target.value)}
                    placeholder="Search controls…"
                    className="h-8 w-52 text-xs"
                  />
                  {(
                    ["ALL", "Satisfied", "Partially satisfied", "Other than satisfied"] as const
                  ).map((f) => (
                    <Button
                      key={f}
                      type="button"
                      size="sm"
                      variant={asmtFilter === f ? "default" : "outline"}
                      className="h-8 text-xs"
                      onClick={() => setAsmtFilter(f)}
                    >
                      {f === "ALL" ? `All (${assessments.length})` : f}
                    </Button>
                  ))}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => setNewCtlOpen(true)}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Assess control
                </Button>
              </div>

              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <Table className="min-w-[680px]">
                  <TableHeader className="bg-muted/60">
                    <TableRow>
                      <TableHead className="px-4">Control</TableHead>
                      <TableHead className="px-3">Determination</TableHead>
                      <TableHead className="px-3">Rationale &amp; evidence</TableHead>
                      <TableHead className="px-4 text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredAsmt.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="px-4 py-2.5 align-top">
                          <span className="mr-2 font-mono text-xs font-semibold text-primary">
                            {a.control_code}
                          </span>
                          <span className="text-[13px] font-medium text-foreground">
                            {a.control_title}
                          </span>
                        </TableCell>
                        <TableCell className="px-3 py-2.5 align-top">
                          <StatusBadge label={a.determination} />
                        </TableCell>
                        <TableCell className="px-3 py-2.5 align-top whitespace-normal text-xs text-muted-foreground">
                          <div className="text-foreground">{a.rationale || "—"}</div>
                          {a.evidence_summary && (
                            <div className="mt-0.5 text-[11px] text-muted-foreground">
                              Evidence: {a.evidence_summary}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="px-4 py-2.5 align-top text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              setAssessModal(a);
                              setAssessDet(a.determination);
                              setAssessRat(a.rationale);
                              setAssessEv(a.evidence_summary);
                            }}
                          >
                            Record
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          );
        })()}

      {tab === "adopters" && (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <Table>
            <TableHeader className="bg-muted/60">
              <TableRow>
                <TableHead className="px-4">Program</TableHead>
                <TableHead className="px-3">Delta standing</TableHead>
                <TableHead className="px-3 text-right">Claimed controls</TableHead>
                <TableHead className="px-4 text-right">Adopted</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {adoptingPrograms.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={4} className="px-4 py-8 text-center text-xs text-muted-foreground">
                    No programs have adopted this product yet. Pull it in via New Program setup.
                  </TableCell>
                </TableRow>
              ) : (
                adoptingPrograms.map((p) => (
                  <TableRow
                    key={p.program_id}
                    onClick={() => {
                      setActiveProgramId(p.program_id, p.program_code);
                      navigate("/system", { programCode: p.program_code });
                    }}
                    className="cursor-pointer"
                  >
                    <TableCell className="px-4 py-3 text-[13px] font-medium text-foreground">
                      <span className="mr-2 font-mono text-xs font-semibold text-primary">
                        {p.program_code}
                      </span>
                      {p.program_name}
                    </TableCell>
                    <TableCell className="px-3 py-3">
                      <StatusBadge label={p.delta_status} />
                    </TableCell>
                    <TableCell className="px-3 py-3 text-right num text-xs font-medium text-foreground">
                      {p.claimed_count}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right num text-xs text-muted-foreground">
                      {p.adopted_at.slice(0, 10)}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Add Part Modal */}
      <Dialog
        open={addPartOpen}
        onClose={() => setAddPartOpen(false)}
        title="Add architecture part"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setAddPartOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-product-part-form" size="sm">
              Add part
            </Button>
          </>
        }
      >
        <form id="add-product-part-form" onSubmit={handleAddPart} className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="part-code" className="text-xs text-muted-foreground">
                Part code *
              </Label>
              <Input
                id="part-code"
                required
                value={partCode}
                onChange={(e) => setPartCode(e.target.value)}
                placeholder="e.g. X800-NAV"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="part-kind" className="text-xs text-muted-foreground">
                Kind
              </Label>
              <Input
                id="part-kind"
                value={partKind}
                onChange={(e) => setPartKind(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="part-name" className="text-xs text-muted-foreground">
              Name *
            </Label>
            <Input
              id="part-name"
              required
              value={partName}
              onChange={(e) => setPartName(e.target.value)}
              placeholder="e.g. Anti-Spoof Navigation Module"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="part-ctls" className="text-xs text-muted-foreground">
              Claimed NIST controls
            </Label>
            <Input
              id="part-ctls"
              value={partCtls}
              onChange={(e) => setPartCtls(e.target.value)}
              placeholder="AC-3, CM-7, SC-8"
              className="font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="part-desc" className="text-xs text-muted-foreground">
              Description
            </Label>
            <Textarea
              id="part-desc"
              rows={2}
              value={partDesc}
              onChange={(e) => setPartDesc(e.target.value)}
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
            <Button type="button" variant="outline" size="sm" onClick={() => setAssessModal(null)}>
              Cancel
            </Button>
            <Button type="submit" form="record-prod-asmt-form" size="sm">
              Save determination
            </Button>
          </>
        }
      >
        <form id="record-prod-asmt-form" onSubmit={handleSaveAssessment} className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Determination</Label>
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
          <div className="space-y-1.5">
            <Label htmlFor="assess-rat" className="text-xs text-muted-foreground">
              Rationale
            </Label>
            <Textarea
              id="assess-rat"
              rows={3}
              value={assessRat}
              onChange={(e) => setAssessRat(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="assess-ev" className="text-xs text-muted-foreground">
              Supporting evidence
            </Label>
            <Input
              id="assess-ev"
              value={assessEv}
              onChange={(e) => setAssessEv(e.target.value)}
              placeholder="e.g. FIPS 140-3 cert, STIG scan, formal separation proof"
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
            <Button type="button" variant="outline" size="sm" onClick={() => setNewCtlOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="add-prod-ctl-form" size="sm">
              Save determination
            </Button>
          </>
        }
      >
        <form id="add-prod-ctl-form" onSubmit={handleAddControlAssessment} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="new-ctl-code" className="text-xs text-muted-foreground">
              Control code *
            </Label>
            <Input
              id="new-ctl-code"
              required
              value={newCtlCode}
              onChange={(e) => setNewCtlCode(e.target.value)}
              placeholder="e.g. AC-17, IA-5"
              className="font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Determination</Label>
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
          <div className="space-y-1.5">
            <Label htmlFor="new-ctl-rat" className="text-xs text-muted-foreground">
              Rationale
            </Label>
            <Textarea
              id="new-ctl-rat"
              rows={2}
              value={newCtlRat}
              onChange={(e) => setNewCtlRat(e.target.value)}
            />
          </div>
        </form>
      </Dialog>
    </div>
  );
}

/* ==================== SHARED COMPONENT SHOW PAGE ==================== */

export function ComponentShowPage({ id }: { id: string }) {
  const { activeProgramId, programs, toast, bump, revision, navigate, setActiveProgramId } =
    useApp();
  const { bundle, loading, error } = useRecordBundle<ComponentRecord>("component", id, false);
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
      <RecordLoadShell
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
              <Button
                type="button"
                size="sm"
                disabled={busy}
                className="bg-success text-success-foreground hover:bg-success/90"
                onClick={acceptOffer}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Accept offer
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setTargetProgramId(activeProgramId || programs[0]?.program.id || "");
                setPullOpen(true);
              }}
            >
              <Layers className="h-3.5 w-3.5" />
              Pull into program
            </Button>
          </div>
        }
      />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <SectionCard title="Component overview">
                <p className="text-[13px] leading-relaxed text-muted-foreground">
                  {cmp.description || "Reusable component in the workspace library."}
                </p>
                {sourceProduct && (
                  <div className="flex items-center justify-between rounded-lg bg-muted/60 px-3.5 py-2.5 text-xs">
                    <span className="text-muted-foreground">Extracted from product</span>
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      onClick={() =>
                        navigate(`/products/${encodeURIComponent(sourceProduct.id)}`)
                      }
                    >
                      {sourceProduct.code} · {sourceProduct.name} →
                    </Button>
                  </div>
                )}
                <div className="pt-2">
                  <div className="text-xs font-medium text-muted-foreground">Adopting programs</div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {cmp.adopted_programs.length === 0 ? (
                      <span className="text-xs text-muted-foreground">No programs adopted yet.</span>
                    ) : (
                      cmp.adopted_programs.map((pid) => {
                        const match = programs.find(
                          (p) => p.program.id === pid || p.program.code === pid,
                        );
                        return (
                          <Button
                            key={pid}
                            type="button"
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              if (match) {
                                setActiveProgramId(match.program.id, match.program.code);
                                navigate("/system", { programCode: match.program.code });
                              }
                            }}
                          >
                            {match ? `${match.program.code} · ${match.program.name}` : pid}
                          </Button>
                        );
                      })
                    )}
                  </div>
                </div>
              </SectionCard>
            )}
            {tab === "claims" && (
              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <Table>
                  <TableHeader className="bg-muted/60">
                    <TableRow>
                      <TableHead className="px-4">Control</TableHead>
                      <TableHead className="px-3">Inherited standing</TableHead>
                      <TableHead className="px-4">Rationale</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {claims.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={3} className="px-4 py-8 text-center text-xs text-muted-foreground">
                          No claimed controls recorded on this component.
                        </TableCell>
                      </TableRow>
                    ) : (
                      claims.map((cl) => (
                        <TableRow key={cl.control_code}>
                          <TableCell className="px-4 py-2.5">
                            <span className="mr-2 font-mono text-xs font-semibold text-primary">
                              {cl.control_code}
                            </span>
                            <span className="text-[13px] font-medium text-foreground">
                              {cl.control_title}
                            </span>
                          </TableCell>
                          <TableCell className="px-3 py-2.5">
                            <StatusBadge label={cl.determination} />
                          </TableCell>
                          <TableCell className="px-4 py-2.5 whitespace-normal text-xs text-muted-foreground">
                            {cl.rationale}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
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
            <Button type="button" variant="outline" size="sm" onClick={() => setPullOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="pull-cmp-form"
              size="sm"
              disabled={busy || !targetProgramId}
            >
              {busy ? "Pulling…" : "Pull & inherit controls"}
            </Button>
          </>
        }
      >
        <form id="pull-cmp-form" onSubmit={handlePullIntoProgram} className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Target program</Label>
            <Select
              value={targetProgramId}
              onChange={setTargetProgramId}
              options={programs.map((p) => ({
                value: p.program.id,
                label: `${p.program.code} · ${p.program.name}`,
              }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Adoption mode</Label>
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
            <div className="space-y-1.5">
              <Label htmlFor="pull-mod-note" className="text-xs text-muted-foreground">
                Modification summary
              </Label>
              <Input
                id="pull-mod-note"
                value={pullNote}
                onChange={(e) => setPullNote(e.target.value)}
                placeholder="Describe customer-specific modifications"
              />
            </div>
          )}
        </form>
      </Dialog>
    </div>
  );
}

/* ==================== SUPPLIER SHOW PAGE ==================== */

export function SupplierShowPage({ id }: { id: string }) {
  const { toast, bump } = useApp();
  const { bundle, loading, error } = useRecordBundle<SupplierRecord>("supplier", id, false);
  const sup = bundle?.record ?? null;

  if (!bundle || !sup) {
    return (
      <RecordLoadShell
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
          <SectionCard title="SCRM review notes" hint="Click to edit · Auto-saves">
            <EditableProse
              value={sup.notes}
              ariaLabel="SCRM review notes"
              rows={4}
              onSave={(next) => saveSupplier({ notes: next }, "Notes updated")}
            />
          </SectionCard>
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
                    options={toOptions(SUPPLIER_RISK_LEVELS)}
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
