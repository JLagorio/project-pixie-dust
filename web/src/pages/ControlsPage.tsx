import { useEffect, useMemo, useState } from "react";
import { Plus, ShieldAlert, SlidersHorizontal, X } from "lucide-react";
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
    void Promise.all([
      api.listControls(activeProgramId),
      api.getControlsSummary(activeProgramId),
    ]).then(([ctls, sum]) => {
      setControls([...ctls].sort((a, b) => compareControlCodes(a.code, b.code)));
      setSummary(sum);
    });
  }, [activeProgramId, revision]);

  useEffect(() => {
    void Promise.all([api.listReferenceResiliency(), api.listReferenceProfiles()]).then(
      ([res, prof]) => {
        setResiliencyTechs(res);
        setProfiles(prof);
      },
    );
  }, []);

  useEffect(() => {
    if (!tailorOpen) return;
    let cancelled = false;
    void api.listReferenceControls({ q: catQuery.trim() || undefined }).then((rows) => {
      if (!cancelled) setCatResults(rows.slice(0, 60));
    });
    return () => {
      cancelled = true;
    };
  }, [tailorOpen, catQuery]);

  const sortedProfiles = useMemo(
    () =>
      [...profiles].sort(
        (a, b) => formatProfileMeta(a).order - formatProfileMeta(b).order,
      ),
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
    const next = checked
      ? [...pickedProfiles, id]
      : pickedProfiles.filter((x) => x !== id);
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
            <span className="shrink-0 whitespace-nowrap font-mono text-[12.5px] font-semibold text-[#0b5cff]">
              {c.code}
            </span>
            <span className="truncate font-medium text-[#1f2128]">{c.title}</span>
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
          <span className="whitespace-nowrap text-[12.5px] text-[#5e6370]">{c.family}</span>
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
            <span className="whitespace-nowrap text-[12.5px] text-[#6e7380]">In baseline</span>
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
          <span className="whitespace-nowrap text-[12.5px] text-[#5e6370]">{c.responsibility}</span>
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
  const notAssessedCount = Math.max(0, filteredControls.length - satCount - partialSatCount - otsCount);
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
      const baseName = formatProfileMeta({ id: baseLayer.profile_id, name: baseLayer.name }).shortName;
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
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Controls</h1>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openLayersModal}
            title={layerSummaryTitle || undefined}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d5d9e2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] hover:border-[#b8bfcc] hover:bg-[#fafbfc] cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#5e6370]" />
            Baseline &amp; overlays
          </button>
          <button
            type="button"
            onClick={() => setTailorOpen(true)}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Tailor control
          </button>
        </div>
      </div>

      {/* Line Tabs */}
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
                <button
                  type="button"
                  onClick={() => setSelectedResTech("")}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[#b9d0ff] bg-[#eef4ff] px-2 text-xs font-medium text-[#0b5cff] hover:bg-[#e2ecff] cursor-pointer"
                >
                  <span>800-160v2: {activeResTechTitle}</span>
                  <X className="h-3 w-3" />
                </button>
              )}
              {groupBy !== "none" && (
                <button
                  type="button"
                  onClick={() => setGroupBy("none")}
                  className="inline-flex h-7 items-center gap-1.5 rounded-md border border-[#b9d0ff] bg-[#eef4ff] px-2 text-xs font-medium text-[#0b5cff] hover:bg-[#e2ecff] cursor-pointer"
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
                </button>
              )}
            </>
          ) : undefined
        }
      />

      {tab === "register" && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <DonutSummaryCard
              title="Assessment"
              centerValue={`${satPct}%`}
              centerLabel="Satisfied"
              activeKey={tableFilterValues.asmt || null}
              onSelect={toggleAssessmentFilter}
              segments={[
                { key: "Satisfied", label: "Satisfied", value: satCount, color: "#109868" },
                {
                  key: "Partially satisfied",
                  label: "Partially satisfied",
                  value: partialSatCount,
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
          <div className="lg:col-span-7">
            <ProgressSummaryCard
              title="Implementation & baseline"
              headline={`${implPct}%`}
              subtitle={`${implCount} of ${activeControls} controls implemented`}
              segments={[
                { pct: implPct, color: "#109868" },
                { pct: partialImplPct, color: "#e58f00" },
                { pct: plannedImplPct, color: "#0b5cff" },
              ]}
              footerLeft={`${implCount} implemented`}
              footerRight={`${activeControls} total`}
              insetMetrics={[
                {
                  label: "Assessed satisfied",
                  fraction: `${satCount}/${activeControls}`,
                  pct: satPct,
                  barColor: "#109868",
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
      )}

      {tab === "register" && !groupedEntries && (
        <DataTable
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
              href: `/api/programs/${encodeURIComponent(activeProgramId)}/export/sctm`,
            },
          ]}
          displayExtra={
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[#4a4f5c]">Group by</span>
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
                <label className="flex items-center justify-between gap-2 text-[12px] text-[#4a4f5c] cursor-pointer select-none">
                  <span>Show tailored-out ({summary?.tailored_out ?? 0})</span>
                  <input
                    type="checkbox"
                    checked={showTailoredOut}
                    onChange={(e) => setShowTailoredOut(e.target.checked)}
                    className="rounded border-slate-300 accent-[#0b5cff]"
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
            <div key={groupName} className="overflow-hidden rounded-xl border border-[#e3e5e9] bg-white">
              <div className="flex items-center justify-between border-b border-[#ebedf0] bg-[#f9f9fb] px-4 py-2">
                <span className="text-xs font-semibold text-[#1f2128]">{groupName}</span>
                <span className="num text-xs font-medium text-[#6e7380]">{groupRows.length}</span>
              </div>
              <div className="divide-y divide-[#f1f2f5]">
                {groupRows.map((c) => (
                  <div
                    key={c.id}
                    onClick={() => navigate(`/controls/${encodeURIComponent(c.code)}`)}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 hover:bg-[#f6f8fc] cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-[#0b5cff]">{c.code}</span>
                      <span className="truncate text-[13px] font-medium text-[#1f2128]">{c.title}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge label={c.implementation_status} />
                      <StatusBadge label={c.assessment_status} />
                      <span className="text-xs text-[#5e6370]">{c.owner}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "matrix" && (
        <div className="overflow-x-auto rounded-xl border border-[#e3e5e9] bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#1f2128]">
              Subsystem × Control Family
            </h2>
            <span className="text-xs text-[#6e7380]">Implemented / mapped</span>
          </div>
          {matrixSystems.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#dfe2e8] p-6 text-center text-xs text-slate-500">
              No subsystem control allocations yet.
            </div>
          ) : (
            <table className="min-w-full divide-y divide-slate-200 text-xs">
              <thead>
                <tr className="bg-[#f9f9fb] text-left text-[11.5px] font-semibold text-slate-600">
                  <th className="px-3 py-2">Subsystem</th>
                  {matrixFamilies.map((f) => (
                    <th key={f} className="px-2.5 py-2 text-center font-medium">
                      {f}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matrixSystems.map((sys) => (
                  <tr key={sys.id} className="hover:bg-[#fafbfc]">
                    <td className="px-3 py-2 font-medium text-[#1f2128] whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => navigate(`/systems/${encodeURIComponent(sys.id)}`)}
                        className="text-left hover:text-[#0b5cff] cursor-pointer"
                      >
                        <span className="font-mono font-semibold text-[#0b5cff] mr-1.5">
                          {sys.code}
                        </span>
                        {sys.name}
                      </button>
                    </td>
                    {matrixFamilies.map((fam) => {
                      const cell = summary?.component_coverage.find(
                        (x) => x.system_id === sys.id && x.family === fam,
                      );
                      if (!cell) {
                        return (
                          <td key={fam} className="px-2.5 py-2 text-center text-slate-300">
                            —
                          </td>
                        );
                      }
                      const allDone = cell.implemented >= cell.count;
                      return (
                        <td key={fam} className="px-2.5 py-2 text-center">
                          <span
                            className={`num inline-block rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                              allDone
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-blue-50 text-blue-700"
                            }`}
                          >
                            {cell.implemented}/{cell.count}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === "resiliency" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {families.map((fam) => {
              const famRows = controls.filter((c) => c.family === fam);
              const sat = famRows.filter((c) => c.assessment_status === "Satisfied").length;
              const pct = famRows.length ? Math.round((sat / famRows.length) * 100) : 0;
              return (
                <div
                  key={fam}
                  className="min-w-0 rounded-xl border border-[#e3e5e9] bg-white p-4 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#1f2128]">{fam}</span>
                    <span className="num text-xs font-semibold text-[#0b5cff]">{pct}%</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="num text-[11.5px] text-[#6e7380]">
                    {sat} of {famRows.length} satisfied
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-[#e3e5e9] bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#1f2128]">
              NIST SP 800-160 Vol. 2 techniques ({resiliencyTechs.length})
            </h2>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 text-xs">
              {resiliencyTechs.map((tech) => {
                const techCodes = new Set(tech.links.map((l) => l.control_code.toUpperCase()));
                const covered = controls.filter((c) => techCodes.has(c.code.toUpperCase()));
                const impl = covered.filter((c) => c.implementation_status === "Implemented").length;
                return (
                  <div
                    key={tech.code}
                    className="rounded-lg border border-[#ebedf0] bg-[#fafbfc] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#1f2128]">{tech.title}</span>
                      <span className="num font-mono text-[11px] font-semibold text-[#0b5cff]">
                        {impl}/{covered.length}
                      </span>
                    </div>
                    <p className="text-[#5e6370] line-clamp-2">{tech.prose}</p>
                    <div className="pt-1 flex items-center justify-between text-[11px] text-[#6e7380]">
                      <span className="num">{tech.links.length} mappings</span>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedResTech(tech.code);
                          setSearchParams((prev) => {
                            prev.set("tab", "register");
                          });
                        }}
                        className="font-medium text-[#0b5cff] hover:underline cursor-pointer"
                      >
                        Filter controls →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Edit Baseline & Overlays Modal */}
      <Dialog
        open={layersOpen}
        onClose={() => setLayersOpen(false)}
        title="Baseline & overlays"
        footer={
          <>
            <button
              type="button"
              onClick={() => setLayersOpen(false)}
              className="rounded-lg border border-[#d6dae2] bg-white px-3.5 py-2 text-xs font-medium text-[#353a46] hover:bg-[#f6f7f8] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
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
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0a4fdb] cursor-pointer disabled:opacity-50"
            >
              Apply baseline
            </button>
          </>
        }
      >
        <div className="space-y-5">
          {/* Impact Baseline (single choice) */}
          <div className="space-y-2">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[#6e7380]">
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
                        ? "border-[#0b5cff] bg-[#eef4ff]/70 ring-1 ring-[#0b5cff]/20"
                        : "border-[#e3e5e9] bg-white hover:border-[#bcc2cf]"
                    }`}
                  >
                    <span
                      className={`text-[13px] font-semibold ${
                        selected ? "text-[#0b5cff]" : "text-[#1f2128]"
                      }`}
                    >
                      {levelLabel}
                    </span>
                    <span className="num mt-0.5 text-[11.5px] text-[#6e7380]">
                      {pr.control_count} controls
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Additive Overlays */}
          {overlayProfiles.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[#6e7380]">
                Overlays
              </div>
              <div className="divide-y divide-[#ebedf0] rounded-lg border border-[#e3e5e9] bg-white">
                {overlayProfiles.map((pr) => {
                  const checked = pickedProfiles.includes(pr.id);
                  const meta = formatProfileMeta(pr);
                  return (
                    <label
                      key={pr.id}
                      className={`flex items-start gap-2.5 px-3 py-2.5 text-xs cursor-pointer transition ${
                        checked ? "bg-[#f5f8ff]" : "hover:bg-[#fafbfc]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => toggleOverlay(pr.id, e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 accent-[#0b5cff]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#1f2128]">{meta.shortName}</span>
                          <span className="num text-[11px] text-[#6e7380]">
                            {pr.control_count} controls
                          </span>
                        </div>
                        {meta.hint && (
                          <div className="mt-0.5 text-[11.5px] text-[#6e7380]">{meta.hint}</div>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-[#4a4f5c] cursor-pointer">
            <input
              type="checkbox"
              checked={pruneOnApply}
              onChange={(e) => {
                setPruneOnApply(e.target.checked);
                void refreshLayerDiff(pickedProfiles, e.target.checked);
              }}
              className="rounded border-slate-300 accent-[#0b5cff]"
            />
            Tailor out controls not in the selected stack
          </label>

          {layerDiff && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e3e5e9] bg-[#f8f9fb] px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <span className="num font-medium text-[#0b7a53]">+{layerDiff.added.length} added</span>
                {layerDiff.removed.length > 0 && (
                  <span className="num font-medium text-[#a86200]">
                    {layerDiff.removed.length} outside stack
                  </span>
                )}
                <span className="num text-[#6e7380]">{layerDiff.unchanged_count} unchanged</span>
              </div>
              <span className="num font-medium text-[#1f2128]">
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
            <button
              type="button"
              onClick={() => setTailorOpen(false)}
              className="rounded-lg border border-[#d6dae2] bg-white px-3.5 py-2 text-xs font-medium text-[#353a46] hover:bg-[#f6f7f8] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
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
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0a4fdb] cursor-pointer disabled:opacity-50"
            >
              Add to baseline
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#353a46]">
              Find control
            </label>
            <input
              value={catQuery}
              onChange={(e) => setCatQuery(e.target.value)}
              placeholder="Code or title (e.g. AC-4(21), SC-29)…"
              className="w-full rounded-lg border border-[#d6dae2] px-3 py-2 text-sm focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
          <div className="max-h-52 divide-y divide-[#ebedf0] overflow-y-auto rounded-lg border border-[#e3e5e9]">
            {catResults.map((rc) => {
              const sel = pickedCode === rc.code;
              return (
                <button
                  key={rc.code}
                  type="button"
                  onClick={() => setPickedCode(rc.code)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs cursor-pointer ${
                    sel ? "bg-[#eef4ff] text-[#0b5cff]" : "bg-white hover:bg-[#fafbfc]"
                  }`}
                >
                  <div className="min-w-0 flex-1 truncate">
                    <span className="font-mono font-semibold text-[#0b5cff] mr-2">{rc.code}</span>
                    <span className="font-medium text-[#1f2128]">{rc.title}</span>
                  </div>
                  <span className="shrink-0 text-[11px] text-[#6e7380]">{rc.family}</span>
                </button>
              );
            })}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[#353a46]">Rationale</label>
            <input
              value={tailorReason}
              onChange={(e) => setTailorReason(e.target.value)}
              placeholder="Reason for tailoring into baseline"
              className="w-full rounded-lg border border-[#d6dae2] px-3 py-2 text-sm focus:border-[#0b5cff] focus:outline-none"
            />
          </div>
          {users.length === 0 && (
            <div className="flex items-center gap-1.5 text-xs text-amber-700">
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
