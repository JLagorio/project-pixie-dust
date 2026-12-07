import React, { useEffect, useMemo, useState } from "react";
import {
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
import { compareControlCodes, DOC_STATUSES, toSelectOptions } from "../lib/vocabulary";
import type { Control, SspBundleResp, SspRevision, SspSection } from "../types";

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
  const [activeKey, setActiveKey] = useState<string>("s1");
  const [mode, setMode] = useState<"Editing" | "Suggesting" | "Viewing">("Editing");
  const [ctlSearch, setCtlSearch] = useState("");
  const [editingCtlId, setEditingCtlId] = useState<string | null>(null);
  const [ctlDraft, setCtlDraft] = useState("");

  // Modals & drawers
  const [revOpen, setRevOpen] = useState(false);
  const [revTitle, setRevTitle] = useState("");
  const [revSummary, setRevSummary] = useState("");

  const [compareOpen, setCompareOpen] = useState(false);
  const [cmpLeftId, setCmpLeftId] = useState("");
  const [cmpRightId, setCmpRightId] = useState("");
  const [cmpLeftSnap, setCmpLeftSnap] = useState<Array<{ section_key: string; title: string; content: string }>>([]);
  const [cmpRightSnap, setCmpRightSnap] = useState<Array<{ section_key: string; title: string; content: string }>>([]);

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
    }
  }, [searchParams]);

  useEffect(() => {
    void api.getSsp(activeProgramId).then((res) => {
      setBundle(res);
      if (res.revisions.length >= 2 && !cmpLeftId && !cmpRightId) {
        setCmpLeftId(res.revisions[1].id);
        setCmpRightId(res.revisions[0].id);
      } else if (res.revisions.length === 1 && !cmpRightId) {
        setCmpRightId(res.revisions[0].id);
      }
    });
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
      await api.createSspComment(activeProgramId, {
        section_key: activeSec.section_key,
        body: `[Suggested Edit] ${patch.content.slice(0, 240)}`,
        author_role: "Reviewer",
      });
      toast("Submitted suggestion comment");
      bump();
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
    } catch {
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
        <div>
          {!embedded && <h1>System Security Plan</h1>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {readiness && (
            <span className="num text-xs font-medium text-[#0b7a53]">
              Readiness {readiness.overall_pct}% ({readiness.sections_ready}/{readiness.sections_total})
            </span>
          )}
          <div className="inline-flex rounded-lg border border-[#d6dae2] bg-white p-0.5 text-xs">
            {(["Editing", "Suggesting", "Viewing"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded-md px-2.5 py-1 transition cursor-pointer ${
                  mode === m
                    ? "bg-[#eef4ff] font-semibold text-[#0b5cff]"
                    : "text-[#5e6370] hover:text-[#1f2128]"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          {revisions.length > 0 && (
            <button
              type="button"
              onClick={openCompare}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d6dae2] bg-white px-3 text-xs font-medium text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#fafbfc] cursor-pointer"
            >
              <GitCompare className="h-3.5 w-3.5" />
              Compare versions
            </button>
          )}
          <a
            href={`/api/programs/${encodeURIComponent(activeProgramId)}/ssp/export/md`}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 text-xs font-medium text-[#1f2128] hover:bg-[#f6f7f8]"
          >
            <Download className="h-3.5 w-3.5" />
            Markdown
          </a>
          <a
            href={`/api/programs/${encodeURIComponent(activeProgramId)}/ssp/export/oscal`}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 text-xs font-medium text-[#1f2128] hover:bg-[#f6f7f8]"
          >
            <Download className="h-3.5 w-3.5" />
            OSCAL JSON
          </a>
          <a
            href={`/api/programs/${encodeURIComponent(activeProgramId)}/ssp/export/html`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 text-xs font-medium text-[#1f2128] hover:bg-[#f6f7f8]"
          >
            <Download className="h-3.5 w-3.5" />
            Printable HTML
          </a>
          <button
            type="button"
            onClick={() => setRevOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Snapshot revision
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* 13-Section Outline Sidebar */}
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700">
              SP 800-18 Outline ({sections.length})
            </div>
            <div className="max-h-[430px] divide-y divide-slate-100 overflow-y-auto">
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
                      active ? "bg-blue-50/70 font-semibold text-blue-900" : "hover:bg-slate-50"
                    }`}
                  >
                    <span className="truncate">{s.title}</span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {sCmtCount > 0 && (
                        <span className="num rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                          {sCmtCount}
                        </span>
                      )}
                      <StatusBadge label={s.status} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <History className="h-3.5 w-3.5 text-slate-500" />
              Revisions &amp; Signatures ({revisions.length})
            </div>
            <div className="space-y-2">
              {revisions.map((r) => {
                const so = signoffs.find((x) => x.revision_id === r.id);
                return (
                  <div key={r.id} className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{r.title}</span>
                      <StatusBadge label={r.status} />
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Rev {r.rev_number} · {r.created_by} · {r.created_at.slice(0, 10)}
                    </div>
                    {r.summary && <div className="text-[11px] text-slate-600">{r.summary}</div>}
                    <div className="flex flex-wrap gap-2 pt-0.5 text-[10.5px]">
                      <span className={so?.issm_signed_by ? "text-emerald-700 font-medium" : "text-slate-400"}>
                        ISSM: {so?.issm_signed_by || "Unsigned"}
                      </span>
                      <span className={so?.ao_signed_by ? "text-emerald-700 font-medium" : "text-slate-400"}>
                        AO: {so?.ao_signed_by || "Unsigned"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Active Section Workspace */}
        <div className="lg:col-span-8 space-y-4">
          {activeSec ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">{activeSec.title}</h2>
                  <p className="text-xs text-slate-400">
                    Updated by {activeSec.updated_by} · {activeSec.updated_at.slice(0, 10)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={drafting || mode === "Viewing"}
                    onClick={async () => {
                      setDrafting(true);
                      try {
                        const res = await api.draftSspNarrative(activeProgramId, {
                          section_key: activeSec.section_key,
                        });
                        await saveSectionPatch({ content: res.draft }, "Context-grounded draft applied");
                      } finally {
                        setDrafting(false);
                      }
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-3 text-xs font-medium text-indigo-700 hover:bg-indigo-100 cursor-pointer disabled:opacity-45"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Draft from live data
                  </button>
                  <div className="w-36">
                    <EditableSelect
                      value={activeSec.status}
                      ariaLabel="SSP section status"
                      options={toSelectOptions(["Draft", "Reviewed", "Approved", ...DOC_STATUSES])}
                      renderValue={(sel) => <StatusBadge label={sel?.label || activeSec.status} />}
                      onSave={(next) => saveSectionPatch({ status: next }, "Section status updated")}
                    />
                  </div>
                </div>
              </div>

              {mode === "Viewing" ? (
                <div className="whitespace-pre-wrap rounded-lg border border-slate-100 bg-slate-50 p-4 text-sm text-slate-800">
                  {activeSec.content}
                </div>
              ) : (
                <EditableProse
                  value={activeSec.content}
                  ariaLabel={`SSP section content for ${activeSec.title}`}
                  rows={6}
                  placeholder="Write technical narrative for this SSP section…"
                  onSave={(next) => saveSectionPatch({ content: next }, `Saved ${activeSec.title}`)}
                />
              )}

              {/* Live Bound System Blocks by Section Key */}
              {activeSec.section_key === "s2" && live && (
                <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 text-xs space-y-1.5">
                  <div className="font-semibold text-slate-900">
                    Live Bound FIPS 199 / CNSSI 1253 Categorization
                  </div>
                  <div className="flex flex-wrap gap-4 text-slate-700">
                    <span>Confidentiality: <strong>{live.program.confidentiality}</strong></span>
                    <span>Integrity: <strong>{live.program.integrity}</strong></span>
                    <span>Availability: <strong>{live.program.availability}</strong></span>
                    <span>RMF Step: <strong>{live.program.rmf_step}</strong></span>
                  </div>
                </div>
              )}

              {activeSec.section_key === "s3" && live && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                  <div className="font-semibold text-slate-900">
                    Live Bound Key RMF Roles ({live.roles.length})
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {live.roles.map((r, i) => (
                      <div key={i} className="flex items-center justify-between rounded bg-white px-2.5 py-1.5 border border-slate-100">
                        <span className="font-medium text-slate-900">{r.user_name}</span>
                        <span className="text-slate-500">{r.rmf_role}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeSec.section_key === "s5" && live && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      Live Boundary Architecture ({live.systems.length} Subsystems)
                    </span>
                    <button
                      type="button"
                      onClick={() => navigate("/boundary")}
                      className="font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                    >
                      Open interactive diagram →
                    </button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {live.systems.map((s) => (
                      <div key={s.id} className="rounded border border-slate-200 bg-white p-2">
                        <div className="font-mono font-semibold text-[#0b5cff]">{s.code}</div>
                        <div className="truncate font-medium text-slate-900">{s.name}</div>
                        <div className="text-[11px] text-slate-500">{s.kind} · {s.status}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeSec.section_key === "s7" && live && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                  <div className="font-semibold text-slate-900">
                    Live Bound Interconnections ({live.interconnections.length}) &amp; PPSM Ports ({live.ppsm.length})
                  </div>
                  {live.interconnections.map((ic) => (
                    <div key={ic.code} className="flex flex-wrap items-center justify-between gap-2 rounded bg-white px-3 py-1.5 border border-slate-100">
                      <span><strong>{ic.code}</strong> · {ic.partner_system} ({ic.agreement_type}, {ic.direction})</span>
                      <StatusBadge label={ic.status} />
                    </div>
                  ))}
                  {live.ppsm.length > 0 && (
                    <div className="pt-1 font-mono text-[11px] text-slate-600">
                      Registered ports: {live.ppsm.map((p) => `${p.port}/${p.protocol} (${p.cal_level})`).join(" · ")}
                    </div>
                  )}
                </div>
              )}

              {activeSec.section_key === "s9" && live && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                  <div className="font-semibold text-slate-900">
                    Live ConMon Automation Schedule ({live.conmon.length})
                  </div>
                  <div className="max-h-44 space-y-1 overflow-y-auto">
                    {live.conmon.map((c) => (
                      <div key={c.code} className="flex items-center justify-between rounded bg-white px-2.5 py-1 border border-slate-100">
                        <span><strong>{c.code}</strong> {c.title} ({c.frequency})</span>
                        <span className="font-mono text-slate-500">{c.control_code} · Next {c.next_due}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeSec.section_key === "s10" && live && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-1.5">
                  <div className="font-semibold text-slate-900">
                    Bound Governance Policies ({live.policies.length})
                  </div>
                  {live.policies.map((p) => (
                    <div key={p.code} className="flex items-center justify-between rounded bg-white px-2.5 py-1 border border-slate-100">
                      <span><strong>{p.code}</strong> {p.title} ({p.category})</span>
                      <StatusBadge label={p.status} />
                    </div>
                  ))}
                </div>
              )}

              {/* Section 11: Full Control Implementation Statements */}
              {activeSec.section_key === "s11" && (
                <div className="space-y-3 border-t border-slate-200 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-900">
                      Section 11 · Control Implementation Statements ({section11Controls.length})
                    </div>
                    <input
                      value={ctlSearch}
                      onChange={(e) => setCtlSearch(e.target.value)}
                      placeholder="Filter controls e.g. SI-2, AC-2…"
                      className="w-60 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div className="max-h-[440px] space-y-2.5 overflow-y-auto pr-1">
                    {section11Controls.slice(0, 120).map((c) => {
                      const isEditingCtl = editingCtlId === c.id;
                      return (
                        <div key={c.id} className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => navigate(`/controls/${encodeURIComponent(c.code)}`)}
                              className="font-semibold text-[#0b5cff] hover:underline cursor-pointer text-left"
                            >
                              <span className="font-mono mr-1.5">{c.code}</span>
                              {c.title}
                            </button>
                            <div className="flex items-center gap-1.5">
                              <StatusBadge label={c.implementation_status} />
                              <StatusBadge label={c.assessment_status} />
                              {mode === "Editing" && !isEditingCtl && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCtlId(c.id);
                                    setCtlDraft(c.narrative);
                                  }}
                                  className="rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
                                >
                                  Edit narrative
                                </button>
                              )}
                            </div>
                          </div>
                          {c.parameter_values && (
                            <div className="font-mono text-[11px] text-blue-700">
                              ODPs: {c.parameter_values}
                            </div>
                          )}
                          {isEditingCtl ? (
                            <div className="space-y-1.5 pt-1">
                              <textarea
                                rows={3}
                                value={ctlDraft}
                                onChange={(e) => setCtlDraft(e.target.value)}
                                className="w-full rounded border border-blue-400 bg-white p-2 text-xs focus:outline-none"
                              />
                              <div className="flex justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingCtlId(null)}
                                  className="rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await api.updateControl(c.id, { narrative: ctlDraft });
                                    setEditingCtlId(null);
                                    toast(`Updated ${c.code} SSP narrative`);
                                    bump();
                                  }}
                                  className="rounded bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer"
                                >
                                  Save statement
                                </button>
                              </div>
                            </div>
                          ) : (
                            <p className="text-slate-700 whitespace-pre-wrap">
                              {c.narrative || "No implementation statement recorded yet."}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Section 13: Dual ISSM -> AO Sign-off */}
              {activeSec.section_key === "s13" && latestRev && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-4 text-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                      <ShieldCheck className="h-4 w-4 text-emerald-600" />
                      <span>Sign-Off Workflow · {latestRev.title}</span>
                    </div>
                    <StatusBadge label={latestRev.status} />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="rounded border border-slate-200 bg-white p-3 space-y-1.5">
                      <div className="font-semibold text-slate-800">Step 1 · ISSM Technical Certification</div>
                      <div className="text-slate-500">
                        {latestSignoff?.issm_signed_by
                          ? `Signed by ${latestSignoff.issm_signed_by} on ${latestSignoff.issm_signed_at.slice(0, 10)}`
                          : "Awaiting ISSM certification"}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.signSspRevision(latestRev.id, "ISSM");
                          toast("ISSM signed active SSP revision");
                          bump();
                        }}
                        className="rounded-lg bg-blue-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-blue-700 cursor-pointer"
                      >
                        Sign as ISSM
                      </button>
                    </div>
                    <div className="rounded border border-slate-200 bg-white p-3 space-y-1.5">
                      <div className="font-semibold text-slate-800">Step 2 · Authorizing Official (AO)</div>
                      <div className="text-slate-500">
                        {latestSignoff?.ao_signed_by
                          ? `Approved by ${latestSignoff.ao_signed_by} on ${latestSignoff.ao_signed_at.slice(0, 10)}`
                          : "Awaiting AO signature"}
                      </div>
                      <button
                        type="button"
                        disabled={!latestSignoff?.issm_signed_by}
                        onClick={async () => {
                          await api.signSspRevision(latestRev.id, "AO");
                          toast("AO approved and published SSP revision");
                          bump();
                        }}
                        className="rounded-lg bg-emerald-600 px-3 py-1 text-[11px] font-medium text-white hover:bg-emerald-700 cursor-pointer disabled:opacity-45"
                      >
                        Sign &amp; Publish as AO
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Anchored Section Comments */}
              <div className="space-y-2.5 border-t border-slate-100 pt-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <MessageSquare className="h-3.5 w-3.5 text-slate-500" />
                  <span>Section Review Comments ({secComments.length})</span>
                </div>
                {secComments.map((c) => (
                  <div
                    key={c.id}
                    className={`flex items-start justify-between gap-2 rounded-lg border p-2.5 text-xs ${
                      c.resolved ? "border-slate-100 bg-slate-50 opacity-65" : "border-slate-200 bg-white"
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-slate-900">
                        {c.author} <span className="font-normal text-slate-500">({c.author_role})</span>
                      </div>
                      <p className="mt-0.5 text-slate-700">{c.body}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.toggleSspComment(c.id, !c.resolved);
                        bump();
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {c.resolved ? "Reopen" : "Resolve"}
                    </button>
                  </div>
                ))}
                <div className="flex gap-2">
                  <input
                    value={newComment}
                    onChange={(e) => setNewComment(e.target.value)}
                    placeholder={`Add review comment on ${activeSec.section_key}…`}
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!newComment.trim()) return;
                      await api.createSspComment(activeProgramId, {
                        section_key: activeSec.section_key,
                        body: newComment.trim(),
                      });
                      setNewComment("");
                      toast("Comment posted");
                      bump();
                    }}
                    className="rounded-lg bg-[#0b5cff] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
                  >
                    Post
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
              Select a section to edit.
            </div>
          )}
        </div>
      </div>

      {/* Snapshot Revision Modal */}
      <Dialog
        open={revOpen}
        onClose={() => setRevOpen(false)}
        title="Capture Immutable SSP Revision"
        footer={
          <>
            <button type="button" onClick={() => setRevOpen(false)} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">
              Cancel
            </button>
            <button type="submit" form="ssp-rev-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer">
              Create snapshot
            </button>
          </>
        }
      >
        <form id="ssp-rev-form" onSubmit={handleCreateRevision} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Revision title</label>
            <input
              type="text"
              value={revTitle}
              onChange={(e) => setRevTitle(e.target.value)}
              placeholder={`Revision ${revisions.length + 1} · Milestone C Authorization Package`}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Summary</label>
            <textarea
              rows={3}
              value={revSummary}
              onChange={(e) => setRevSummary(e.target.value)}
              placeholder="Captures updated control narratives, ODP values, and Section 5 boundary diagrams."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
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
          <button type="button" onClick={() => setCompareOpen(false)} className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#0a4fdb] cursor-pointer">
            Close
          </button>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="grid gap-2 sm:grid-cols-2">
            <Select
              ariaLabel="Baseline revision"
              value={cmpLeftId}
              onChange={async (id) => {
                setCmpLeftId(id);
                const r = await api.getSspRevisionSnapshot(id);
                setCmpLeftSnap(r.sections || []);
              }}
              options={revisions.map((r) => ({ value: r.id, label: r.title }))}
            />
            <Select
              ariaLabel="Target revision"
              value={cmpRightId}
              onChange={async (id) => {
                setCmpRightId(id);
                const r = await api.getSspRevisionSnapshot(id);
                setCmpRightSnap(r.sections || []);
              }}
              options={revisions.map((r) => ({ value: r.id, label: r.title }))}
            />
          </div>
          <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-3">
            {sections.map((sec) => {
              const left = cmpLeftSnap.find((s) => s.section_key === sec.section_key)?.content ?? "(not captured)";
              const right = cmpRightSnap.find((s) => s.section_key === sec.section_key)?.content ?? sec.content;
              const changed = left !== right;
              return (
                <div key={sec.id} className="rounded border border-slate-100 bg-slate-50 p-2 space-y-1">
                  <div className="flex items-center justify-between font-semibold">
                    <span>{sec.title}</span>
                    <StatusBadge label={changed ? "Modified" : "Unchanged"} />
                  </div>
                  {changed && (
                    <div className="grid gap-2 sm:grid-cols-2 pt-1">
                      <div className="rounded bg-rose-50/70 p-2 text-rose-900 whitespace-pre-wrap">{left}</div>
                      <div className="rounded bg-emerald-50/70 p-2 text-emerald-900 whitespace-pre-wrap">{right}</div>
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
