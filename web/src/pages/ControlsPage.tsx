import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Plus, ShieldAlert, SlidersHorizontal, X } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { DataTable, type ColumnDef, type FilterDef } from "../components/primitives/DataTable";
import { Dialog } from "../components/primitives/Dialog";
import { LineTabs } from "../components/primitives/LineTabs";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import {
  DonutSummaryCard,
  OwnerCell,
  ProgressSummaryCard,
} from "../components/primitives/Visualizations";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  compareControlCodes,
  CONTROL_ASMT_STATUSES,
  CONTROL_IMPL_STATUSES,
  CONTROL_RESPONSIBILITIES,
  formatProfileMeta,
  toSelectOptions,
} from "../lib/vocabulary";
import type {
  ApplyLayersResp,
  Control,
  ControlsSummary,
  RefControlSummary,
  RefProfile,
  RefResiliencyTechnique,
} from "../types";

export function ControlsPage({
  initialTab = "register",
}: {
  initialTab?: "register" | "sctm" | "resiliency";
}) {
  const {
    activeProgramId,
    activeProgram,
    users,
    toast,
    bump,
    revision,
    navigate,
    searchParams,
    setSearchParams,
  } = useApp();

  const queryTab = searchParams.get("tab");
  const tab: "register" | "matrix" | "resiliency" =
    queryTab === "resiliency" || initialTab === "resiliency"
      ? "resiliency"
      : queryTab === "matrix"
        ? "matrix"
        : "register";

  const [controls, setControls] = useState<Control[]>([]);
  const [summary, setSummary] = useState<ControlsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [resiliencyTechs, setResiliencyTechs] = useState<RefResiliencyTechnique[]>([]);
  const [profiles, setProfiles] = useState<RefProfile[]>([]);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);

  // Register controls
  const [selectedResTech, setSelectedResTech] = useState<string>("");
  const [showTailoredOut, setShowTailoredOut] = useState(false);
  const [groupBy, setGroupBy] = useState<"none" | "family" | "responsibility" | "impl">("none");
  const [tableFilterValues, setTableFilterValues] = useState<Record<string, string>>({});

  // Edit Baseline Stack Modal
  const [layersOpen, setLayersOpen] = useState(false);
  const [pickedProfiles, setPickedProfiles] = useState<string[]>([]);
  const [pruneOnApply, setPruneOnApply] = useState(false);
  const [layerDiff, setLayerDiff] = useState<ApplyLayersResp | null>(null);
  const [applyingLayers, setApplyingLayers] = useState(false);

  // Tailor Control From Catalog Modal
  const [tailorOpen, setTailorOpen] = useState(false);
  const [catQuery, setCatQuery] = useState("");
  const [catResults, setCatResults] = useState<RefControlSummary[]>([]);
  const [pickedCode, setPickedCode] = useState("");
  const [tailorReason, setTailorReason] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void Promise.all([
      api.listControls(activeProgramId),
      api.getControlsSummary(activeProgramId),
    ])
      .then(([ctls, sum]) => {
        if (cancelled) return;
        setControls([...ctls].sort((a, b) => compareControlCodes(a.code, b.code)));
        setSummary(sum);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load controls");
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
    let cancelled = false;
    void Promise.all([api.listReferenceResiliency(), api.listReferenceProfiles()])
      .then(([res, prof]) => {
        if (cancelled) return;
        setResiliencyTechs(res);
        setProfiles(prof);
      })
      .catch((err) => {
        if (!cancelled) {
          toast(
            err instanceof Error ? err.message : "Failed to load reference profiles",
            "error",
          );
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!tailorOpen) return;
    let cancelled = false;
    void api
      .listReferenceControls({ q: catQuery.trim() || undefined })
      .then((rows) => {
        if (!cancelled) setCatResults(rows.slice(0, 60));
      })
      .catch((err) => {
        if (!cancelled) {
          toast(err instanceof Error ? err.message : "Failed to search control catalog", "error");
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tailorOpen, catQuery]);

  const sortedProfiles = useMemo(
    () =>
      [...profiles].sort((a, b) => formatProfileMeta(a).order - formatProfileMeta(b).order),
    [profiles],
  );
  const impactBaselines = useMemo(
    () => sortedProfiles.filter((p) => formatProfileMeta(p).group === "baseline"),
    [sortedProfiles],
  );
  const overlayProfiles = useMemo(
    () => sortedProfiles.filter((p) => formatProfileMeta(p).group === "overlay"),
    [sortedProfiles],
  );
  const baselineIds = useMemo(
    () => new Set(impactBaselines.map((p) => p.id)),
    [impactBaselines],
  );

  const openLayersModal = async () => {
    const curIds = (summary?.baseline_layers || []).map((l) => l.profile_id);
    const seedIds = curIds.length > 0 ? curIds : ["nist-high"];
    setPickedProfiles(seedIds);
    setLayersOpen(true);
    try {
      const diff = await api.applyBaselineLayers(activeProgramId, {
        profile_ids: seedIds,
        dry_run: true,
        prune: pruneOnApply,
      });
      setLayerDiff(diff);
    } catch {
      setLayerDiff(null);
    }
  };

  const refreshLayerDiff = async (nextIds: string[], prune: boolean) => {
    setPickedProfiles(nextIds);
    if (nextIds.length === 0) {
      setLayerDiff(null);
      return;
    }
    try {
      const diff = await api.applyBaselineLayers(activeProgramId, {
        profile_ids: nextIds,
        dry_run: true,
        prune,
      });
      setLayerDiff(diff);
    } catch {
      setLayerDiff(null);
    }
  };

  const selectImpactBaseline = (id: string) => {
    const overlaysOnly = pickedProfiles.filter((pid) => !baselineIds.has(pid));
    void refreshLayerDiff([id, ...overlaysOnly], pruneOnApply);
  };

  const toggleOverlay = (id: string, checked: boolean) => {
    const next = checked ? [...pickedProfiles, id] : pickedProfiles.filter((x) => x !== id);
    void refreshLayerDiff(next, pruneOnApply);
  };

  const families = useMemo(
    () => Array.from(new Set(controls.map((c) => c.family))).sort(),
    [controls],
  );

  const resTechControlSet = useMemo(() => {
    if (!selectedResTech) return null;
    const found = resiliencyTechs.find((t) => t.code === selectedResTech);
    if (!found) return null;
    return new Set(found.links.map((l) => l.control_code.toUpperCase()));
  }, [selectedResTech, resiliencyTechs]);

  const activeResTechTitle = useMemo(
    () => resiliencyTechs.find((t) => t.code === selectedResTech)?.title || selectedResTech,
    [selectedResTech, resiliencyTechs],
  );

  const filteredControls = useMemo(() => {
    return controls.filter((c) => {
      if (!showTailoredOut && c.baseline_status.toLowerCase() === "tailored out") {
        return false;
      }
      if (resTechControlSet && !resTechControlSet.has(c.code.toUpperCase())) {
        return false;
      }
      return true;
    });
  }, [controls, showTailoredOut, resTechControlSet]);

  const hasBaselineVariance = useMemo(
    () => filteredControls.some((c) => c.baseline_status !== "In baseline"),
    [filteredControls],
  );

  const groupedEntries = useMemo(() => {
    if (groupBy === "none") return null;
    const map = new Map<string, Control[]>();
    for (const c of filteredControls) {
      const key =
        groupBy === "family"
          ? c.family
          : groupBy === "responsibility"
            ? c.responsibility
            : c.implementation_status;
      const arr = map.get(key) || [];
      arr.push(c);
      map.set(key, arr);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredControls, groupBy]);

  const matrixSystems = useMemo(() => {
    const cov = summary?.component_coverage || [];
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const row of cov) {
      if (!map.has(row.system_id)) {
        map.set(row.system_id, {
          id: row.system_id,
          code: row.system_code,
          name: row.system_name,
        });
      }
    }
    return Array.from(map.values());
  }, [summary]);

  const matrixFamilies = useMemo(() => {
    const cov = summary?.component_coverage || [];
    return Array.from(new Set(cov.map((c) => c.family))).sort();
  }, [summary]);

  const columns = useMemo<ColumnDef<Control>[]>(() => {
    const baseCols: ColumnDef<Control>[] = [
      {
        key: "code",
        header: "Control",
        sortValue: (c) => c.code,
        csvValue: (c) => `${c.code} ${c.title}`,
        className: "max-w-[265px]",
        render: (c) => (
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="shrink-0 whitespace-nowrap font-mono text-[12.5px] font-semibold text-primary">
              {c.code}
            </span>
            <span className="truncate font-medium text-foreground">{c.title}</span>
          </div>
        ),
      },
      {
        key: "family",
        header: "Family",
        nowrap: true,
        sortValue: (c) => c.family,
        className: "max-w-[165px]",
        render: (c) => (
          <span className="whitespace-nowrap text-[12.5px] text-muted-foreground">
            {c.family}
          </span>
        ),
      },
    ];

    if (hasBaselineVariance) {
      baseCols.push({
        key: "baseline",
        header: "Baseline",
        nowrap: true,
        sortValue: (c) => c.baseline_status,
        render: (c) =>
          c.baseline_status === "In baseline" ? (
            <span className="whitespace-nowrap text-[12.5px] text-muted-foreground">
              In baseline
            </span>
          ) : (
            <StatusBadge label={c.baseline_status} />
          ),
      });
    }

    baseCols.push(
      {
        key: "impl",
        header: "Implementation",
        nowrap: true,
        sortValue: (c) => c.implementation_status,
        render: (c) => <StatusBadge label={c.implementation_status} variant="dot" />,
      },
      {
        key: "asmt",
        header: "Assessment",
        nowrap: true,
        sortValue: (c) => c.assessment_status,
        render: (c) => <StatusBadge label={c.assessment_status} />,
      },
      {
        key: "resp",
        header: "Responsibility",
        nowrap: true,
        sortValue: (c) => c.responsibility,
        render: (c) => (
          <span className="whitespace-nowrap text-[12.5px] text-muted-foreground">
            {c.responsibility}
          </span>
        ),
      },
      {
        key: "owner",
        header: "Owner",
        nowrap: true,
        sortValue: (c) => c.owner,
        render: (c) => <OwnerCell name={c.owner} />,
      },
    );

    return baseCols;
  }, [hasBaselineVariance]);

  const tableFilters = useMemo<FilterDef<Control>[]>(
    () => [
      {
        key: "family",
        label: "Family",
        options: families.map((f) => ({ value: f, label: f })),
        match: (c, v) => c.family === v,
      },
      {
        key: "impl",
        label: "Implementation",
        options: toSelectOptions(CONTROL_IMPL_STATUSES),
        match: (c, v) => c.implementation_status === v,
      },
      {
        key: "asmt",
        label: "Assessment",
        options: toSelectOptions(CONTROL_ASMT_STATUSES),
        match: (c, v) => c.assessment_status === v,
      },
      {
        key: "resp",
        label: "Responsibility",
        options: toSelectOptions(CONTROL_RESPONSIBILITIES),
        match: (c, v) => c.responsibility === v,
      },
    ],
    [families],
  );

  const activeControls = summary ? summary.in_baseline + summary.tailored_in : controls.length;
  const implCount =
    summary?.implemented ??
    filteredControls.filter((c) => c.implementation_status === "Implemented").length;
  const partialImplCount = filteredControls.filter(
    (c) => c.implementation_status === "Partially implemented",
  ).length;
  const plannedImplCount = filteredControls.filter(
    (c) => c.implementation_status === "Planned",
  ).length;
  const satCount =
    summary?.satisfied ??
    filteredControls.filter((c) => c.assessment_status === "Satisfied").length;
  const partialSatCount = filteredControls.filter(
    (c) => c.assessment_status === "Partially satisfied",
  ).length;
  const otsCount =
    summary?.other_than_satisfied ??
    filteredControls.filter((c) => c.assessment_status === "Other than satisfied").length;
  const notAssessedCount = Math.max(
    0,
    filteredControls.length - satCount - partialSatCount - otsCount,
  );
  const implPct = activeControls ? Math.round((implCount / activeControls) * 100) : 0;
  const partialImplPct = activeControls ? Math.round((partialImplCount / activeControls) * 100) : 0;
  const plannedImplPct = activeControls ? Math.round((plannedImplCount / activeControls) * 100) : 0;
  const satPct = activeControls ? Math.round((satCount / activeControls) * 100) : 0;
  const layers = summary?.baseline_layers || [];
  const layerSummaryText = useMemo(() => {
    if (layers.length === 0) {
      return `NIST 800-53 ${activeProgram?.program.confidentiality || "Moderate"}`;
    }
    const baseLayer = layers.find((l) => /^nist-(low|moderate|high)$/i.test(l.profile_id));
    const overlayCount = baseLayer ? layers.length - 1 : layers.length;
    if (baseLayer) {
      const baseName = formatProfileMeta({ id: baseLayer.profile_id, name: baseLayer.name })
        .shortName;
      return overlayCount > 0
        ? `${baseName} + ${overlayCount} overlay${overlayCount === 1 ? "" : "s"}`
        : baseName;
    }
    return layers
      .map((l) => formatProfileMeta({ id: l.profile_id, name: l.name }).shortName)
      .join(" + ");
  }, [layers, activeProgram?.program.confidentiality]);

  const layerSummaryTitle = useMemo(
    () =>
      layers
        .map((l) => formatProfileMeta({ id: l.profile_id, name: l.name }).shortName)
        .join(" + "),
    [layers],
  );

  const toggleAssessmentFilter = (val: string) => {
    setTableFilterValues((prev) => ({
      ...prev,
      asmt: prev.asmt === val ? "" : val,
    }));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Controls</h1>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openLayersModal}
            title={layerSummaryTitle || undefined}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Baseline &amp; overlays
          </Button>
          <Button type="button" size="sm" onClick={() => setTailorOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Tailor control
          </Button>
        </div>
      </div>

      <LineTabs
        ariaLabel="Controls views"
        tabs={[
          { id: "register", label: "Register", count: filteredControls.length },
          { id: "sctm", label: "SCTM workbook" },
          { id: "matrix", label: "Coverage matrix" },
          { id: "resiliency", label: "Cyber resiliency" },
        ]}
        active={tab}
        onChange={(next) => {
          if (next === "sctm") {
            navigate("/sctm");
          } else {
            setSearchParams((prev) => {
              prev.set("tab", next);
            });
          }
        }}
        right={
          tab === "register" && (selectedResTech || groupBy !== "none") ? (
            <>
              {selectedResTech && (
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => setSelectedResTech("")}
                  className="bg-info-soft text-primary hover:bg-info-soft/80"
                >
                  <span>800-160v2: {activeResTechTitle}</span>
                  <X className="h-3 w-3" />
                </Button>
              )}
              {groupBy !== "none" && (
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => setGroupBy("none")}
                  className="bg-info-soft text-primary hover:bg-info-soft/80"
                >
                  <span>
                    Grouped by{" "}
                    {groupBy === "family"
                      ? "Family"
                      : groupBy === "responsibility"
                        ? "Responsibility"
                        : "Implementation"}
                  </span>
                  <X className="h-3 w-3" />
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load controls</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {tab === "register" && (
        loading && controls.length === 0 ? (
          <div className="grid gap-4 lg:grid-cols-12">
            <Skeleton className="h-44 rounded-xl lg:col-span-5" />
            <Skeleton className="h-44 rounded-xl lg:col-span-7" />
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <DonutSummaryCard
                title="Assessment"
                centerValue={`${satPct}%`}
                centerLabel="Satisfied"
                activeKey={tableFilterValues.asmt || null}
                onSelect={toggleAssessmentFilter}
                segments={[
                  {
                    key: "Satisfied",
                    label: "Satisfied",
                    value: satCount,
                    color: "var(--success)",
                  },
                  {
                    key: "Partially satisfied",
                    label: "Partially satisfied",
                    value: partialSatCount,
                    color: "var(--warning)",
                  },
                  {
                    key: "Other than satisfied",
                    label: "Other than satisfied",
                    value: otsCount,
                    color: "var(--danger)",
                  },
                  ...(notAssessedCount > 0
                    ? [
                        {
                          key: "Not assessed",
                          label: "Not assessed",
                          value: notAssessedCount,
                          color: "var(--muted-foreground)",
                        },
                      ]
                    : []),
                ]}
              />
            </div>
            <div className="lg:col-span-7">
              <ProgressSummaryCard
                title="Implementation & baseline"
                headline={`${implPct}%`}
                subtitle={`${implCount} of ${activeControls} controls implemented`}
                segments={[
                  { pct: implPct, color: "var(--success)" },
                  { pct: partialImplPct, color: "var(--warning)" },
                  { pct: plannedImplPct, color: "var(--primary)" },
                ]}
                footerLeft={`${implCount} implemented`}
                footerRight={`${activeControls} total`}
                insetMetrics={[
                  {
                    label: "Assessed satisfied",
                    fraction: `${satCount}/${activeControls}`,
                    pct: satPct,
                    barColor: "var(--success)",
                  },
                  {
                    label: "Baseline stack",
                    fraction: `${layers.length || 1} ${layers.length === 1 ? "layer" : "layers"}`,
                    detail: layerSummaryText,
                    onClick: openLayersModal,
                  },
                ]}
              />
            </div>
          </div>
        )
      )}

      {tab === "register" && !groupedEntries && (
        <DataTable
          loading={loading}
          rows={filteredControls}
          rowKey={(c) => c.id}
          columns={columns}
          storageKey={`controls-${activeProgramId}`}
          searchPlaceholder="Search controls…"
          searchText={(c) => `${c.code} ${c.title} ${c.family} ${c.owner} ${c.narrative}`}
          exportName={`${activeProgram?.program.code || "program"}-controls`}
          externalFilters={tableFilterValues}
          onFilterValuesChange={setTableFilterValues}
          extraExports={[
            {
              label: "Full SCTM (CSV)",
              href: api.exportProgramCsvUrl(activeProgramId, "sctm"),
            },
          ]}
          displayExtra={
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-muted-foreground">Group by</span>
                <div className="w-32">
                  <Select
                    variant="compact"
                    ariaLabel="Group controls by"
                    value={groupBy}
                    onChange={(v) =>
                      setGroupBy(v as "none" | "family" | "responsibility" | "impl")
                    }
                    options={[
                      { value: "none", label: "None" },
                      { value: "family", label: "Family" },
                      { value: "responsibility", label: "Responsibility" },
                      { value: "impl", label: "Implementation" },
                    ]}
                  />
                </div>
              </div>
              {((summary?.tailored_out ?? 0) > 0 || showTailoredOut) && (
                <label className="flex items-center justify-between gap-2 text-[12px] text-muted-foreground cursor-pointer select-none">
                  <span>Show tailored-out ({summary?.tailored_out ?? 0})</span>
                  <Checkbox
                    checked={showTailoredOut}
                    onCheckedChange={(v) => setShowTailoredOut(Boolean(v))}
                  />
                </label>
              )}
            </div>
          }
          filters={tableFilters}
          onRowClick={(c) => navigate(`/controls/${encodeURIComponent(c.code)}`)}
          onPreview={(c) => setPreviewTarget({ kind: "control", id: c.id })}
          previewLabel={(c) => `Preview ${c.code}`}
        />
      )}

      {tab === "register" && groupedEntries && (
        <div className="space-y-3">
          {groupedEntries.map(([groupName, groupRows]) => (
            <Card key={groupName} className="overflow-hidden py-0">
              <div className="flex items-center justify-between border-b border-border bg-muted/50 px-4 py-2">
                <span className="text-xs font-semibold text-foreground">{groupName}</span>
                <span className="num text-xs font-medium text-muted-foreground">
                  {groupRows.length}
                </span>
              </div>
              <div className="divide-y divide-border">
                {groupRows.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => navigate(`/controls/${encodeURIComponent(c.code)}`)}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 hover:bg-muted/40 cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-primary">{c.code}</span>
                      <span className="truncate text-[13px] font-medium text-foreground">
                        {c.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge label={c.implementation_status} />
                      <StatusBadge label={c.assessment_status} />
                      <span className="text-xs text-muted-foreground">{c.owner}</span>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "matrix" && (
        <Card className="py-4">
          <CardHeader className="px-4 pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm">Subsystem × Control Family</CardTitle>
              <span className="text-xs text-muted-foreground">Implemented / mapped</span>
            </div>
          </CardHeader>
          <CardContent className="px-4">
            {loading && !summary ? (
              <Skeleton className="h-48 w-full rounded-lg" />
            ) : matrixSystems.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                No subsystem control allocations yet.
              </div>
            ) : (
              <Table className="text-xs">
                <TableHeader>
                  <TableRow className="bg-muted/50 hover:bg-muted/50">
                    <TableHead className="h-9 px-3 text-[11.5px] font-semibold text-muted-foreground">
                      Subsystem
                    </TableHead>
                    {matrixFamilies.map((f) => (
                      <TableHead
                        key={f}
                        className="h-9 px-2.5 text-center text-[11.5px] font-medium text-muted-foreground"
                      >
                        {f}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {matrixSystems.map((sys) => (
                    <TableRow key={sys.id}>
                      <TableCell className="px-3 py-2 font-medium text-foreground">
                        <button
                          type="button"
                          onClick={() => navigate(`/systems/${encodeURIComponent(sys.id)}`)}
                          className="text-left hover:text-primary cursor-pointer"
                        >
                          <span className="font-mono font-semibold text-primary mr-1.5">
                            {sys.code}
                          </span>
                          {sys.name}
                        </button>
                      </TableCell>
                      {matrixFamilies.map((fam) => {
                        const cell = summary?.component_coverage.find(
                          (x) => x.system_id === sys.id && x.family === fam,
                        );
                        if (!cell) {
                          return (
                            <TableCell
                              key={fam}
                              className="px-2.5 py-2 text-center text-muted-foreground/50"
                            >
                              —
                            </TableCell>
                          );
                        }
                        const allDone = cell.implemented >= cell.count;
                        return (
                          <TableCell key={fam} className="px-2.5 py-2 text-center">
                            <span
                              className={`num inline-block rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                                allDone
                                  ? "bg-success-soft text-success"
                                  : "bg-info-soft text-info"
                              }`}
                            >
                              {cell.implemented}/{cell.count}
                            </span>
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {tab === "resiliency" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {families.map((fam) => {
              const famRows = controls.filter((c) => c.family === fam);
              const sat = famRows.filter((c) => c.assessment_status === "Satisfied").length;
              const pct = famRows.length ? Math.round((sat / famRows.length) * 100) : 0;
              return (
                <Card key={fam} className="min-w-0 py-4">
                  <CardContent className="space-y-2 px-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">{fam}</span>
                      <span className="num text-xs font-semibold text-primary">{pct}%</span>
                    </div>
                    <Progress value={pct} className="h-1.5" />
                    <div className="num text-[11.5px] text-muted-foreground">
                      {sat} of {famRows.length} satisfied
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <Card className="py-5">
            <CardHeader className="px-5 pb-3">
              <CardTitle className="text-sm">
                NIST SP 800-160 Vol. 2 techniques ({resiliencyTechs.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="px-5">
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 text-xs">
                {resiliencyTechs.map((tech) => {
                  const techCodes = new Set(tech.links.map((l) => l.control_code.toUpperCase()));
                  const covered = controls.filter((c) => techCodes.has(c.code.toUpperCase()));
                  const impl = covered.filter(
                    (c) => c.implementation_status === "Implemented",
                  ).length;
                  return (
                    <div
                      key={tech.code}
                      className="rounded-lg border border-border bg-muted/40 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground">{tech.title}</span>
                        <span className="num font-mono text-[11px] font-semibold text-primary">
                          {impl}/{covered.length}
                        </span>
                      </div>
                      <p className="text-muted-foreground line-clamp-2">{tech.prose}</p>
                      <div className="pt-1 flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="num">{tech.links.length} mappings</span>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedResTech(tech.code);
                            setSearchParams((prev) => {
                              prev.set("tab", "register");
                            });
                          }}
                          className="font-medium text-primary hover:underline cursor-pointer"
                        >
                          Filter controls →
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Edit Baseline & Overlays Modal */}
      <Dialog
        open={layersOpen}
        onClose={() => setLayersOpen(false)}
        title="Baseline & overlays"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setLayersOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={applyingLayers || pickedProfiles.length === 0}
              onClick={async () => {
                setApplyingLayers(true);
                try {
                  const res = await api.applyBaselineLayers(activeProgramId, {
                    profile_ids: pickedProfiles,
                    dry_run: false,
                    prune: pruneOnApply,
                  });
                  toast(
                    `Baseline updated · +${res.added.length} added${
                      pruneOnApply ? `, -${res.removed.length} tailored out` : ""
                    }`,
                  );
                  setLayersOpen(false);
                  bump();
                } catch (err) {
                  toast((err as Error).message, "error");
                } finally {
                  setApplyingLayers(false);
                }
              }}
            >
              {applyingLayers ? "Applying…" : "Apply baseline"}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <div className="space-y-2">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              NIST 800-53 Rev 5 impact level
            </div>
            <div className="grid grid-cols-3 gap-2">
              {impactBaselines.map((pr) => {
                const selected = pickedProfiles.includes(pr.id);
                const levelLabel = pr.id.includes("high")
                  ? "High"
                  : pr.id.includes("moderate")
                    ? "Moderate"
                    : "Low";
                return (
                  <button
                    key={pr.id}
                    type="button"
                    onClick={() => selectImpactBaseline(pr.id)}
                    className={`flex flex-col items-start rounded-lg border p-3 text-left transition cursor-pointer ${
                      selected
                        ? "border-primary bg-info-soft/70 ring-1 ring-primary/20"
                        : "border-border bg-card hover:border-primary/40"
                    }`}
                  >
                    <span
                      className={`text-[13px] font-semibold ${
                        selected ? "text-primary" : "text-foreground"
                      }`}
                    >
                      {levelLabel}
                    </span>
                    <span className="num mt-0.5 text-[11.5px] text-muted-foreground">
                      {pr.control_count} controls
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {overlayProfiles.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                Overlays
              </div>
              <div className="divide-y divide-border rounded-lg border border-border bg-card">
                {overlayProfiles.map((pr) => {
                  const checked = pickedProfiles.includes(pr.id);
                  const meta = formatProfileMeta(pr);
                  return (
                    <label
                      key={pr.id}
                      className={`flex items-start gap-2.5 px-3 py-2.5 text-xs cursor-pointer transition ${
                        checked ? "bg-info-soft/50" : "hover:bg-muted/40"
                      }`}
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(v) => toggleOverlay(pr.id, Boolean(v))}
                        className="mt-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-foreground">{meta.shortName}</span>
                          <span className="num text-[11px] text-muted-foreground">
                            {pr.control_count} controls
                          </span>
                        </div>
                        {meta.hint && (
                          <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                            {meta.hint}
                          </div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
            <Checkbox
              checked={pruneOnApply}
              onCheckedChange={(v) => {
                const next = Boolean(v);
                setPruneOnApply(next);
                void refreshLayerDiff(pickedProfiles, next);
              }}
            />
            Tailor out controls not in the selected stack
          </label>

          {layerDiff && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="num font-medium text-success">+{layerDiff.added.length} added</span>
                {layerDiff.removed.length > 0 && (
                  <span className="num font-medium text-warning">
                    {layerDiff.removed.length} outside stack
                  </span>
                )}
                <span className="num text-muted-foreground">
                  {layerDiff.unchanged_count} unchanged
                </span>
              </div>
              <span className="num font-medium text-foreground">
                {layerDiff.total_target} total
              </span>
            </div>
          )}
        </div>
      </Dialog>

      {/* Tailor Control Modal */}
      <Dialog
        open={tailorOpen}
        onClose={() => setTailorOpen(false)}
        title="Tailor control"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setTailorOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!pickedCode}
              onClick={async () => {
                if (!pickedCode) return;
                try {
                  await api.tailorControl(activeProgramId, {
                    code: pickedCode,
                    action: "tailor_in",
                    rationale: tailorReason.trim(),
                  });
                  toast(`${pickedCode} tailored into baseline`);
                  setTailorOpen(false);
                  setPickedCode("");
                  setTailorReason("");
                  bump();
                } catch (err) {
                  toast((err as Error).message, "error");
                }
              }}
            >
              Add to baseline
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="tailor-search" className="text-xs">
              Find control
            </Label>
            <Input
              id="tailor-search"
              value={catQuery}
              onChange={(e) => setCatQuery(e.target.value)}
              placeholder="Code or title (e.g. AC-4(21), SC-29)…"
            />
          </div>
          <div className="max-h-52 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {catResults.map((rc) => {
              const sel = pickedCode === rc.code;
              return (
                <button
                  key={rc.code}
                  type="button"
                  onClick={() => setPickedCode(rc.code)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs cursor-pointer ${
                    sel ? "bg-info-soft text-primary" : "bg-card hover:bg-muted/50"
                  }`}
                >
                  <div className="min-w-0 flex-1 truncate">
                    <span className="font-mono font-semibold text-primary mr-2">{rc.code}</span>
                    <span className="font-medium text-foreground">{rc.title}</span>
                  </div>
                  <Badge variant="outline" className="shrink-0 text-[11px] font-normal">
                    {rc.family}
                  </Badge>
                </button>
              );
            })}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tailor-reason" className="text-xs">
              Rationale
            </Label>
            <Input
              id="tailor-reason"
              value={tailorReason}
              onChange={(e) => setTailorReason(e.target.value)}
              placeholder="Reason for tailoring into baseline"
            />
          </div>
          {users.length === 0 && (
            <div className="flex items-center gap-1.5 text-xs text-warning">
              <ShieldAlert className="h-3.5 w-3.5" /> No users loaded yet.
            </div>
          )}
        </div>
      </Dialog>

      <RecordPreviewDrawer
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        positionLabel={
          previewTarget
            ? `${filteredControls.findIndex((x) => x.id === previewTarget.id) + 1} of ${filteredControls.length}`
            : undefined
        }
        onPrev={(() => {
          if (!previewTarget) return undefined;
          const idx = filteredControls.findIndex((x) => x.id === previewTarget.id);
          return idx > 0
            ? () => setPreviewTarget({ kind: "control", id: filteredControls[idx - 1].id })
            : undefined;
        })()}
        onNext={(() => {
          if (!previewTarget) return undefined;
          const idx = filteredControls.findIndex((x) => x.id === previewTarget.id);
          return idx >= 0 && idx < filteredControls.length - 1
            ? () => setPreviewTarget({ kind: "control", id: filteredControls[idx + 1].id })
            : undefined;
        })()}
      />
    </div>
  );
}
