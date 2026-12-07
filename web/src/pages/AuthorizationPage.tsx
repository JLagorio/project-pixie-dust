import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  Lock,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { AuthorizationBundle, ChangeImpact, PackageShare } from "../types";
import { DataTable, type ColumnDef } from "../components/primitives/DataTable";
import { DatePicker } from "../components/primitives/DatePicker";
import { Dialog } from "../components/primitives/Dialog";
import { EditableDate, EditableProse, EditableSelect, EditableText } from "../components/primitives/Editable";
import { LineTabs } from "../components/primitives/LineTabs";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";

type AuthTab = "decision" | "package-room" | "sia";

export function AuthorizationPage({ initialTab = "decision" }: { initialTab?: AuthTab }) {
  const { activeProgramId, revision, bump, toast, navigate } = useApp();
  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [bundle, setBundle] = useState<AuthorizationBundle | null>(null);

  const [shareOpen, setShareOpen] = useState(false);
  const [sOrg, setSOrg] = useState("");
  const [sEmail, setSEmail] = useState("");
  const [sScope, setSScope] = useState("Full Authorization Package (SSP + SAR + POA&M)");
  const [sExpires, setSExpires] = useState("2027-06-30");

  const [chgOpen, setChgOpen] = useState(false);
  const [cTitle, setCTitle] = useState("");
  const [cType, setCType] = useState("Software / Patch");
  const [cImpact, setCImpact] = useState("Moderate");
  const [cCtls, setCCtls] = useState("CM-2, SI-2");
  const [cNote, setCNote] = useState("");
  const [ledger, setLedger] = useState<{
    decisions: Array<{
      id: string;
      gate_id: string;
      decision_type: string;
      status: string;
      ao_name: string;
      issued_on: string;
      expires_on: string;
      conditions_summary: string;
      created_at: string;
    }>;
    conditions: Array<{
      id: string;
      code: string;
      description: string;
      poam_code: string;
      due_date: string;
      status: string;
    }>;
  }>({ decisions: [], conditions: [] });
  const [condDesc, setCondDesc] = useState("");
  const [condPoam, setCondPoam] = useState("");
  const [condDue, setCondDue] = useState("");
  const [condBusy, setCondBusy] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    void Promise.all([
      api.getAuthorization(activeProgramId),
      api.getAuthLedger(activeProgramId).catch(() => ({ decisions: [], conditions: [] })),
    ])
      .then(([res, led]) => {
        setBundle(res);
        setLedger(led);
      })
      .catch(() => {});
  }, [activeProgramId, revision]);

  const switchTab = (next: AuthTab) => {
    setTab(next);
    if (next === "package-room") navigate("/package-room");
    else if (next === "sia") navigate("/sia");
    else navigate("/authorization");
  };

  const saveDecisionPatch = async (patch: Record<string, string>, msg: string) => {
    if (!bundle) return;
    try {
      await api.updateAuthorization(activeProgramId, {
        decision_type: patch.decision_type ?? bundle.package.decision_type,
        decision_status: patch.decision_status ?? bundle.package.decision_status,
        ao_name: patch.ao_name ?? bundle.package.ao_name,
        sca_recommendation: patch.sca_recommendation ?? bundle.package.sca_recommendation,
        issued_on: patch.issued_on ?? bundle.package.issued_on ?? "2026-11-15",
        expires_on: patch.expires_on ?? bundle.package.expires_on ?? "2029-11-15",
        conditions: patch.conditions ?? bundle.package.conditions,
      });
      bump();
      toast(msg);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleGrantShare = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createShare(activeProgramId, {
        recipient_org: sOrg,
        recipient_email: sEmail,
        access_scope: sScope,
        expires_on: sExpires,
      });
      setShareOpen(false);
      setSOrg("");
      setSEmail("");
      bump();
      toast(`Granted Package Room access to ${created.recipient_org}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleReportChange = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const ctls = cCtls.split(",").map((s) => s.trim()).filter(Boolean);
      const created = await api.createChange(activeProgramId, {
        title: cTitle,
        change_type: cType,
        impact_level: cImpact,
        affected_controls: ctls,
        decision_note: cNote,
      });
      setChgOpen(false);
      setCTitle("");
      setCNote("");
      bump();
      toast(`Logged SIA change ${created.code}`);
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const shareCols: ColumnDef<PackageShare>[] = [
    {
      key: "org",
      header: "Recipient",
      sortValue: (s) => s.recipient_org,
      render: (s) => <span className="font-semibold text-slate-900">{s.recipient_org}</span>,
    },
    {
      key: "email",
      header: "Email",
      sortValue: (s) => s.recipient_email,
      render: (s) => <span className="text-xs text-slate-600">{s.recipient_email}</span>,
    },
    { key: "scope", header: "Access scope", render: (s) => <span className="text-xs text-slate-700">{s.access_scope}</span> },
    { key: "exp", header: "Expires", sortValue: (s) => s.expires_on, render: (s) => <span className="text-xs text-slate-600">{s.expires_on}</span> },
    { key: "status", header: "Status", sortValue: (s) => s.status, render: (s) => <StatusBadge label={s.status} /> },
    {
      key: "act",
      header: "Revoke",
      align: "right",
      render: (s) => (
        <button
          type="button"
          onClick={async (e) => {
            e.stopPropagation();
            await api.deleteShare(s.id);
            bump();
            toast(`Revoked access for ${s.recipient_org}`);
          }}
          aria-label={`Revoke ${s.recipient_org}`}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      ),
    },
  ];

  const changeCols: ColumnDef<ChangeImpact>[] = [
    {
      key: "title",
      header: "Change / Delta",
      sortValue: (c) => c.title,
      render: (c) => <span className="font-semibold text-slate-900">{c.title}</span>,
    },
    {
      key: "type",
      header: "Type",
      nowrap: true,
      sortValue: (c) => c.change_type,
      render: (c) => <span className="text-xs text-slate-600">{c.change_type}</span>,
    },
    {
      key: "controls",
      header: "Controls",
      render: (c) => (
        <span className="font-mono text-xs text-slate-700">
          {c.affected_controls.join(", ") || "—"}
        </span>
      ),
    },
    { key: "impact", header: "Impact", nowrap: true, sortValue: (c) => c.impact_level, render: (c) => <StatusBadge label={c.impact_level} /> },
    { key: "status", header: "SIA Decision", nowrap: true, sortValue: (c) => c.sia_status, render: (c) => <StatusBadge label={c.sia_status} /> },
    {
      key: "act",
      header: "Evaluate SIA",
      align: "right",
      nowrap: true,
      render: (c) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          {c.sia_status === "Pending SIA" && (
            <>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.updateChange(c.id, { sia_status: "Approved (No Re-ATO)" });
                    bump();
                    toast(`Approved SIA for ${c.code}`);
                  } catch (err) {
                    toast(err instanceof Error ? err.message : "Failed to update SIA", "error");
                  }
                }}
                className="shrink-0 whitespace-nowrap rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
              >
                Approve SIA
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await api.updateChange(c.id, { sia_status: "Requires Re-Assessment" });
                    bump();
                    toast(`Flagged ${c.code} for SCA re-assessment`);
                  } catch (err) {
                    toast(err instanceof Error ? err.message : "Failed to update SIA", "error");
                  }
                }}
                className="shrink-0 whitespace-nowrap rounded-md border border-[#d6dae2] bg-white px-2.5 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50 cursor-pointer"
              >
                Trigger Re-Test
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Authorization</h1>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/programs/${encodeURIComponent(activeProgramId)}/ssp/export/oscal`}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d6dae2] bg-white px-3 text-[12.5px] font-medium text-[#1f2128] hover:border-[#bcc2cf] hover:bg-[#fafbfc]"
          >
            <Download className="h-3.5 w-3.5 text-[#5e6370]" />
            Export OSCAL
          </a>
          {tab === "package-room" && (
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Grant access
            </button>
          )}
          {tab === "sia" && (
            <button
              type="button"
              onClick={() => setChgOpen(true)}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#0b5cff] px-3 text-[12.5px] font-medium text-white hover:bg-[#0a4fdb] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Report change
            </button>
          )}
        </div>
      </div>

      <LineTabs
        ariaLabel="Authorization views"
        tabs={[
          { id: "decision" as AuthTab, label: "ATO decision" },
          { id: "package-room" as AuthTab, label: "Package room", count: bundle?.shares.length || 0 },
          { id: "sia" as AuthTab, label: "Change SIA", count: bundle?.changes.length || 0 },
        ]}
        active={tab}
        onChange={switchTab}
      />

      {tab === "decision" && bundle && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Authorization Readiness</h2>
                <span className="text-sm font-bold text-blue-700">{bundle.package.readiness_pct}%</span>
              </div>
              <div className="space-y-3">
                {bundle.checklist.map((item) => (
                  <div key={item.key} className="flex items-start gap-2.5 rounded-lg border border-slate-100 bg-slate-50 p-3">
                    {item.ready ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900">{item.label}</div>
                      <div className="text-[11px] text-slate-500">{item.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="min-w-0 lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Authorizing Official Determination</h2>
                  <p className="text-[11.5px] text-slate-500">Click any field to update · Auto-saves immediately</p>
                </div>
                <StatusBadge label={bundle.package.decision_status} />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <div className="mb-1 text-xs font-medium text-slate-500">Decision type</div>
                  <EditableSelect
                    ariaLabel="Decision type"
                    value={bundle.package.decision_type}
                    onSave={(next) => saveDecisionPatch({ decision_type: next }, "Decision type updated")}
                    options={[
                      { value: "ATO", label: "ATO" },
                      { value: "IATT", label: "IATT" },
                      { value: "IATT -> ATO", label: "IATT → ATO" },
                      { value: "ATO with Conditions", label: "ATO with Conditions" },
                      { value: "DATO", label: "DATO" },
                    ]}
                  />
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-slate-500">Status</div>
                  <EditableSelect
                    ariaLabel="Decision status"
                    value={bundle.package.decision_status}
                    onSave={(next) => saveDecisionPatch({ decision_status: next }, "Authorization status updated")}
                    renderValue={(sel) => <StatusBadge label={sel?.label || bundle.package.decision_status} />}
                    options={["In Preparation", "In Assessment", "Authorized", "Conditioned", "Denied"].map((v) => ({
                      value: v,
                      label: v,
                    }))}
                  />
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-slate-500">Authorizing Official</div>
                  <EditableText
                    value={bundle.package.ao_name}
                    ariaLabel="Authorizing Official"
                    onSave={(next) => saveDecisionPatch({ ao_name: next }, "Authorizing Official updated")}
                  />
                </div>
              </div>
              <div>
                <div className="mb-1 text-xs font-medium text-slate-500">SCA Recommendation</div>
                <EditableText
                  value={bundle.package.sca_recommendation}
                  ariaLabel="SCA Recommendation"
                  placeholder="Click to enter SCA recommendation…"
                  onSave={(next) => saveDecisionPatch({ sca_recommendation: next }, "SCA recommendation saved")}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1 text-xs font-medium text-slate-500">Issued date</div>
                  <EditableDate
                    value={bundle.package.issued_on || "2026-11-15"}
                    ariaLabel="Authorization issued date"
                    onSave={(next) => saveDecisionPatch({ issued_on: next }, "Issued date saved")}
                  />
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-slate-500">Expiration date</div>
                  <EditableDate
                    value={bundle.package.expires_on || "2029-11-15"}
                    ariaLabel="Authorization expiration date"
                    onSave={(next) => saveDecisionPatch({ expires_on: next }, "Expiration date saved")}
                  />
                </div>
              </div>
              <div>
                <div className="mb-1 text-xs font-medium text-slate-500">Conditions / AO Stipulations</div>
                <EditableProse
                  value={bundle.package.conditions}
                  ariaLabel="Conditions or AO stipulations"
                  rows={3}
                  placeholder="Click to record AO stipulations or conditions…"
                  onSave={(next) => saveDecisionPatch({ conditions: next }, "Conditions saved")}
                />
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Conditions of Authorization ({ledger.conditions.length})
                  </h2>
                  <p className="text-xs text-slate-500">
                    Track AO stipulations tied to POA&amp;M milestones and closure dates.
                  </p>
                </div>
              </div>
              {ledger.conditions.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                  No structured conditions recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {ledger.conditions.map((c) => {
                    const nextStatus = c.status === "Satisfied" ? "Open" : "Satisfied";
                    return (
                      <div key={c.id} className="flex items-start justify-between gap-3 py-2.5 text-xs">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-semibold text-blue-700">{c.code}</span>
                            {c.poam_code && (
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10.5px] text-slate-600">
                                {c.poam_code}
                              </span>
                            )}
                            {c.due_date && (
                              <span className="text-[11px] text-slate-500">Due {c.due_date}</span>
                            )}
                          </div>
                          <div className="mt-1 text-slate-800">{c.description}</div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.updateAuthCondition(c.id, nextStatus);
                              toast(`Condition ${c.code} marked ${nextStatus}`);
                              bump();
                            } catch (err) {
                              toast(err instanceof Error ? err.message : "Failed to update condition", "error");
                            }
                          }}
                          className="shrink-0 cursor-pointer"
                        >
                          <StatusBadge label={c.status} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!condDesc.trim()) return;
                  setCondBusy(true);
                  try {
                    await api.createAuthCondition(activeProgramId, {
                      description: condDesc.trim(),
                      poam_code: condPoam.trim() || undefined,
                      due_date: condDue || undefined,
                    });
                    toast("Condition of authorization added");
                    setCondDesc("");
                    setCondPoam("");
                    setCondDue("");
                    bump();
                  } catch (err) {
                    toast(err instanceof Error ? err.message : "Failed to add condition", "error");
                  } finally {
                    setCondBusy(false);
                  }
                }}
                className="grid grid-cols-1 gap-2 sm:grid-cols-3 border-t border-slate-100 pt-3"
              >
                <input
                  required
                  value={condDesc}
                  onChange={(e) => setCondDesc(e.target.value)}
                  placeholder="Condition stipulation…"
                  className="sm:col-span-3 h-8 rounded-lg border border-slate-300 px-2.5 text-xs"
                />
                <input
                  value={condPoam}
                  onChange={(e) => setCondPoam(e.target.value)}
                  placeholder="POA&M code (optional)"
                  className="h-8 rounded-lg border border-slate-300 px-2.5 text-xs font-mono"
                />
                <input
                  type="date"
                  value={condDue}
                  onChange={(e) => setCondDue(e.target.value)}
                  className="h-8 rounded-lg border border-slate-300 px-2.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={condBusy}
                  className="h-8 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
                >
                  {condBusy ? "Adding…" : "+ Add condition"}
                </button>
              </form>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Authorization Decision Ledger ({ledger.decisions.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Immutable history of IATT, ATO, and AO gate determinations.
                </p>
              </div>
              {ledger.decisions.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                  No historical authorization decisions logged yet. Sign an AO gate decision on Lifecycle to append entries.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {ledger.decisions.map((d) => (
                    <div key={d.id} className="py-2.5 text-xs space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-blue-700">{d.decision_type}</span>
                          <span className="font-medium text-slate-900">AO: {d.ao_name}</span>
                        </div>
                        <StatusBadge label={d.status} />
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Issued {d.issued_on || d.created_at.slice(0, 10)} · Expires {d.expires_on || "TBD"}
                      </div>
                      {d.conditions_summary && (
                        <div className="text-slate-700">{d.conditions_summary}</div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === "package-room" && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                title: "System Security Plan (HTML)",
                desc: "13-section printable SSP & Section 11 appendix",
                href: `/api/programs/${encodeURIComponent(activeProgramId)}/ssp/export/html`,
                badge: "SSP",
              },
              {
                title: "OSCAL SSP JSON",
                desc: "Machine-readable NIST OSCAL system-security-plan",
                href: `/api/programs/${encodeURIComponent(activeProgramId)}/ssp/export/oscal`,
                badge: "OSCAL",
              },
              {
                title: "OSCAL POA&M JSON",
                desc: "Open POA&M items, milestones & date slips",
                href: `/api/programs/${encodeURIComponent(activeProgramId)}/poam/export/oscal`,
                badge: "POA&M",
              },
              {
                title: "DISA STIG Checklist (.ckl)",
                desc: "Latest enclave STIG rule checklist export",
                href: `/api/programs/${encodeURIComponent(activeProgramId)}/stig/export.ckl`,
                badge: "STIG",
              },
            ].map((art) => (
              <a
                key={art.title}
                href={art.href}
                download
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition hover:border-blue-300 hover:shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-blue-50 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-blue-700">
                      {art.badge}
                    </span>
                    <Download className="h-3.5 w-3.5 text-slate-400" />
                  </div>
                  <div className="mt-2 text-xs font-semibold text-slate-900">{art.title}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{art.desc}</div>
                </div>
              </a>
            ))}
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
            <Lock className="h-4 w-4 text-blue-600" />
            Controlled external access for AO Boards, Independent SCAs, and Partner Program Offices.
          </div>
          <DataTable
            rows={bundle?.shares || []}
            columns={shareCols}
            rowKey={(s) => s.id}
            searchText={(s) => `${s.recipient_org} ${s.recipient_email}`}
            emptyTitle="No active Package Room shares"
          />
        </div>
      )}

      {tab === "sia" && (
        <DataTable
          rows={bundle?.changes || []}
          columns={changeCols}
          rowKey={(c) => c.id}
          searchText={(c) => `${c.code} ${c.title} ${c.change_type}`}
          emptyTitle="No change impacts logged"
        />
      )}

      <Dialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Grant Package Room access"
        footer={
          <>
            <button type="button" onClick={() => setShareOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="share-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Grant access</button>
          </>
        }
      >
        <form id="share-form" onSubmit={handleGrantShare} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Recipient organization</label>
            <input type="text" required value={sOrg} onChange={(e) => setSOrg(e.target.value)} placeholder="USAF 46th Test Squadron" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Recipient email</label>
            <input type="email" required value={sEmail} onChange={(e) => setSEmail(e.target.value)} placeholder="sca-office@us.af.mil" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Access scope</label>
            <Select
              value={sScope}
              onChange={setSScope}
              options={[
                "Full Authorization Package (SSP + SAR + POA&M)",
                "Assessment Evidence & STIG Checklists",
                "Executive ATO Summary & POA&M",
              ].map((v) => ({ value: v, label: v }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Access expires</label>
            <DatePicker value={sExpires} onChange={setSExpires} ariaLabel="Share expiration date" />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={chgOpen}
        onClose={() => setChgOpen(false)}
        title="Report system change (Security Impact Analysis)"
        footer={
          <>
            <button type="button" onClick={() => setChgOpen(false)} className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer">Cancel</button>
            <button type="submit" form="chg-form" className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer">Submit SIA</button>
          </>
        }
      >
        <form id="chg-form" onSubmit={handleReportChange} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Change summary</label>
            <input type="text" required value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="Update kernel & OpenSSL FIPS module across LRU-001" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Change category</label>
              <Select value={cType} onChange={setCType} options={["Software / Patch", "Network / PPSM", "Hardware / LRU", "Crypto / Firmware"].map((v) => ({ value: v, label: v }))} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Estimated impact</label>
              <Select value={cImpact} onChange={setCImpact} options={["Minor", "Moderate", "Major"].map((v) => ({ value: v, label: v }))} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Affected controls</label>
            <input type="text" value={cCtls} onChange={(e) => setCCtls(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Impact notes</label>
            <textarea rows={2} value={cNote} onChange={(e) => setCNote(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
