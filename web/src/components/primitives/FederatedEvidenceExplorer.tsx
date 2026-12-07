import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Check,
  Download,
  Maximize2,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { registerEscapeHandler } from "../../lib/escape-stack";
import type { FederatedArtifact, FederatedSearchResponse } from "../../types";
import { ArtifactDocumentViewer } from "./ArtifactDocumentViewer";

const SOURCES = [
  "All",
  "Jama",
  "Cameo",
  "SharePoint",
  "Confluence",
  "Box",
  "Quip",
  "LucidDiagram",
] as const;

type PullStatusFilter = "all" | "unpulled" | "synced";

export function FederatedEvidenceExplorer({
  programId,
  programCode = "Program",
  defaultControlCode = "",
  defaultObjectiveId = "",
  defaultRequirementCode = "",
  initialSource = "All",
  onPulled,
  fullScreen = false,
  onClose,
  onExpandFullScreen,
}: {
  programId: string;
  programCode?: string;
  defaultControlCode?: string;
  defaultObjectiveId?: string;
  defaultRequirementCode?: string;
  initialSource?: string;
  onPulled?: () => void;
  fullScreen?: boolean;
  onClose?: () => void;
  onExpandFullScreen?: () => void;
}) {
  const { toast, bump } = useApp();
  const [queryInput, setQueryInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [source, setSource] = useState<string>(initialSource || "All");
  const [statusFilter, setStatusFilter] = useState<PullStatusFilter>("all");
  const [controlFilter, setControlFilter] = useState<string>(defaultControlCode);
  const [resp, setResp] = useState<FederatedSearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [batchIds, setBatchIds] = useState<Set<string>>(new Set());
  const [configOpen, setConfigOpen] = useState(false);

  // Pull form state synced when user selects an artifact
  const [pullControls, setPullControls] = useState(defaultControlCode);
  const [pullObjective, setPullObjective] = useState(defaultObjectiveId);
  const [pullReqCode, setPullReqCode] = useState(defaultRequirementCode);
  const [alsoCreateReq, setAlsoCreateReq] = useState(false);
  const [citationLocator, setCitationLocator] = useState("");
  const [citationExcerpt, setCitationExcerpt] = useState("");
  const [pulling, setPulling] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    setControlFilter(defaultControlCode);
    setPullControls(defaultControlCode);
  }, [defaultControlCode]);

  useEffect(() => {
    setPullObjective(defaultObjectiveId);
  }, [defaultObjectiveId]);

  useEffect(() => {
    if (initialSource) setSource(initialSource);
  }, [initialSource]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(queryInput), 180);
    return () => window.clearTimeout(t);
  }, [queryInput]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .searchFederatedEvidence({
        q: debouncedQuery.trim() || undefined,
        source: source !== "All" ? source : undefined,
        controlCode: controlFilter.trim() || undefined,
        programId,
      })
      .then((res) => {
        if (cancelled) return;
        setResp(res);
        setSelectedId((prev) =>
          prev && res.items.some((i) => i.id === prev) ? prev : null,
        );
      })
      .catch((err) => {
        if (!cancelled) {
          toast(err instanceof Error ? err.message : "Federated search failed", "error");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, source, controlFilter, programId, reloadTick, toast]);

  const filteredItems = useMemo<FederatedArtifact[]>(() => {
    const base = resp?.items || [];
    if (statusFilter === "synced") return base.filter((i) => Boolean(i.pulled_code));
    if (statusFilter === "unpulled") return base.filter((i) => !i.pulled_code);
    return base;
  }, [resp, statusFilter]);

  const activeArtifact = useMemo<FederatedArtifact | null>(
    () => (selectedId ? filteredItems.find((i) => i.id === selectedId) || null : null),
    [filteredItems, selectedId],
  );

  useEffect(() => {
    if (!activeArtifact) return;
    const baseCtls = defaultControlCode
      ? Array.from(
          new Set([defaultControlCode.toUpperCase(), ...activeArtifact.suggested_controls]),
        )
      : activeArtifact.suggested_controls;
    setPullControls(baseCtls.join(", "));
    setPullObjective(defaultObjectiveId || activeArtifact.suggested_objectives[0] || "");
    const firstHl = activeArtifact.ai_highlights[0];
    setCitationLocator(firstHl?.locator || "");
    setCitationExcerpt(firstHl?.excerpt || activeArtifact.summary);
    setAlsoCreateReq(activeArtifact.source_system === "Jama" && !defaultRequirementCode);
  }, [activeArtifact, defaultControlCode, defaultObjectiveId, defaultRequirementCode]);

  const handlePullItems = async (idsToPull: string[]) => {
    if (idsToPull.length === 0 || !resp) return;
    setPulling(true);
    try {
      const payload = idsToPull
        .map((fid) => {
          const item = resp.items.find((x) => x.id === fid);
          if (!item) return null;
          const isSingleActive = idsToPull.length === 1 && item.id === activeArtifact?.id;
          const ctls = isSingleActive
            ? pullControls
                .split(/[\s,;]+/)
                .map((s) => s.trim().toUpperCase())
                .filter(Boolean)
            : Array.from(
                new Set([
                  ...(controlFilter ? [controlFilter.toUpperCase()] : []),
                  ...item.suggested_controls,
                ]),
              );
          return {
            federated_id: item.id,
            control_codes: ctls,
            objective_ids:
              isSingleActive && pullObjective
                ? [pullObjective]
                : item.suggested_objectives.slice(0, 2),
            requirement_code: isSingleActive
              ? pullReqCode.trim()
              : defaultRequirementCode || undefined,
            also_create_requirement: isSingleActive ? alsoCreateReq : false,
            citation_locator: isSingleActive ? citationLocator : item.ai_highlights[0]?.locator,
            citation_excerpt: isSingleActive ? citationExcerpt : item.ai_highlights[0]?.excerpt,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const out = await api.pullFederatedEvidence(programId, payload);
      toast(
        `Pulled ${out.pulled_count} artifact(s) into ${programCode}${
          out.requirement_ids.length > 0 ? ` (+${out.requirement_ids.length} requirement)` : ""
        }`,
      );
      setBatchIds(new Set());
      setReloadTick((n) => n + 1);
      bump();
      onPulled?.();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to pull evidence", "error");
    } finally {
      setPulling(false);
    }
  };

  const totalAcrossSources = resp
    ? Object.values(resp.source_counts).reduce((a, b) => a + b, 0)
    : 0;
  const syncedCount = useMemo(
    () => (resp?.items || []).filter((i) => Boolean(i.pulled_code)).length,
    [resp],
  );
  const unpulledCount = useMemo(
    () => (resp?.items || []).filter((i) => !i.pulled_code).length,
    [resp],
  );

  const hasFilters = Boolean(queryInput || controlFilter || source !== "All" || statusFilter !== "all");

  return (
    <div
      className={
        fullScreen
          ? "flex h-full min-h-0 flex-col overflow-hidden bg-white"
          : "flex h-[calc(100vh-220px)] min-h-[540px] flex-col overflow-hidden rounded-xl border border-[#e5e7eb] bg-white"
      }
    >
      {/* Compact Single-Line Top Bar */}
      <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-[#e5e7eb] bg-white px-4">
        <div className="hidden sm:flex items-center gap-1.5 text-[13.5px] font-semibold text-[#1f2128] shrink-0">
          <span>Evidence Search</span>
          <span className="font-normal text-[#8a909e]">/</span>
          <span className="font-mono text-xs font-medium text-[#6e7380]">{programCode}</span>
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="relative min-w-0 flex-1 max-w-[520px]">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8a909e]" />
            <input
              data-autofocus="true"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Search Jama, Cameo, SharePoint, Confluence, Box, Quip, LucidDiagram…"
              className="h-8 w-full rounded-md border border-[#d6dae2] bg-[#f8f9fa] pr-7 pl-8 text-[13px] text-[#1f2128] placeholder:text-[#8a909e] focus:border-[#1f2128] focus:bg-white focus:outline-none"
            />
            {queryInput && (
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => setQueryInput("")}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-[#8a909e] hover:text-[#1f2128] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <input
            value={controlFilter}
            onChange={(e) => setControlFilter(e.target.value.toUpperCase())}
            placeholder="Control"
            aria-label="Filter federated search by control code"
            className="h-8 w-24 shrink-0 rounded-md border border-[#e5e7eb] bg-white px-2.5 font-mono text-xs text-[#1f2128] placeholder:text-[#8a909e] focus:border-[#1f2128] focus:outline-none"
          />

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setQueryInput("");
                setControlFilter("");
                setSource("All");
                setStatusFilter("all");
              }}
              className="hidden sm:inline-flex h-8 shrink-0 items-center rounded-md px-2 text-xs font-medium text-[#6e7380] hover:bg-[#f4f5f7] hover:text-[#1f2128] cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          {batchIds.size > 0 && (
            <button
              type="button"
              disabled={pulling}
              onClick={() => void handlePullItems(Array.from(batchIds))}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3 text-xs font-medium text-white hover:bg-[#0a4fdb] disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Pull selected ({batchIds.size})
            </button>
          )}

          <span className="hidden lg:inline text-xs tabular-nums text-[#6e7380]">
            {filteredItems.length} {filteredItems.length === 1 ? "result" : "results"}
          </span>

          {onExpandFullScreen && (
            <button
              type="button"
              onClick={onExpandFullScreen}
              title="Open full-screen evidence search"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#e5e7eb] bg-white px-2.5 text-xs font-medium text-[#1f2128] hover:bg-[#f4f5f7] cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5 text-[#6e7380]" />
              <span className="hidden sm:inline">Full screen</span>
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close evidence search"
              className="inline-grid h-8 w-8 place-items-center rounded-md border border-[#e5e7eb] bg-white text-[#4a4f5c] hover:bg-[#f4f5f7] hover:text-[#1f2128] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Fixed Email-Inbox Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Fixed Sidebar */}
        <aside className="hidden md:flex w-[200px] shrink-0 flex-col overflow-y-auto border-r border-[#e5e7eb] bg-[#fafafa] px-2 py-3">
          <div className="px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#8a909e]">
            Sources
          </div>
          <nav aria-label="Source systems" className="space-y-0.5">
            {SOURCES.map((src) => {
              const count = src === "All" ? totalAcrossSources : resp?.source_counts[src] || 0;
              const active = source === src;
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() => setSource(src)}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer ${
                    active
                      ? "bg-[#eceef2] font-semibold text-[#1f2128]"
                      : "font-medium text-[#4a4f5c] hover:bg-[#f0f1f4] hover:text-[#1f2128]"
                  }`}
                >
                  <span className="truncate">{src === "All" ? "All Sources" : src}</span>
                  <span className="font-mono text-[11px] tabular-nums text-[#6e7380]">{count}</span>
                </button>
              );
            })}
          </nav>

          <div className="mt-5 px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#8a909e]">
            Status
          </div>
          <nav aria-label="Pull status" className="space-y-0.5">
            {(
              [
                { key: "all", label: "All items", count: resp?.items.length || 0 },
                { key: "unpulled", label: "Not yet pulled", count: unpulledCount },
                { key: "synced", label: `In ${programCode}`, count: syncedCount },
              ] as const
            ).map((opt) => {
              const active = statusFilter === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setStatusFilter(opt.key)}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer ${
                    active
                      ? "bg-[#eceef2] font-semibold text-[#1f2128]"
                      : "font-medium text-[#4a4f5c] hover:bg-[#f0f1f4] hover:text-[#1f2128]"
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  <span className="font-mono text-[11px] tabular-nums text-[#6e7380]">
                    {opt.count}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Center/Right: Scrollable Results List First -> Click Opens Scrollable Preview Pane */}
        <div className="flex min-w-0 min-h-0 flex-1 overflow-hidden">
          <div
            className={`min-h-0 flex-col bg-white ${
              activeArtifact
                ? "hidden lg:flex lg:w-[350px] xl:w-[380px] shrink-0 border-r border-[#e5e7eb]"
                : "flex flex-1 min-w-0"
            }`}
          >
            {/* Mobile Compact Filter Strip (< md) */}
            <div className="flex md:hidden items-center gap-2 border-b border-[#e5e7eb] bg-[#fafafa] px-3 py-2 text-xs">
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                aria-label="Filter by source"
                className="h-7 flex-1 rounded border border-[#d6dae2] bg-white px-2 text-xs text-[#1f2128]"
              >
                {SOURCES.map((src) => (
                  <option key={src} value={src}>
                    {src === "All" ? "All Sources" : src}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as PullStatusFilter)}
                aria-label="Filter by status"
                className="h-7 rounded border border-[#d6dae2] bg-white px-2 text-xs text-[#1f2128]"
              >
                <option value="all">All items</option>
                <option value="unpulled">Not pulled</option>
                <option value="synced">In {programCode}</option>
              </select>
            </div>

            {/* Independently Scrollable Results List */}
            <div className="flex-1 overflow-y-auto divide-y divide-[#f1f2f5]">
              {loading ? (
                <div className="p-8 text-center text-xs text-[#6e7380]">
                  Searching connected sources…
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="p-10 text-center text-xs text-[#6e7380]">
                  No matching artifacts found. Try clearing filters or searching another term.
                </div>
              ) : (
                filteredItems.map((item) => {
                  const selected = activeArtifact?.id === item.id;
                  const checked = batchIds.has(item.id);
                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedId(item.id)}
                      className={`group flex items-start gap-3 px-4 py-3 transition-colors cursor-pointer ${
                        selected
                          ? "bg-[#f3f4f6] shadow-[inset_2px_0_0_#1f2128]"
                          : "hover:bg-[#fafafa]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() =>
                          setBatchIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.id)) next.delete(item.id);
                            else next.add(item.id);
                            return next;
                          })
                        }
                        aria-label={`Select ${item.external_id}`}
                        className="mt-1 h-3.5 w-3.5 shrink-0 accent-[#1f2128]"
                      />

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#6e7380]">
                          <div className="flex items-center gap-1.5 min-w-0 truncate">
                            <span className="font-medium text-[#374151]">{item.source_system}</span>
                            <span>·</span>
                            <span className="font-mono text-[11px]">{item.external_id}</span>
                            <span className="hidden sm:inline">· {item.artifact_type}</span>
                          </div>
                          <span className="shrink-0 tabular-nums text-[11px] text-[#8a909e]">
                            {item.last_modified}
                          </span>
                        </div>

                        <div className="truncate text-[13.5px] font-semibold text-[#1f2128]">
                          {item.title}
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <p className="truncate text-[12px] text-[#5e6370]">{item.summary}</p>
                          <div className="flex shrink-0 items-center gap-2">
                            {item.suggested_controls.slice(0, 3).map((c) => (
                              <span
                                key={c}
                                className="hidden sm:inline font-mono text-[10.5px] text-[#6e7380]"
                              >
                                {c}
                              </span>
                            ))}
                            {item.pulled_code ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#374151]">
                                <Check className="h-3 w-3 text-[#6e7380]" />
                                {item.pulled_code}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={pulling}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handlePullItems([item.id]);
                                }}
                                className="opacity-0 group-hover:opacity-100 focus:opacity-100 rounded border border-[#d6dae2] bg-white px-2 py-0.5 text-[11px] font-medium text-[#1f2128] hover:bg-[#f4f5f7] transition-opacity cursor-pointer"
                              >
                                Pull
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Fixed Scrollable Preview Pane (Only rendered once a result is clicked) */}
          {activeArtifact && (
            <div className="flex min-w-0 min-h-0 flex-1 flex-col overflow-hidden bg-white">
              {/* Preview Fixed Action Header */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#e5e7eb] bg-white px-5 py-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="inline-flex h-7 items-center gap-1 rounded border border-[#e5e7eb] bg-white px-2 text-xs font-medium text-[#4a4f5c] hover:bg-[#f4f5f7] hover:text-[#1f2128] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Results
                  </button>
                  <span className="truncate text-xs text-[#6e7380]">
                    {activeArtifact.source_system} /{" "}
                    <span className="font-mono text-[#1f2128]">{activeArtifact.external_id}</span>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {activeArtifact.pulled_code && (
                    <span className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-[#4a4f5c]">
                      <Check className="h-3.5 w-3.5 text-[#6e7380]" />
                      Synced ({activeArtifact.pulled_code})
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => setConfigOpen((v) => !v)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium cursor-pointer ${
                      configOpen
                        ? "border-[#1f2128] bg-[#f4f5f7] text-[#1f2128]"
                        : "border-[#e5e7eb] bg-white text-[#4a4f5c] hover:bg-[#f4f5f7]"
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Mapping ({pullControls ? pullControls.split(",").filter(Boolean).length : 0})</span>
                  </button>

                  <button
                    type="button"
                    disabled={pulling}
                    onClick={() => void handlePullItems([activeArtifact.id])}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3.5 text-xs font-semibold text-white hover:bg-[#0a4fdb] disabled:opacity-60 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {pulling ? "Pulling…" : `Pull into ${programCode}`}
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    aria-label="Close document preview"
                    className="hidden lg:inline-grid h-8 w-8 place-items-center rounded-md text-[#6e7380] hover:bg-[#f4f5f7] hover:text-[#1f2128] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Collapsible Control/Citation Mapping Drawer Strip */}
              {configOpen && (
                <div className="shrink-0 space-y-3 border-b border-[#e5e7eb] bg-[#fafafa] px-5 py-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#4a4f5c]">
                        Map to control(s)
                      </label>
                      <input
                        value={pullControls}
                        onChange={(e) => setPullControls(e.target.value)}
                        placeholder="AC-2, IA-2"
                        className="h-8 w-full rounded border border-[#d6dae2] bg-white px-2.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#4a4f5c]">
                        800-53A Objective ID (optional)
                      </label>
                      <input
                        value={pullObjective}
                        onChange={(e) => setPullObjective(e.target.value)}
                        placeholder="AC-02a.[01]"
                        className="h-8 w-full rounded border border-[#d6dae2] bg-white px-2.5 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#4a4f5c]">
                        Requirement code (optional)
                      </label>
                      <input
                        value={pullReqCode}
                        onChange={(e) => setPullReqCode(e.target.value)}
                        placeholder="REQ-110"
                        className="h-8 w-full rounded border border-[#d6dae2] bg-white px-2.5 font-mono text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#4a4f5c]">
                        Citation locator
                      </label>
                      <input
                        value={citationLocator}
                        onChange={(e) => setCitationLocator(e.target.value)}
                        className="h-8 w-full rounded border border-[#d6dae2] bg-white px-2.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-[#4a4f5c]">
                        Quoted excerpt
                      </label>
                      <input
                        value={citationExcerpt}
                        onChange={(e) => setCitationExcerpt(e.target.value)}
                        className="h-8 w-full rounded border border-[#d6dae2] bg-white px-2.5 text-xs"
                      />
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-[#1f2128] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={alsoCreateReq}
                      onChange={(e) => setAlsoCreateReq(e.target.checked)}
                      className="h-3.5 w-3.5 accent-[#1f2128]"
                    />
                    Also create a linked Program Requirement from this specification
                  </label>
                </div>
              )}

              {/* Independent Scrollable Document / Diagram Preview */}
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 space-y-4">
                <div className="space-y-1">
                  <div className="text-[11.5px] font-medium text-[#6e7380]">
                    {activeArtifact.project_space} · Modified {activeArtifact.last_modified} ·
                    Author {activeArtifact.author}
                  </div>
                  <h2 className="text-[17px] font-semibold leading-snug text-[#1f2128]">
                    {activeArtifact.title}
                  </h2>
                </div>

                <ArtifactDocumentViewer
                  title={activeArtifact.title}
                  sourceSystem={activeArtifact.source_system}
                  externalId={activeArtifact.external_id}
                  externalUrl={activeArtifact.external_url}
                  classification={activeArtifact.classification}
                  versionLabel={activeArtifact.version_label}
                  sha256={activeArtifact.sha256}
                  contentMarkdown={activeArtifact.content_markdown}
                  diagramSpecJson={activeArtifact.diagram_spec_json}
                  highlights={activeArtifact.ai_highlights}
                  onPinHighlight={(hl) => {
                    setCitationLocator(hl.locator);
                    setCitationExcerpt(hl.excerpt);
                    setConfigOpen(true);
                    toast(`Pinned locator "${hl.locator}" for citation`);
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function FederatedEvidenceModal({
  open,
  onClose,
  programId,
  programCode,
  defaultControlCode,
  defaultObjectiveId,
  defaultRequirementCode,
  initialSource,
  onPulled,
}: {
  open: boolean;
  onClose: () => void;
  programId: string;
  programCode?: string;
  defaultControlCode?: string;
  defaultObjectiveId?: string;
  defaultRequirementCode?: string;
  initialSource?: string;
  onPulled?: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    return registerEscapeHandler(onClose);
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search Connected Evidence Sources"
      className="fixed inset-0 z-50 flex h-screen w-screen flex-col overflow-hidden bg-white"
    >
      <FederatedEvidenceExplorer
        programId={programId}
        programCode={programCode}
        defaultControlCode={defaultControlCode}
        defaultObjectiveId={defaultObjectiveId}
        defaultRequirementCode={defaultRequirementCode}
        initialSource={initialSource}
        onPulled={onPulled}
        fullScreen
        onClose={onClose}
      />
    </div>,
    document.body,
  );
}
