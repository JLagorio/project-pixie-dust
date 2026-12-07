import React, { useEffect, useState } from "react";
import { CheckCircle2, Clock } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { LifecycleGate } from "../types";
import { Dialog } from "../components/primitives/Dialog";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";

export function LifecyclePage() {
  const { activeProgramId, bump, toast, revision } = useApp();
  const [gates, setGates] = useState<LifecycleGate[]>([]);
  const [selected, setSelected] = useState<LifecycleGate | null>(null);
  const [decisionStatus, setDecisionStatus] = useState("Approved");
  const [conditions, setConditions] = useState("");

  useEffect(() => {
    void api.listGates(activeProgramId).then(setGates);
  }, [activeProgramId, revision]);

  const submitDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    try {
      await api.decideGate(selected.id, {
        status: decisionStatus,
        decision_type: decisionStatus,
        conditions: conditions.trim(),
      });
      toast(`Gate ${selected.code} marked ${decisionStatus}`);
      setSelected(null);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  return (
    <div className="space-y-4">
      <h1>Lifecycle &amp; gates</h1>

      {gates.length > 0 && (
        <div className="rounded-xl border border-[#e3e5e9] bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-semibold text-[#5e6370]">
              Gate progression
            </div>
            <span className="num text-xs font-medium text-[#4a4f5c]">
              {gates.filter((g) => g.status === "Approved" || g.status === "Passed").length} / {gates.length} approved
            </span>
          </div>
          <div className="flex flex-wrap items-stretch gap-2 overflow-x-auto pb-1">
            {gates.map((g, idx) => {
              const done = g.status === "Approved" || g.status === "Passed";
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setSelected(g);
                    setDecisionStatus(
                      g.status === "Blocked" || g.status === "In review" ? "Approved" : g.status,
                    );
                    setConditions(g.conditions || "");
                  }}
                  className={`min-w-[145px] flex-1 rounded-lg border px-3 py-2 text-left transition cursor-pointer ${
                    done
                      ? "border-emerald-200 bg-emerald-50/60 hover:border-emerald-300"
                      : g.status === "In review"
                        ? "border-blue-200 bg-blue-50/50 hover:border-blue-300"
                        : "border-slate-200 bg-slate-50/60 hover:border-blue-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[10.5px] font-mono text-slate-500">
                    <span>
                      {idx + 1}. {g.code}
                    </span>
                    <StatusBadge label={g.status} />
                  </div>
                  <div className="mt-1 truncate text-xs font-semibold text-slate-900">{g.name}</div>
                  {g.due_date && (
                    <div className="mt-0.5 text-[10.5px] text-slate-500">Target {g.due_date}</div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-3">
        {gates.map((g) => {
          let criteria: Array<{ label: string; done: boolean }> = [];
          try {
            criteria = JSON.parse(g.criteria_json || "[]");
          } catch {
            criteria = [];
          }
          return (
            <div
              key={g.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#f2f3f5] text-xs font-semibold text-[#4a4f5c]">
                    {g.seq}
                  </span>
                  <span className="font-semibold text-slate-900">
                    {g.code} · {g.name}
                  </span>
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-[#f2f3f5] px-2 py-0.5 text-[11px] font-medium text-[#4a4f5c]">
                    {g.phase}
                  </span>
                  <StatusBadge label={g.status} />
                </div>
                <div className="num text-xs text-slate-500">
                  Owner: {g.owner} · Target date: {g.due_date}
                  {g.decided_by && ` · Decided by ${g.decided_by} (${g.decided_at?.slice(0, 10)})`}
                </div>
                {g.conditions && (
                  <div className="mt-1 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
                    Conditions: {g.conditions}
                  </div>
                )}
                {criteria.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-3 pt-1">
                    {criteria.map((c, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 text-xs text-slate-600"
                      >
                        {c.done ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                        )}
                        {c.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelected(g);
                  setDecisionStatus(
                    g.status === "Blocked" || g.status === "In review" ? "Approved" : g.status,
                  );
                  setConditions(g.conditions || "");
                }}
                className="shrink-0 whitespace-nowrap rounded-lg border border-[#e3e5e9] bg-white px-3.5 py-2 text-xs font-medium text-[#1f2128] hover:border-[#0b5cff] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
              >
                Record decision
              </button>
            </div>
          );
        })}
      </div>

      <Dialog
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `Record decision · ${selected.code}` : "Record decision"}
        subtitle={selected?.name}
        footer={
          <>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="gate-decide-form"
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Save decision
            </button>
          </>
        }
      >
        <form id="gate-decide-form" onSubmit={submitDecision} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Gate decision</label>
            <Select
              value={decisionStatus}
              onChange={setDecisionStatus}
              options={[
                { value: "Approved", label: "Approved" },
                { value: "Approved with conditions", label: "Approved with conditions" },
                { value: "In review", label: "In review" },
                { value: "Planned", label: "Planned" },
              ]}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Conditions or authorization notes
            </label>
            <textarea
              rows={3}
              value={conditions}
              onChange={(e) => setConditions(e.target.value)}
              placeholder="Document open conditions, waivers, or ATO/IATT bounds…"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
        </form>

        {selected && (
          <GateRoleSignOffPanel
            gateId={selected.id}
            onSigned={() => {
              bump();
            }}
          />
        )}
      </Dialog>
    </div>
  );
}

function GateRoleSignOffPanel({ gateId, onSigned }: { gateId: string; onSigned: () => void }) {
  const { toast } = useApp();
  const [approvals, setApprovals] = useState<
    Array<{
      id: string;
      rmf_role: string;
      approver: string;
      status: string;
      comment: string;
      decided_at: string;
    }>
  >([]);
  const [outcomes, setOutcomes] = useState<
    Array<{
      id: string;
      outcome_code: string;
      title: string;
      process_title: string;
      status: string;
      evidence_note: string;
    }>
  >([]);
  const [rmfRole, setRmfRole] = useState("ISSM");
  const [roleStatus, setRoleStatus] = useState("Approved");
  const [decisionType, setDecisionType] = useState("Approved");
  const [outcomeCode, setOutcomeCode] = useState("SSE-OUT-01");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const res = await api.getGateDetails(gateId);
      setApprovals(res.approvals);
      setOutcomes(res.outcomes);
    } catch {
      // Ignore transient error
    }
  };

  useEffect(() => {
    void load();
  }, [gateId]);

  const handleSignRole = async () => {
    setBusy(true);
    try {
      await api.signGateRole(gateId, {
        rmf_role: rmfRole,
        status: roleStatus,
        decision_type: rmfRole === "AO" ? decisionType : undefined,
        outcome_code: outcomeCode.trim() || undefined,
        comment: comment.trim() || undefined,
      });
      toast(`${rmfRole} role sign-off recorded`);
      setComment("");
      await load();
      onSigned();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to record role sign-off", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-5 border-t border-slate-200 pt-4 space-y-4">
      <div className="space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          Role-Gated Sign-Offs ({approvals.length})
        </div>
        {approvals.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
            No individual role sign-offs recorded yet for this gate.
          </div>
        ) : (
          <div className="space-y-1.5">
            {approvals.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono font-semibold text-blue-700">{a.rmf_role}</span> ·{" "}
                  <span className="font-medium text-slate-900">{a.approver}</span>
                  {a.comment && <span className="text-slate-600"> — {a.comment}</span>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-500">{a.decided_at.slice(0, 10)}</span>
                  <StatusBadge label={a.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {outcomes.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            SP 800-160 Vol. 1 SSE Outcomes ({outcomes.length})
          </div>
          {outcomes.map((o) => (
            <div
              key={o.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs"
            >
              <div className="min-w-0">
                <span className="font-mono font-semibold text-slate-800">{o.outcome_code}</span>{" "}
                <span className="text-slate-700">{o.title}</span>
              </div>
              <StatusBadge label={o.status} />
            </div>
          ))}
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
        <div className="text-xs font-semibold text-slate-800">Record Role Sign-Off</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select
            value={rmfRole}
            onChange={(e) => setRmfRole(e.target.value)}
            aria-label="RMF signing role"
            className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium"
          >
            <option value="ISSO">ISSO</option>
            <option value="ISSM">ISSM</option>
            <option value="SCA">SCA</option>
            <option value="PM">PM</option>
            <option value="AO">AO (Writes ATO/IATT)</option>
          </select>
          <select
            value={roleStatus}
            onChange={(e) => setRoleStatus(e.target.value)}
            aria-label="Role approval status"
            className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium"
          >
            <option value="Approved">Approved</option>
            <option value="Approved with conditions">Approved with conditions</option>
            <option value="Deferred">Deferred</option>
          </select>
          {rmfRole === "AO" ? (
            <select
              value={decisionType}
              onChange={(e) => setDecisionType(e.target.value)}
              aria-label="AO decision type"
              className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-medium"
            >
              <option value="IATT">IATT</option>
              <option value="ATO">ATO</option>
              <option value="Approved">Approved</option>
            </select>
          ) : (
            <input
              value={outcomeCode}
              onChange={(e) => setOutcomeCode(e.target.value)}
              placeholder="SSE-OUT-01 (optional)"
              aria-label="SSE outcome code"
              className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-mono"
            />
          )}
        </div>
        <div className="flex items-center gap-2">
          <input
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Role review rationale / conditions…"
            className="h-8 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSignRole()}
            className="h-8 shrink-0 rounded-lg bg-[#0b5cff] px-3 text-xs font-semibold text-white hover:bg-[#0a4fdb] disabled:opacity-60 cursor-pointer"
          >
            {busy ? "Signing…" : `Sign as ${rmfRole}`}
          </button>
        </div>
      </div>
    </div>
  );
}
