import { useEffect, useState } from "react";
import { Plus, ShieldAlert } from "lucide-react";
import { api } from "@/api/client";
import { DatePicker } from "@/components/primitives/DatePicker";
import { Dialog } from "@/components/primitives/Dialog";
import {
  EditableDate,
  EditableProse,
  EditableSelect,
  EditableText,
} from "@/components/primitives/Editable";
import {
  AsideLayout,
  DetailsCard,
  RecordPageHeader,
  TraceBand,
} from "@/components/primitives/RecordLayout";
import { Select } from "@/components/primitives/Select";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useApp } from "@/context/AppContext";
import { buildChainStages, RecordLoadShell, useRecordBundle } from "@/hooks/useRecordBundle";
import {
  computeRiskSeverity,
  POAM_STATUSES,
  RISK_AO_DECISIONS,
  RISK_RESPONSES,
  RISK_STATUSES,
} from "@/lib/vocabulary";
import type { PoamItem, Risk, ThreatTechnique } from "@/types";
import { MappedElementsSection, SectionCard, toOptions } from "./showShared";

/* ==================== POA&M SHOW PAGE ==================== */

export function PoamShowPage({ id }: { id: string }) {
  const { users, toast, bump } = useApp();
  const { bundle, loading, error } = useRecordBundle<PoamItem>("poam", id, true);
  const [tab, setTab] = useState<"overview" | "mapped">("overview");
  const p = bundle?.record ?? null;

  if (!bundle || !p) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/poam"
        backLabel="Back to POA&M"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const savePoamField = async (patch: Partial<PoamItem>, label = "POA&M updated") => {
    try {
      await api.updatePoam(p.id, patch);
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
          { label: progCode, route: "/overview" },
          { label: "POA&M", route: "/poam" },
        ]}
        currentTrailLabel={p.code}
        controlCode={p.code}
        title={p.title}
        subtitle={`Control ${p.control_code || "—"} · Due ${p.due_date}`}
        badges={
          <>
            <StatusBadge label={p.severity} />
            <StatusBadge label={p.status} />
          </>
        }
        facts={[
          { label: "Control", value: p.control_code || "—" },
          { label: "Owner", value: p.owner || "Unassigned" },
          { label: "Due", value: p.due_date || "—" },
        ]}
        tabs={[
          { key: "overview", label: "Milestones & Plan" },
          {
            key: "mapped",
            label: "Mapped Elements",
            count: bundle.controls.length + bundle.findings.length + bundle.risks.length,
          },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <TraceBand stages={buildChainStages(bundle, "poam")} activeStage="poam" />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <>
                <SectionCard title="Milestones & remediation plan" hint="Click to edit · Auto-saves">
                  <EditableProse
                    value={p.milestones}
                    ariaLabel="POA&M milestones"
                    rows={4}
                    onSave={(next) => savePoamField({ milestones: next }, "Milestones saved")}
                  />
                  <div className="border-t border-border pt-3">
                    <div className="mb-1 text-xs font-medium text-muted-foreground">
                      Resources required
                    </div>
                    <EditableText
                      value={p.resources}
                      ariaLabel="Resources required"
                      onSave={(next) => savePoamField({ resources: next }, "Resources updated")}
                    />
                  </div>
                </SectionCard>

                <PoamMilestonesPanel poamId={p.id} users={users.map((u) => u.name)} />
              </>
            )}

            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="POA&M details"
            rows={[
              { label: "Reference", value: <span className="font-mono text-xs">{p.code}</span> },
              { label: "Control", value: p.control_code || "—" },
              { label: "Severity", value: <StatusBadge label={p.severity} /> },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={p.status}
                    ariaLabel="POA&M status"
                    options={toOptions(POAM_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || p.status} />}
                    onSave={(next) => savePoamField({ status: next }, "Status updated")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={p.owner}
                    ariaLabel="POA&M owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => savePoamField({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Due date",
                value: (
                  <EditableDate
                    value={p.due_date}
                    ariaLabel="POA&M due date"
                    onSave={(next) => savePoamField({ due_date: next }, "Due date updated")}
                  />
                ),
              },
              { label: "Created", value: p.created_at.slice(0, 10) },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== POA&M MILESTONES PANEL ==================== */

function PoamMilestonesPanel({ poamId, users }: { poamId: string; users: string[] }) {
  const { toast, bump } = useApp();
  const [milestones, setMilestones] = useState<
    Array<{
      id: string;
      seq: number;
      title: string;
      due_date: string;
      status: string;
      owner: string;
      completed_at: string;
    }>
  >([]);
  const [slips, setSlips] = useState<
    Array<{
      id: string;
      previous_date: string;
      new_date: string;
      reason: string;
      changed_by: string;
      changed_at: string;
    }>
  >([]);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [owner, setOwner] = useState(users[0] || "ISSO");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const res = await api.listPoamMilestones(poamId);
      setMilestones(res.milestones);
      setSlips(res.slips);
    } catch {
      // Ignore transient errors
    }
  };

  useEffect(() => {
    void load();
  }, [poamId]);

  const toggleStatus = async (mid: string, current: string) => {
    const next = current === "Completed" ? "Planned" : "Completed";
    try {
      await api.updatePoamMilestone(mid, next);
      toast(`Milestone marked ${next}`);
      await load();
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      await api.addPoamMilestone(poamId, {
        title: title.trim(),
        due_date: dueDate || undefined,
        owner: owner || undefined,
      });
      toast("eMASS milestone added");
      setOpen(false);
      setTitle("");
      setDueDate("");
      await load();
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <SectionCard>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-foreground">
              Structured eMASS milestones
            </h2>
            <p className="text-xs text-muted-foreground">
              Track sequenced remediation checkpoints and completion timestamps.
            </p>
          </div>
          <Button type="button" variant="outline" size="xs" onClick={() => setOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Add milestone
          </Button>
        </div>

        {milestones.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-muted/40 px-3 py-4 text-center text-xs text-muted-foreground">
            No structured milestones yet. Add checkpoints for OSCAL / eMASS export.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {milestones.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-3 py-2.5">
                <label className="flex min-w-0 flex-1 items-start gap-2.5 cursor-pointer">
                  <Checkbox
                    checked={m.status === "Completed"}
                    onCheckedChange={() => void toggleStatus(m.id, m.status)}
                    className="mt-0.5"
                  />
                  <div className="min-w-0">
                    <div
                      className={`text-[13px] font-medium ${
                        m.status === "Completed"
                          ? "line-through text-muted-foreground"
                          : "text-foreground"
                      }`}
                    >
                      MS-{m.seq}: {m.title}
                    </div>
                    <div className="text-[11.5px] text-muted-foreground">
                      Owner {m.owner} · Due {m.due_date || "TBD"}
                      {m.completed_at ? ` · Completed ${m.completed_at.slice(0, 10)}` : ""}
                    </div>
                  </div>
                </label>
                <StatusBadge label={m.status} />
              </div>
            ))}
          </div>
        )}

        {slips.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Scheduled completion date slip ledger ({slips.length})
            </h3>
            {slips.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning"
              >
                <span>
                  {s.previous_date} → <strong>{s.new_date}</strong> · {s.reason}
                </span>
                <span className="text-[11px] opacity-80">
                  {s.changed_by} · {s.changed_at.slice(0, 10)}
                </span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Add POA&M milestone"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="poam-add-ms-form" size="sm" disabled={busy}>
              {busy ? "Adding…" : "Add milestone"}
            </Button>
          </>
        }
      >
        <form id="poam-add-ms-form" onSubmit={handleAdd} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ms-title" className="text-xs text-muted-foreground">
              Milestone description
            </Label>
            <Input
              id="ms-title"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Deploy signed STIG GPO baseline to enclave nodes"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Due date</Label>
              <DatePicker
                value={dueDate}
                onChange={setDueDate}
                placeholder="Select due date…"
                ariaLabel="Milestone due date"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ms-owner" className="text-xs text-muted-foreground">
                Milestone owner
              </Label>
              <Input id="ms-owner" value={owner} onChange={(e) => setOwner(e.target.value)} />
            </div>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

/* ==================== RISK SHOW PAGE ==================== */

export function RiskShowPage({ id }: { id: string }) {
  const { users, toast, bump } = useApp();
  const { bundle, loading, error } = useRecordBundle<Risk>("risk", id, true);
  const r = bundle?.record ?? null;
  const [tab, setTab] = useState<"overview" | "mapped">("overview");
  const [busy, setBusy] = useState(false);

  if (!bundle || !r) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/risks"
        backLabel="Back to risks"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveRiskField = async (patch: Partial<Risk>, label = "Risk updated") => {
    try {
      await api.updateRisk(r.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const acceptAsAo = async () => {
    setBusy(true);
    try {
      await api.updateRisk(r.id, {
        status: "Accepted",
        response: "Accept",
        ao_decision: "Accepted",
        rationale: r.rationale || "Accepted by Authorizing Official with compensating controls.",
      });
      toast("Risk accepted by AO");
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
          { label: progCode, route: "/overview" },
          { label: "Risks", route: "/risks" },
        ]}
        currentTrailLabel={r.title}
        title={r.title}
        subtitle={`Likelihood ${r.likelihood} · Impact ${r.impact}`}
        badges={
          <>
            <StatusBadge label={r.severity} />
            <StatusBadge label={r.status} />
            {r.response && <StatusBadge label={r.response} />}
          </>
        }
        actions={
          r.status !== "Accepted" ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              className="border-success-border bg-success-soft text-success hover:bg-success-soft/80"
              onClick={acceptAsAo}
            >
              Accept as AO
            </Button>
          ) : undefined
        }
        facts={[
          { label: "Control", value: r.control_code || "—" },
          { label: "Response", value: r.response || "Mitigate" },
          { label: "AO decision", value: r.ao_decision || "Pending review" },
          { label: "Owner", value: r.owner || "Unassigned" },
        ]}
        tabs={[
          { key: "overview", label: "Determination & Acceptance" },
          {
            key: "mapped",
            label: "Mapped Elements",
            count: bundle.controls.length + bundle.poam_items.length,
          },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <TraceBand stages={buildChainStages(bundle, "risk")} activeStage="risk" />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <>
                <SectionCard title="Risk determination & rationale" hint="Click to edit · Auto-saves">
                  <EditableProse
                    value={r.rationale}
                    ariaLabel="Risk rationale"
                    rows={4}
                    onSave={(next) => saveRiskField({ rationale: next }, "Rationale saved")}
                  />
                </SectionCard>

                <RiskAcceptanceLedgerPanel riskId={r.id} currentStatus={r.status} />
              </>
            )}

            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="Risk details"
            rows={[
              { label: "Severity", value: <StatusBadge label={r.severity} /> },
              { label: "Likelihood", value: r.likelihood },
              { label: "Impact", value: r.impact },
              {
                label: "Response",
                value: (
                  <EditableSelect
                    value={r.response || "Mitigate"}
                    ariaLabel="Risk response"
                    options={toOptions(RISK_RESPONSES)}
                    onSave={(next) => saveRiskField({ response: next }, "Response updated")}
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={r.status}
                    ariaLabel="Risk status"
                    options={toOptions(RISK_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || r.status} />}
                    onSave={(next) => saveRiskField({ status: next }, "Status updated")}
                  />
                ),
              },
              {
                label: "AO decision",
                value: (
                  <EditableSelect
                    value={r.ao_decision || "Pending review"}
                    ariaLabel="AO decision"
                    options={toOptions(RISK_AO_DECISIONS)}
                    onSave={(next) => saveRiskField({ ao_decision: next }, "AO decision updated")}
                  />
                ),
              },
              {
                label: "Accepted until",
                value: (
                  <DatePicker
                    variant="inline"
                    value={r.accepted_until || ""}
                    placeholder="Set expiry…"
                    ariaLabel="Accepted until"
                    onChange={(next) =>
                      void saveRiskField({ accepted_until: next }, "Acceptance expiration updated")
                    }
                  />
                ),
              },
              { label: "Control", value: r.control_code || "—" },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={r.owner}
                    ariaLabel="Risk owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveRiskField({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Review date",
                value: (
                  <EditableDate
                    value={r.due_date}
                    ariaLabel="Risk review date"
                    onSave={(next) => saveRiskField({ due_date: next }, "Review date updated")}
                  />
                ),
              },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== RISK ACCEPTANCE LEDGER PANEL ==================== */

function RiskAcceptanceLedgerPanel({
  riskId,
  currentStatus,
}: {
  riskId: string;
  currentStatus: string;
}) {
  const { toast, bump } = useApp();
  const [rows, setRows] = useState<
    Array<{
      id: string;
      step_role: string;
      actor: string;
      decision: string;
      rationale: string;
      expires_on: string;
      decided_at: string;
    }>
  >([]);
  const [role, setRole] = useState("ISSO");
  const [decision, setDecision] = useState("Endorsed");
  const [rationale, setRationale] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      setRows(await api.listRiskAcceptances(riskId));
    } catch {
      // Ignore transient load error
    }
  };

  useEffect(() => {
    void load();
  }, [riskId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.submitRiskAcceptance(riskId, {
        step_role: role,
        decision,
        rationale: rationale.trim() || undefined,
        expires_on: expiresOn || undefined,
      });
      toast(`${role} decision (${decision}) recorded`);
      setRationale("");
      await load();
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const steps = ["ISSO", "ISSM", "AO"];

  return (
    <SectionCard>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold text-foreground">
            3-step risk acceptance chain (ISSO → ISSM → AO)
          </h2>
          <p className="text-xs text-muted-foreground">
            Structured endorsements prior to formal Authorizing Official acceptance.
          </p>
        </div>
        <StatusBadge label={currentStatus} />
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {steps.map((stepRole) => {
          const match = [...rows].reverse().find((r) => r.step_role === stepRole);
          return (
            <div
              key={stepRole}
              className="space-y-1 rounded-lg border border-border bg-muted/40 p-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground">{stepRole}</span>
                <StatusBadge label={match?.decision || "Pending"} />
              </div>
              {match ? (
                <div className="text-[11.5px] text-muted-foreground">
                  {match.actor} · {match.decided_at.slice(0, 10)}
                  {match.expires_on ? ` · Exp ${match.expires_on}` : ""}
                </div>
              ) : (
                <div className="text-[11.5px] text-muted-foreground">Awaiting step sign-off</div>
              )}
            </div>
          );
        })}
      </div>

      <form
        onSubmit={handleSubmit}
        className="grid grid-cols-1 gap-2 border-t border-border pt-3 sm:grid-cols-4"
      >
        <Select
          value={role}
          onChange={setRole}
          ariaLabel="Acceptance step role"
          options={[
            { value: "ISSO", label: "ISSO Endorsement" },
            { value: "ISSM", label: "ISSM Concurrence" },
            { value: "AO", label: "AO Decision" },
          ]}
        />
        <Select
          value={decision}
          onChange={setDecision}
          ariaLabel="Acceptance decision"
          options={[
            { value: "Endorsed", label: "Endorsed" },
            { value: "Accepted", label: "Accepted" },
            { value: "Rejected", label: "Rejected" },
          ]}
        />
        <DatePicker
          value={expiresOn}
          onChange={setExpiresOn}
          placeholder="Expires on…"
          ariaLabel="Acceptance expiration date"
        />
        <Button type="submit" size="sm" disabled={busy} className="h-9">
          {busy ? "Saving…" : "Record sign-off"}
        </Button>
        <Input
          value={rationale}
          onChange={(e) => setRationale(e.target.value)}
          placeholder="Compensating controls or acceptance conditions…"
          className="sm:col-span-4 text-xs"
        />
      </form>
    </SectionCard>
  );
}

/* ==================== THREAT TECHNIQUE SHOW PAGE ==================== */

const THREAT_MITIGATION_STATUSES = ["Mitigated", "Partially mitigated", "Exposed"] as const;

export function ThreatShowPage({ id }: { id: string }) {
  const { toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<ThreatTechnique>("threat", id, true);
  const [tab, setTab] = useState<"overview" | "mapped">("overview");
  const threat = bundle?.record ?? null;

  if (!bundle || !threat) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/threats"
        backLabel="Back to threats"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const riskSeverity = computeRiskSeverity(threat.likelihood, threat.impact);

  const saveThreatField = async (patch: Partial<ThreatTechnique>, label = "Threat updated") => {
    try {
      await api.updateThreat(threat.id, patch);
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
          { label: progCode, route: "/overview" },
          { label: "Threats & ATT&CK", route: "/threats" },
        ]}
        currentTrailLabel={threat.mitre_id}
        controlCode={threat.mitre_id}
        title={threat.name}
        subtitle={`MITRE ATT&CK Tactic: ${threat.tactic}`}
        badges={
          <>
            <StatusBadge label={threat.mitigation_status} />
            <StatusBadge label={riskSeverity} />
          </>
        }
        facts={[
          { label: "Tactic", value: threat.tactic },
          { label: "Likelihood", value: threat.likelihood },
          { label: "Impact", value: threat.impact },
          { label: "Countering controls", value: threat.mapped_controls.length },
        ]}
        tabs={[
          { key: "overview", label: "Threat Analysis" },
          {
            key: "mapped",
            label: "Mapped Controls",
            count: bundle.controls.length,
          },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <div className="space-y-4">
                <SectionCard
                  title="Mitigation posture & analysis notes"
                  hint="Click to edit · Auto-saves"
                >
                  <EditableProse
                    value={threat.notes}
                    ariaLabel="Threat analysis notes"
                    rows={5}
                    placeholder="Document adversary TTP applicability, telemetry coverage, and mitigating controls…"
                    onSave={(next) => saveThreatField({ notes: next }, "Threat notes saved")}
                  />
                </SectionCard>

                <SectionCard title={`Countering NIST SP 800-53 controls (${threat.mapped_controls.length})`}>
                  {threat.mapped_controls.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border bg-muted/40 px-3 py-4 text-center text-xs text-muted-foreground">
                      No countering controls mapped to {threat.mitre_id}.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {threat.mapped_controls.map((cc) => (
                        <Button
                          key={cc}
                          type="button"
                          variant="outline"
                          size="xs"
                          className="border-info-border bg-primary-soft font-mono text-primary hover:bg-primary-soft/80"
                          onClick={() => navigate(`/controls/${encodeURIComponent(cc)}`)}
                        >
                          <ShieldAlert className="h-3 w-3" />
                          {cc}
                        </Button>
                      ))}
                    </div>
                  )}
                </SectionCard>
              </div>
            )}

            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="Threat details"
            rows={[
              {
                label: "ATT&CK ID",
                value: <span className="font-mono text-xs">{threat.mitre_id}</span>,
              },
              { label: "Tactic", value: threat.tactic },
              { label: "Likelihood", value: threat.likelihood },
              { label: "Impact", value: threat.impact },
              { label: "Computed risk", value: <StatusBadge label={riskSeverity} /> },
              {
                label: "Mitigation",
                value: (
                  <EditableSelect
                    value={threat.mitigation_status}
                    ariaLabel="Mitigation status"
                    options={toOptions(THREAT_MITIGATION_STATUSES)}
                    renderValue={(sel) => (
                      <StatusBadge label={sel?.label || threat.mitigation_status} />
                    )}
                    onSave={(next) =>
                      saveThreatField({ mitigation_status: next }, "Mitigation status updated")
                    }
                  />
                ),
              },
              {
                label: "Controls",
                value: threat.mapped_controls.join(", ") || "—",
              },
            ]}
          />
        }
      />
    </div>
  );
}
