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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "cn";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { registerEscapeHandler } from "../../lib/escape-stack";
import type { FederatedArtifact, FederatedSearchResponse } from "../../types";
import { ArtifactDocumentViewer } from "./ArtifactDocumentViewer";
import { Select } from "./Select";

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
          ? "flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground"
          : "flex h-[calc(100vh-220px)] min-h-[540px] flex-col overflow-hidden rounded-xl border border-border bg-card text-card-foreground"
      }
    >
      {/* Compact Single-Line Top Bar */}
      <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-border bg-background px-4">
        <div className="hidden shrink-0 items-center gap-1.5 text-[13.5px] font-semibold text-foreground sm:flex">
          <span>Evidence Search</span>
          <span className="font-normal text-muted-foreground">/</span>
          <span className="font-mono text-xs font-medium text-muted-foreground">{programCode}</span>
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-2">
          <div className="relative min-w-0 max-w-[520px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              data-autofocus="true"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Search Jama, Cameo, SharePoint, Confluence, Box, Quip, LucidDiagram…"
              className="h-8 w-full rounded-md border-input bg-background pr-7 pl-8 text-[13px] md:text-[13px]"
            />
            {queryInput && (
              <button
                type="button"
                aria-label="Clear search query"
                onClick={() => setQueryInput("")}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <Input
            value={controlFilter}
            onChange={(e) => setControlFilter(e.target.value.toUpperCase())}
            placeholder="Control"
            aria-label="Filter federated search by control code"
            className="h-8 w-24 shrink-0 rounded-md border-input bg-background px-2.5 font-mono text-xs md:text-xs"
          />

          {hasFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setQueryInput("");
                setControlFilter("");
                setSource("All");
                setStatusFilter("all");
              }}
              className="hidden h-8 shrink-0 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground sm:inline-flex"
            >
              Reset
            </Button>
          )}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          {batchIds.size > 0 && (
            <Button
              type="button"
              size="sm"
              disabled={pulling}
              onClick={() => void handlePullItems(Array.from(batchIds))}
              className="h-8 rounded-lg px-3 text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5" />
              Pull selected ({batchIds.size})
            </Button>
          )}

          <span className="hidden text-xs tabular-nums text-muted-foreground lg:inline">
            {filteredItems.length} {filteredItems.length === 1 ? "result" : "results"}
          </span>

          {onExpandFullScreen && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onExpandFullScreen}
              title="Open full-screen evidence search"
              className="h-8 rounded-md border-input px-2.5 text-xs font-medium"
            >
              <Maximize2 className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="hidden sm:inline">Full screen</span>
            </Button>
          )}

          {onClose && (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={onClose}
              aria-label="Close evidence search"
              className="h-8 w-8 rounded-md border-input text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      </header>

      {/* Fixed Email-Inbox Body */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Fixed Sidebar */}
        <aside className="hidden w-[200px] shrink-0 flex-col overflow-y-auto border-r border-border bg-[#fafafb] px-2 py-3 md:flex">
          <div className="px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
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
                  className={cn(
                    "flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer",
                    active
                      ? "border-primary/30 bg-primary-soft font-semibold text-primary"
                      : "border-transparent font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <span className="truncate">{src === "All" ? "All Sources" : src}</span>
                  <span
                    className={cn(
                      "font-mono text-[11px] tabular-nums",
                      active ? "text-primary" : "text-muted-foreground",
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="mt-5 px-2.5 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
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
                  className={cn(
                    "flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-left text-[12.5px] transition-colors cursor-pointer",
                    active
                      ? "border-primary/30 bg-primary-soft font-semibold text-primary"
                      : "border-transparent font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <span className="truncate">{opt.label}</span>
                  <span
                    className={cn(
                      "font-mono text-[11px] tabular-nums",
                      active ? "text-primary" : "text-muted-foreground",
                    )}
                  >
                    {opt.count}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Center/Right: Scrollable Results List First -> Click Opens Scrollable Preview Pane */}
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          <div
            className={cn(
              "min-h-0 flex-col bg-background",
              activeArtifact
                ? "hidden shrink-0 border-r border-border lg:flex lg:w-[350px] xl:w-[380px]"
                : "flex min-w-0 flex-1",
            )}
          >
            {/* Mobile Compact Filter Strip (< md) */}
            <div className="flex items-center gap-2 border-b border-border bg-[#fafafb] px-3 py-2 text-xs md:hidden">
              <Select
                variant="compact"
                ariaLabel="Filter by source"
                value={source}
                onChange={setSource}
                options={SOURCES.map((src) => ({
                  value: src,
                  label: src === "All" ? "All Sources" : src,
                }))}
                className="flex-1"
              />
              <Select
                variant="compact"
                ariaLabel="Filter by status"
                value={statusFilter}
                onChange={(v) => setStatusFilter(v as PullStatusFilter)}
                options={[
                  { value: "all", label: "All items" },
                  { value: "unpulled", label: "Not pulled" },
                  { value: "synced", label: `In ${programCode}` },
                ]}
              />
            </div>

            {/* Independently Scrollable Results List */}
            <div className="flex-1 divide-y divide-border/70 overflow-y-auto">
              {loading ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  Searching connected sources…
                </div>
              ) : filteredItems.length === 0 ? (
                <div className="p-10 text-center text-xs text-muted-foreground">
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
                      className={cn(
                        "group flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors",
                        selected
                          ? "bg-primary-soft/60 shadow-[inset_2px_0_0_var(--primary)]"
                          : "hover:bg-[#f7f7f9]",
                      )}
                    >
                      <div
                        className="mt-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={() =>
                            setBatchIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(item.id)) next.delete(item.id);
                              else next.add(item.id);
                              return next;
                            })
                          }
                          aria-label={`Select ${item.external_id}`}
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11.5px] text-muted-foreground">
                          <div className="flex min-w-0 items-center gap-1.5 truncate">
                            <span className="font-medium text-foreground">{item.source_system}</span>
                            <span>·</span>
                            <span className="font-mono text-[11px]">{item.external_id}</span>
                            <span className="hidden sm:inline">· {item.artifact_type}</span>
                          </div>
                          <span className="shrink-0 tabular-nums text-[11px] text-muted-foreground">
                            {item.last_modified}
                          </span>
                        </div>

                        <div className="truncate text-[13.5px] font-semibold text-foreground">
                          {item.title}
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <p className="truncate text-xs text-muted-foreground">{item.summary}</p>
                          <div className="flex shrink-0 items-center gap-2">
                            {item.suggested_controls.slice(0, 3).map((c) => (
                              <span
                                key={c}
                                className="hidden font-mono text-[10.5px] text-muted-foreground sm:inline"
                              >
                                {c}
                              </span>
                            ))}
                            {item.pulled_code ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success">
                                <Check className="h-3 w-3" />
                                {item.pulled_code}
                              </span>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                disabled={pulling}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handlePullItems([item.id]);
                                }}
                                className="h-6 rounded border-input px-2 text-[11px] opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                              >
                                Pull
                              </Button>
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
            <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background">
              {/* Preview Fixed Action Header */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-background px-5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setSelectedId(null)}
                    className="h-7 rounded border-input px-2 text-xs font-medium"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Results
                  </Button>
                  <span className="truncate text-xs text-muted-foreground">
                    {activeArtifact.source_system} /{" "}
                    <span className="font-mono text-foreground">{activeArtifact.external_id}</span>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {activeArtifact.pulled_code && (
                    <span className="hidden items-center gap-1 text-xs font-medium text-success sm:inline-flex">
                      <Check className="h-3.5 w-3.5" />
                      Synced ({activeArtifact.pulled_code})
                    </span>
                  )}

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setConfigOpen((v) => !v)}
                    className={cn(
                      "h-8 rounded-md px-2.5 text-xs font-medium",
                      configOpen
                        ? "border-primary bg-primary-soft text-primary hover:bg-primary-soft/80 hover:text-primary"
                        : "border-input text-foreground",
                    )}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span>Mapping ({pullControls ? pullControls.split(",").filter(Boolean).length : 0})</span>
                  </Button>

                  <Button
                    type="button"
                    size="sm"
                    disabled={pulling}
                    onClick={() => void handlePullItems([activeArtifact.id])}
                    className="h-8 rounded-lg px-3.5 text-xs font-semibold"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {pulling ? "Pulling…" : `Pull into ${programCode}`}
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    onClick={() => setSelectedId(null)}
                    aria-label="Close document preview"
                    className="hidden h-8 w-8 rounded-md text-muted-foreground hover:text-foreground lg:inline-flex"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              {/* Collapsible Control/Citation Mapping Drawer Strip */}
              {configOpen && (
                <div className="shrink-0 space-y-3 border-b border-border bg-card px-5 py-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                        Map to control(s)
                      </Label>
                      <Input
                        value={pullControls}
                        onChange={(e) => setPullControls(e.target.value)}
                        placeholder="AC-2, IA-2"
                        className="h-8 rounded border-input bg-background px-2.5 font-mono text-xs md:text-xs"
                      />
                    </div>
                    <div>
                      <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                        800-53A Objective ID (optional)
                      </Label>
                      <Input
                        value={pullObjective}
                        onChange={(e) => setPullObjective(e.target.value)}
                        placeholder="AC-02a.[01]"
                        className="h-8 rounded border-input bg-background px-2.5 font-mono text-xs md:text-xs"
                      />
                    </div>
                    <div>
                      <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                        Requirement code (optional)
                      </Label>
                      <Input
                        value={pullReqCode}
                        onChange={(e) => setPullReqCode(e.target.value)}
                        placeholder="REQ-110"
                        className="h-8 rounded border-input bg-background px-2.5 font-mono text-xs md:text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                        Citation locator
                      </Label>
                      <Input
                        value={citationLocator}
                        onChange={(e) => setCitationLocator(e.target.value)}
                        className="h-8 rounded border-input bg-background px-2.5 text-xs md:text-xs"
                      />
                    </div>
                    <div>
                      <Label className="mb-1 block text-[11px] font-medium text-muted-foreground">
                        Quoted excerpt
                      </Label>
                      <Input
                        value={citationExcerpt}
                        onChange={(e) => setCitationExcerpt(e.target.value)}
                        className="h-8 rounded border-input bg-background px-2.5 text-xs md:text-xs"
                      />
                    </div>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-foreground">
                    <Checkbox
                      checked={alsoCreateReq}
                      onCheckedChange={(v) => setAlsoCreateReq(v === true)}
                    />
                    Also create a linked Program Requirement from this specification
                  </label>
                </div>
              )}

              {/* Independent Scrollable Document / Diagram Preview */}
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
                <div className="space-y-1">
                  <div className="text-[11.5px] font-medium text-muted-foreground">
                    {activeArtifact.project_space} · Modified {activeArtifact.last_modified} ·
                    Author {activeArtifact.author}
                  </div>
                  <h2 className="text-[17px] font-semibold leading-snug text-foreground">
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
      className="fixed inset-0 z-50 flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground"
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
