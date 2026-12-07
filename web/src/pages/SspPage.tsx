import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  GitCompare,
  History,
  MessageSquare,
  Plus,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { Dialog } from "../components/primitives/Dialog";
import { EditableProse, EditableSelect } from "../components/primitives/Editable";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { compareControlCodes, DOC_STATUSES, toSelectOptions } from "../lib/vocabulary";
import type { Control, SspBundleResp, SspRevision, SspSection } from "../types";

const SEC11_PAGE_SIZE = 25;

export function SspPage({ embedded = false }: { embedded?: boolean }) {
  const {
    activeProgramId,
    toast,
    bump,
    revision,
    navigate,
    searchParams,
    setSearchParams,
  } = useApp();

  const [bundle, setBundle] = useState<SspBundleResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeKey, setActiveKey] = useState<string>("s1");
  const [mode, setMode] = useState<"Editing" | "Suggesting" | "Viewing">("Editing");
  const [ctlSearch, setCtlSearch] = useState("");
  const [sec11Page, setSec11Page] = useState(0);
  const [sec11ShowAll, setSec11ShowAll] = useState(false);
  const [editingCtlId, setEditingCtlId] = useState<string | null>(null);
  const [ctlDraft, setCtlDraft] = useState("");

  // Modals & drawers
  const [revOpen, setRevOpen] = useState(false);
  const [revTitle, setRevTitle] = useState("");
  const [revSummary, setRevSummary] = useState("");

  const [compareOpen, setCompareOpen] = useState(false);
  const [cmpLeftId, setCmpLeftId] = useState("");
  const [cmpRightId, setCmpRightId] = useState("");
  const [cmpLeftSnap, setCmpLeftSnap] = useState<
    Array<{ section_key: string; title: string; content: string }>
  >([]);
  const [cmpRightSnap, setCmpRightSnap] = useState<
    Array<{ section_key: string; title: string; content: string }>
  >([]);

  const [newComment, setNewComment] = useState("");
  const [drafting, setDrafting] = useState(false);

  // Sync URL ?section= & ?control= deep links
  useEffect(() => {
    const qSec = searchParams.get("section");
    const qCtl = searchParams.get("control");
    if (qSec) setActiveKey(qSec);
    if (qCtl) {
      setActiveKey("s11");
      setCtlSearch(qCtl);
      setSec11Page(0);
    }
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void api
      .getSsp(activeProgramId)
      .then((res) => {
        if (cancelled) return;
        setBundle(res);
        if (res.revisions.length >= 2 && !cmpLeftId && !cmpRightId) {
          setCmpLeftId(res.revisions[1].id);
          setCmpRightId(res.revisions[0].id);
        } else if (res.revisions.length === 1 && !cmpRightId) {
          setCmpRightId(res.revisions[0].id);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load SSP");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProgramId, revision]);

  const sections = bundle?.sections ?? [];
  const revisions = bundle?.revisions ?? [];
  const signoffs = bundle?.signoffs ?? [];
  const comments = bundle?.comments ?? [];
  const live = bundle?.live_data;
  const readiness = bundle?.readiness;

  const activeSec: SspSection | null =
    sections.find((s) => s.section_key === activeKey) || sections[0] || null;

  const selectSection = (s: SspSection) => {
    setActiveKey(s.section_key);
    setSearchParams((prev) => {
      prev.set("section", s.section_key);
    });
  };

  const saveSectionPatch = async (patch: { content?: string; status?: string }, msg: string) => {
    if (!activeSec) return;
    if (mode === "Suggesting" && patch.content !== undefined) {
      try {
        await api.createSspComment(activeProgramId, {
          section_key: activeSec.section_key,
          body: `[Suggested Edit] ${patch.content.slice(0, 240)}`,
          author_role: "Reviewer",
        });
        toast("Submitted suggestion comment");
        bump();
      } catch (err) {
        toast((err as Error).message, "error");
      }
      return;
    }
    try {
      await api.updateSspSection(activeSec.id, {
        content: patch.content ?? activeSec.content,
        status: patch.status ?? activeSec.status,
      });
      toast(msg);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleCreateRevision = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createSspRevision(activeProgramId, {
        title: revTitle.trim() || undefined,
        status: "Draft",
        summary: revSummary.trim() || "Immutable SSP revision snapshot captured",
      });
      setRevOpen(false);
      setRevTitle("");
      setRevSummary("");
      toast(`Created ${created.title}`);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const openCompare = async () => {
    setCompareOpen(true);
    try {
      const [l, r] = await Promise.all([
        cmpLeftId ? api.getSspRevisionSnapshot(cmpLeftId) : Promise.resolve({ sections: [] }),
        cmpRightId ? api.getSspRevisionSnapshot(cmpRightId) : Promise.resolve({ sections: [] }),
      ]);
      setCmpLeftSnap(l.sections || []);
      setCmpRightSnap(r.sections || []);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to load revision snapshots", "error");
      setCmpLeftSnap([]);
      setCmpRightSnap([]);
    }
  };

  const section11Controls = useMemo(() => {
    const list: Control[] = [...(live?.controls || [])].sort((a, b) =>
      compareControlCodes(a.code, b.code),
    );
    const q = ctlSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.narrative.toLowerCase().includes(q),
    );
  }, [live?.controls, ctlSearch]);

  const sec11TotalPages = Math.max(1, Math.ceil(section11Controls.length / SEC11_PAGE_SIZE));
  const safeSec11Page = Math.min(sec11Page, sec11TotalPages - 1);
  const visibleSec11Controls = sec11ShowAll
    ? section11Controls
    : section11Controls.slice(
        safeSec11Page * SEC11_PAGE_SIZE,
        safeSec11Page * SEC11_PAGE_SIZE + SEC11_PAGE_SIZE,
      );

  const secComments = useMemo(
    () => comments.filter((c) => !activeSec || c.section_key === activeSec.section_key),
    [comments, activeSec],
  );

  const latestRev: SspRevision | null = revisions[0] || null;
  const latestSignoff = latestRev
    ? signoffs.find((s) => s.revision_id === latestRev.id)
    : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>{!embedded && <h1>System Security Plan</h1>}</div>
        <div className="flex flex-wrap items-center gap-2">
          {readiness && (
            <span className="num text-xs font-medium text-success">
              Readiness {readiness.overall_pct}% ({readiness.sections_ready}/
              {readiness.sections_total})
            </span>
          )}
          <div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-xs">
            {(["Editing", "Suggesting", "Viewing"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                  mode === m
                    ? "bg-info-soft font-semibold text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          {revisions.length > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={openCompare}>
              <GitCompare className="h-3.5 w-3.5" />
              Compare versions
            </Button>
          )}
          <Button variant="outline" size="sm" asChild>
            <a href={api.exportSspUrl(activeProgramId, "md")} download>
              <Download className="h-3.5 w-3.5" />
              Markdown
            </a>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <a href={api.exportSspUrl(activeProgramId, "json")} download>
              <Download className="h-3.5 w-3.5" />
              OSCAL JSON
            </a>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <a
              href={api.exportSspUrl(activeProgramId, "html")}
              target="_blank"
              rel="noreferrer"
            >
              <Download className="h-3.5 w-3.5" />
              Printable HTML
            </a>
          </Button>
          <Button type="button" size="sm" onClick={() => setRevOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Snapshot revision
          </Button>
        </div>
      </div>

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load System Security Plan</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {loading && !bundle ? (
        <div className="grid gap-5 lg:grid-cols-12">
          <Skeleton className="h-96 rounded-xl lg:col-span-4" />
          <Skeleton className="h-96 rounded-xl lg:col-span-8" />
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* 13-Section Outline Sidebar */}
          <div className="lg:col-span-4 space-y-4">
            <Card className="overflow-hidden py-0">
              <div className="border-b border-border bg-muted/50 px-4 py-2.5 text-xs font-semibold text-foreground">
                SP 800-18 Outline ({sections.length})
              </div>
              <div className="max-h-[430px] divide-y divide-border overflow-y-auto">
                {sections.map((s) => {
                  const active = activeSec?.id === s.id;
                  const sCmtCount = comments.filter(
                    (c) => c.section_key === s.section_key && !c.resolved,
                  ).length;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => selectSection(s)}
                      className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                        active ? "bg-info-soft/70 font-semibold text-primary" : "hover:bg-muted/40"
                      }`}
                    >
                      <span className="truncate">{s.title}</span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {sCmtCount > 0 && (
                          <Badge
                            variant="secondary"
                            className="num bg-warning-soft text-warning px-1.5 py-0 text-[10px]"
                          >
                            {sCmtCount}
                          </Badge>
                        )}
                        <StatusBadge label={s.status} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </Card>

            <Card className="py-4">
              <CardHeader className="px-4 pb-2">
                <CardTitle className="flex items-center gap-2 text-xs">
                  <History className="h-3.5 w-3.5 text-muted-foreground" />
                  Revisions &amp; Signatures ({revisions.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 px-4">
                {revisions.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border bg-muted/40 p-3 text-center text-xs text-muted-foreground">
                    No revisions captured yet.
                  </div>
                ) : (
                  revisions.map((r) => {
                    const so = signoffs.find((x) => x.revision_id === r.id);
                    return (
                      <div
                        key={r.id}
                        className="rounded-lg border border-border bg-muted/40 p-2.5 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{r.title}</span>
                          <StatusBadge label={r.status} />
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Rev {r.rev_number} · {r.created_by} · {r.created_at.slice(0, 10)}
                        </div>
                        {r.summary && (
                          <div className="text-[11px] text-muted-foreground">{r.summary}</div>
                        )}
                        <div className="flex flex-wrap gap-2 pt-0.5 text-[10.5px]">
                          <span
                            className={
                              so?.issm_signed_by
                                ? "text-success font-medium"
                                : "text-muted-foreground"
                            }
                          >
                            ISSM: {so?.issm_signed_by || "Unsigned"}
                          </span>
                          <span
                            className={
                              so?.ao_signed_by
                                ? "text-success font-medium"
                                : "text-muted-foreground"
                            }
                          >
                            AO: {so?.ao_signed_by || "Unsigned"}
                          </span>
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
          </div>

          {/* Active Section Workspace */}
          <div className="lg:col-span-8 space-y-4">
            {activeSec ? (
              <Card className="py-6">
                <CardContent className="space-y-4 px-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-foreground">{activeSec.title}</h2>
                      <p className="text-xs text-muted-foreground">
                        Updated by {activeSec.updated_by} · {activeSec.updated_at.slice(0, 10)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={drafting || mode === "Viewing"}
                        onClick={async () => {
                          setDrafting(true);
                          try {
                            const res = await api.draftSspNarrative(activeProgramId, {
                              section_key: activeSec.section_key,
                            });
                            await saveSectionPatch(
                              { content: res.draft },
                              "Context-grounded draft applied",
                            );
                          } catch (err) {
                            toast(
                              err instanceof Error ? err.message : "Failed to draft narrative",
                              "error",
                            );
                          } finally {
                            setDrafting(false);
                          }
                        }}
                        className="border-primary/30 bg-info-soft text-primary hover:bg-info-soft/80"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        Draft from live data
                      </Button>
                      <div className="w-36">
                        <EditableSelect
                          value={activeSec.status}
                          ariaLabel="SSP section status"
                          options={toSelectOptions(DOC_STATUSES)}
                          renderValue={(sel) => (
                            <StatusBadge label={sel?.label || activeSec.status} />
                          )}
                          onSave={(next) =>
                            saveSectionPatch({ status: next }, "Section status updated")
                          }
                        />
                      </div>
                    </div>
                  </div>

                  {mode === "Viewing" ? (
                    <div className="whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-4 text-sm text-foreground">
                      {activeSec.content}
                    </div>
                  ) : (
                    <EditableProse
                      value={activeSec.content}
                      ariaLabel={`SSP section content for ${activeSec.title}`}
                      rows={6}
                      placeholder="Write technical narrative for this SSP section…"
                      onSave={(next) =>
                        saveSectionPatch({ content: next }, `Saved ${activeSec.title}`)
                      }
                    />
                  )}

                  {/* Live Bound System Blocks by Section Key */}
                  {activeSec.section_key === "s2" && live && (
                    <div className="rounded-lg border border-info/30 bg-info-soft/40 p-4 text-xs space-y-1.5">
                      <div className="font-semibold text-foreground">
                        Live Bound FIPS 199 / CNSSI 1253 Categorization
                      </div>
                      <div className="flex flex-wrap gap-4 text-foreground">
                        <span>
                          Confidentiality: <strong>{live.program.confidentiality}</strong>
                        </span>
                        <span>
                          Integrity: <strong>{live.program.integrity}</strong>
                        </span>
                        <span>
                          Availability: <strong>{live.program.availability}</strong>
                        </span>
                        <span>
                          RMF Step: <strong>{live.program.rmf_step}</strong>
                        </span>
                      </div>
                    </div>
                  )}

                  {activeSec.section_key === "s3" && live && (
                    <div className="rounded-lg border border-border bg-muted/40 p-4 text-xs space-y-2">
                      <div className="font-semibold text-foreground">
                        Live Bound Key RMF Roles ({live.roles.length})
                      </div>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {live.roles.map((r, i) => (
                          <div
                            key={i}
                            className="flex items-center justify-between rounded bg-card px-2.5 py-1.5 border border-border"
                          >
                            <span className="font-medium text-foreground">{r.user_name}</span>
                            <span className="text-muted-foreground">{r.rmf_role}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeSec.section_key === "s5" && live && (
                    <div className="rounded-lg border border-border bg-muted/40 p-4 text-xs space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-foreground">
                          Live Boundary Architecture ({live.systems.length} Subsystems)
                        </span>
                        <button
                          type="button"
                          onClick={() => navigate("/boundary")}
                          className="font-semibold text-primary hover:underline cursor-pointer"
                        >
                          Open interactive diagram →
                        </button>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {live.systems.map((s) => (
                          <div key={s.id} className="rounded border border-border bg-card p-2">
                            <div className="font-mono font-semibold text-primary">{s.code}</div>
                            <div className="truncate font-medium text-foreground">{s.name}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {s.kind} · {s.status}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeSec.section_key === "s7" && live && (
                    <div className="rounded-lg border border-border bg-muted/40 p-4 text-xs space-y-2">
                      <div className="font-semibold text-foreground">
                        Live Bound Interconnections ({live.interconnections.length}) &amp; PPSM
                        Ports ({live.ppsm.length})
                      </div>
                      {live.interconnections.map((ic) => (
                        <div
                          key={ic.code}
                          className="flex flex-wrap items-center justify-between gap-2 rounded bg-card px-3 py-1.5 border border-border"
                        >
                          <span>
                            <strong>{ic.code}</strong> · {ic.partner_system} ({ic.agreement_type},{" "}
                            {ic.direction})
                          </span>
                          <StatusBadge label={ic.status} />
                        </div>
                      ))}
                      {live.ppsm.length > 0 && (
                        <div className="pt-1 font-mono text-[11px] text-muted-foreground">
                          Registered ports:{" "}
                          {live.ppsm
                            .map((p) => `${p.port}/${p.protocol} (${p.cal_level})`)
                            .join(" · ")}
                        </div>
                      )}
                    </div>
                  )}

                  {activeSec.section_key === "s9" && live && (
                    <div className="rounded-lg border border-border bg-muted/40 p-4 text-xs space-y-2">
                      <div className="font-semibold text-foreground">
                        Live ConMon Automation Schedule ({live.conmon.length})
                      </div>
                      <div className="max-h-44 space-y-1 overflow-y-auto">
                        {live.conmon.map((c) => (
                          <div
                            key={c.code}
                            className="flex items-center justify-between rounded bg-card px-2.5 py-1 border border-border"
                          >
                            <span>
                              <strong>{c.code}</strong> {c.title} ({c.frequency})
                            </span>
                            <span className="font-mono text-muted-foreground">
                              {c.control_code} · Next {c.next_due}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {activeSec.section_key === "s10" && live && (
                    <div className="rounded-lg border border-border bg-muted/40 p-4 text-xs space-y-1.5">
                      <div className="font-semibold text-foreground">
                        Bound Governance Policies ({live.policies.length})
                      </div>
                      {live.policies.map((p) => (
                        <div
                          key={p.code}
                          className="flex items-center justify-between rounded bg-card px-2.5 py-1 border border-border"
                        >
                          <span>
                            <strong>{p.code}</strong> {p.title} ({p.category})
                          </span>
                          <StatusBadge label={p.status} />
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Section 11: Full Control Implementation Statements */}
                  {activeSec.section_key === "s11" && (
                    <div className="space-y-3 border-t border-border pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-foreground">
                          Section 11 · Control Implementation Statements ({section11Controls.length}
                          )
                        </div>
                        <Input
                          value={ctlSearch}
                          onChange={(e) => {
                            setCtlSearch(e.target.value);
                            setSec11Page(0);
                          }}
                          placeholder="Filter controls e.g. SI-2, AC-2…"
                          className="h-8 w-60 text-xs"
                        />
                      </div>
                      <div className="max-h-[480px] space-y-2.5 overflow-y-auto pr-1">
                        {visibleSec11Controls.map((c) => {
                          const isEditingCtl = editingCtlId === c.id;
                          return (
                            <div
                              key={c.id}
                              className="rounded-lg border border-border bg-muted/40 p-3 text-xs space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate(`/controls/${encodeURIComponent(c.code)}`)
                                  }
                                  className="font-semibold text-primary hover:underline cursor-pointer text-left"
                                >
                                  <span className="font-mono mr-1.5">{c.code}</span>
                                  {c.title}
                                </button>
                                <div className="flex items-center gap-1.5">
                                  <StatusBadge label={c.implementation_status} />
                                  <StatusBadge label={c.assessment_status} />
                                  {mode === "Editing" && !isEditingCtl && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="xs"
                                      onClick={() => {
                                        setEditingCtlId(c.id);
                                        setCtlDraft(c.narrative);
                                      }}
                                    >
                                      Edit narrative
                                    </Button>
                                  )}
                                </div>
                              </div>
                              {c.parameter_values && (
                                <div className="font-mono text-[11px] text-primary">
                                  ODPs: {c.parameter_values}
                                </div>
                              )}
                              {isEditingCtl ? (
                                <div className="space-y-1.5 pt-1">
                                  <Textarea
                                    rows={3}
                                    value={ctlDraft}
                                    onChange={(e) => setCtlDraft(e.target.value)}
                                    className="text-xs bg-background"
                                  />
                                  <div className="flex justify-end gap-1.5">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="xs"
                                      onClick={() => setEditingCtlId(null)}
                                    >
                                      Cancel
                                    </Button>
                                    <Button
                                      type="button"
                                      size="xs"
                                      onClick={async () => {
                                        try {
                                          await api.updateControl(c.id, { narrative: ctlDraft });
                                          setEditingCtlId(null);
                                          toast(`Updated ${c.code} SSP narrative`);
                                          bump();
                                        } catch (err) {
                                          toast(
                                            err instanceof Error
                                              ? err.message
                                              : "Failed to save narrative",
                                            "error",
                                          );
                                        }
                                      }}
                                    >
                                      Save statement
                                    </Button>
                                  </div>
                                </div>
                              ) : (
                                <p className="text-muted-foreground whitespace-pre-wrap">
                                  {c.narrative || "No implementation statement recorded yet."}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      {section11Controls.length > SEC11_PAGE_SIZE && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 text-xs text-muted-foreground">
                          <span className="num">
                            {sec11ShowAll
                              ? `Showing all ${section11Controls.length} controls`
                              : `Showing ${safeSec11Page * SEC11_PAGE_SIZE + 1}–${Math.min(
                                  (safeSec11Page + 1) * SEC11_PAGE_SIZE,
                                  section11Controls.length,
                                )} of ${section11Controls.length}`}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {!sec11ShowAll && (
                              <>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  disabled={safeSec11Page === 0}
                                  onClick={() => setSec11Page((p) => Math.max(0, p - 1))}
                                >
                                  Previous
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  disabled={safeSec11Page >= sec11TotalPages - 1}
                                  onClick={() =>
                                    setSec11Page((p) => Math.min(sec11TotalPages - 1, p + 1))
                                  }
                                >
                                  Next
                                </Button>
                              </>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              onClick={() => setSec11ShowAll((v) => !v)}
                            >
                              {sec11ShowAll
                                ? "Paginate (25/page)"
                                : `Show all (${section11Controls.length})`}
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Section 13: Dual ISSM -> AO Sign-off */}
                  {activeSec.section_key === "s13" && latestRev && (
                    <div className="rounded-lg border border-success/30 bg-success-soft/40 p-4 text-xs space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 font-semibold text-foreground">
                          <ShieldCheck className="h-4 w-4 text-success" />
                          <span>Sign-Off Workflow · {latestRev.title}</span>
                        </div>
                        <StatusBadge label={latestRev.status} />
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="rounded border border-border bg-card p-3 space-y-1.5">
                          <div className="font-semibold text-foreground">
                            Step 1 · ISSM Technical Certification
                          </div>
                          <div className="text-muted-foreground">
                            {latestSignoff?.issm_signed_by
                              ? `Signed by ${latestSignoff.issm_signed_by} on ${latestSignoff.issm_signed_at.slice(0, 10)}`
                              : "Awaiting ISSM certification"}
                          </div>
                          <Button
                            type="button"
                            size="xs"
                            onClick={async () => {
                              try {
                                await api.signSspRevision(latestRev.id, "ISSM");
                                toast("ISSM signed active SSP revision");
                                bump();
                              } catch (err) {
                                toast(
                                  err instanceof Error
                                    ? err.message
                                    : "Failed to record ISSM signature",
                                  "error",
                                );
                              }
                            }}
                          >
                            Sign as ISSM
                          </Button>
                        </div>
                        <div className="rounded border border-border bg-card p-3 space-y-1.5">
                          <div className="font-semibold text-foreground">
                            Step 2 · Authorizing Official (AO)
                          </div>
                          <div className="text-muted-foreground">
                            {latestSignoff?.ao_signed_by
                              ? `Approved by ${latestSignoff.ao_signed_by} on ${latestSignoff.ao_signed_at.slice(0, 10)}`
                              : "Awaiting AO signature"}
                          </div>
                          <Button
                            type="button"
                            size="xs"
                            disabled={!latestSignoff?.issm_signed_by}
                            className="bg-success text-success-foreground hover:bg-success/90"
                            onClick={async () => {
                              try {
                                await api.signSspRevision(latestRev.id, "AO");
                                toast("AO approved and published SSP revision");
                                bump();
                              } catch (err) {
                                toast(
                                  err instanceof Error
                                    ? err.message
                                    : "Failed to record AO signature",
                                  "error",
                                );
                              }
                            }}
                          >
                            Sign &amp; Publish as AO
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Anchored Section Comments */}
                  <div className="space-y-2.5 border-t border-border pt-4">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <MessageSquare className="h-3.5 w-3.5 text-muted-foreground" />
                      <span>Section Review Comments ({secComments.length})</span>
                    </div>
                    {secComments.map((c) => (
                      <div
                        key={c.id}
                        className={`flex items-start justify-between gap-2 rounded-lg border p-2.5 text-xs ${
                          c.resolved
                            ? "border-border bg-muted/40 opacity-65"
                            : "border-border bg-card"
                        }`}
                      >
                        <div>
                          <div className="font-semibold text-foreground">
                            {c.author}{" "}
                            <span className="font-normal text-muted-foreground">
                              ({c.author_role})
                            </span>
                          </div>
                          <p className="mt-0.5 text-foreground">{c.body}</p>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={async () => {
                            try {
                              await api.toggleSspComment(c.id, !c.resolved);
                              bump();
                            } catch (err) {
                              toast(
                                err instanceof Error ? err.message : "Failed to update comment",
                                "error",
                              );
                            }
                          }}
                          className="shrink-0"
                        >
                          <CheckCircle2 className="h-3 w-3" />
                          {c.resolved ? "Reopen" : "Resolve"}
                        </Button>
                      </div>
                    ))}
                    <div className="flex gap-2">
                      <Input
                        value={newComment}
                        onChange={(e) => setNewComment(e.target.value)}
                        placeholder={`Add review comment on ${activeSec.section_key}…`}
                        className="h-8 min-w-0 flex-1 text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={async () => {
                          if (!newComment.trim()) return;
                          try {
                            await api.createSspComment(activeProgramId, {
                              section_key: activeSec.section_key,
                              body: newComment.trim(),
                            });
                            setNewComment("");
                            toast("Comment posted");
                            bump();
                          } catch (err) {
                            toast(
                              err instanceof Error ? err.message : "Failed to post comment",
                              "error",
                            );
                          }
                        }}
                      >
                        Post
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent className="p-8 text-center text-sm text-muted-foreground">
                  Select a section to edit.
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Snapshot Revision Modal */}
      <Dialog
        open={revOpen}
        onClose={() => setRevOpen(false)}
        title="Capture Immutable SSP Revision"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setRevOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="ssp-rev-form" size="sm">
              Create snapshot
            </Button>
          </>
        }
      >
        <form id="ssp-rev-form" onSubmit={handleCreateRevision} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ssp-rev-title" className="text-xs">
              Revision title
            </Label>
            <Input
              id="ssp-rev-title"
              type="text"
              value={revTitle}
              onChange={(e) => setRevTitle(e.target.value)}
              placeholder={`Revision ${revisions.length + 1} · Milestone C Authorization Package`}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ssp-rev-summary" className="text-xs">
              Summary
            </Label>
            <Textarea
              id="ssp-rev-summary"
              rows={3}
              value={revSummary}
              onChange={(e) => setRevSummary(e.target.value)}
              placeholder="Captures updated control narratives, ODP values, and Section 5 boundary diagrams."
            />
          </div>
        </form>
      </Dialog>

      {/* Compare Versions Diff Modal */}
      <Dialog
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="Compare SSP Revision Snapshots"
        footer={
          <Button type="button" size="sm" onClick={() => setCompareOpen(false)}>
            Close
          </Button>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="grid gap-2 sm:grid-cols-2">
            <Select
              ariaLabel="Baseline revision"
              value={cmpLeftId}
              onChange={async (id) => {
                setCmpLeftId(id);
                try {
                  const r = await api.getSspRevisionSnapshot(id);
                  setCmpLeftSnap(r.sections || []);
                } catch (err) {
                  toast(
                    err instanceof Error ? err.message : "Failed to load baseline snapshot",
                    "error",
                  );
                }
              }}
              options={revisions.map((r) => ({ value: r.id, label: r.title }))}
            />
            <Select
              ariaLabel="Target revision"
              value={cmpRightId}
              onChange={async (id) => {
                setCmpRightId(id);
                try {
                  const r = await api.getSspRevisionSnapshot(id);
                  setCmpRightSnap(r.sections || []);
                } catch (err) {
                  toast(
                    err instanceof Error ? err.message : "Failed to load target snapshot",
                    "error",
                  );
                }
              }}
              options={revisions.map((r) => ({ value: r.id, label: r.title }))}
            />
          </div>
          <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-border p-3">
            {sections.map((sec) => {
              const left =
                cmpLeftSnap.find((s) => s.section_key === sec.section_key)?.content ??
                "(not captured)";
              const right =
                cmpRightSnap.find((s) => s.section_key === sec.section_key)?.content ?? sec.content;
              const changed = left !== right;
              return (
                <div
                  key={sec.id}
                  className="rounded border border-border bg-muted/40 p-2 space-y-1"
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>{sec.title}</span>
                    <StatusBadge label={changed ? "Modified" : "Unchanged"} />
                  </div>
                  {changed && (
                    <div className="grid gap-2 sm:grid-cols-2 pt-1">
                      <div className="rounded bg-danger-soft/70 p-2 text-danger whitespace-pre-wrap">
                        {left}
                      </div>
                      <div className="rounded bg-success-soft/70 p-2 text-success whitespace-pre-wrap">
                        {right}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </Dialog>
    </div>
  );
}
