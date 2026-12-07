import { useEffect, useState } from "react";
import { ArrowUpRight, CheckCircle2, Plus, ShieldAlert } from "lucide-react";
import { api } from "@/api/client";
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
  NextStepBanner,
  RecordPageHeader,
  TraceBand,
} from "@/components/primitives/RecordLayout";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useApp } from "@/context/AppContext";
import { buildChainStages, RecordLoadShell, useRecordBundle } from "@/hooks/useRecordBundle";
import {
  ASSESSMENT_STATUSES,
  FINDING_KINDS,
  FINDING_SEVERITIES,
  FINDING_STATUSES,
  STIG_SEVERITIES,
  STIG_STATUSES,
} from "@/lib/vocabulary";
import type { Assessment, Finding, StigRule } from "@/types";
import { MappedElementsSection, SectionCard, toOptions } from "./showShared";

/* ==================== FINDING SHOW PAGE ==================== */

export function FindingShowPage({ id }: { id: string }) {
  const { users, toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<Finding>("finding", id, true);
  const f = bundle?.record ?? null;
  const [tab, setTab] = useState<"overview" | "mapped">("overview");
  const [promoting, setPromoting] = useState(false);

  if (!bundle || !f) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/findings"
        backLabel="Back to findings"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveFindingField = async (patch: Partial<Finding>, label = "Finding updated") => {
    try {
      await api.updateFinding(f.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const promote = async (createRisk: boolean) => {
    setPromoting(true);
    try {
      const res = await api.promoteFinding(f.id, {
        owner: f.owner,
        due_date: f.due_date,
        create_risk: createRisk,
      });
      toast(createRisk ? `Created ${res.poam.code} and risk` : `Promoted to ${res.poam.code}`);
      bump();
      navigate(`/poam/${encodeURIComponent(res.poam.id)}`);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setPromoting(false);
    }
  };

  const showDeactivation =
    f.status === "Deactivated" || Boolean(f.deactivated_reason) || Boolean(f.reactivate_on);

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "Findings", route: "/findings" },
        ]}
        currentTrailLabel={f.title}
        title={f.title}
        subtitle={`${f.kind} · Asset ${f.asset}`}
        badges={
          <>
            <StatusBadge label={f.severity} />
            <StatusBadge label={f.status} />
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {bundle.poam_items.length > 0 ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="bg-success-soft text-success hover:bg-success-soft/80"
                onClick={() => navigate(`/poam/${encodeURIComponent(bundle.poam_items[0].id)}`)}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Linked POA&amp;M: {bundle.poam_items[0].code}
              </Button>
            ) : (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={promoting}
                  className="bg-primary-soft text-primary hover:bg-primary-soft/80"
                  onClick={() => promote(false)}
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Promote to POA&amp;M
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={promoting}
                  onClick={() => promote(true)}
                >
                  <ShieldAlert className="h-3.5 w-3.5 text-warning" />
                  POA&amp;M + Risk
                </Button>
              </>
            )}
          </div>
        }
        facts={[
          { label: "Control", value: f.control_code || "—" },
          { label: "Asset", value: f.asset || "—" },
          { label: "Due", value: f.due_date || "—" },
        ]}
        tabs={[
          { key: "overview", label: "Overview" },
          {
            key: "mapped",
            label: "Mapped Elements",
            count: bundle.controls.length + bundle.poam_items.length,
          },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <TraceBand stages={buildChainStages(bundle, "finding")} activeStage="finding" />

      {f.status !== "Closed" && f.status !== "Deactivated" && bundle.poam_items.length === 0 && (
        <NextStepBanner
          tone="warning"
          title="No remediation POA&M linked yet"
          description="Promote this finding to a tracked POA&M milestone with SLA due date and owner."
          actionLabel="Promote to POA&M"
          onAction={() => promote(false)}
        />
      )}

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <div className="space-y-4">
                <SectionCard title="Finding details & disposition" hint="Click to edit · Auto-saves">
                  <EditableProse
                    value={f.description}
                    ariaLabel="Finding description"
                    rows={4}
                    onSave={(next) => saveFindingField({ description: next }, "Description updated")}
                  />
                </SectionCard>

                {showDeactivation && (
                  <SectionCard title="Deactivation & reactivation schedule" hint="Auto-saves">
                    <div className="space-y-3">
                      <div>
                        <div className="mb-1 text-xs font-medium text-muted-foreground">
                          Deactivation reason
                        </div>
                        <EditableProse
                          value={f.deactivated_reason || ""}
                          ariaLabel="Deactivation reason"
                          rows={2}
                          placeholder="Record rationale for temporarily deactivating this finding…"
                          onSave={(next) =>
                            saveFindingField({ deactivated_reason: next }, "Deactivation reason updated")
                          }
                        />
                      </div>
                      <div className="flex items-center justify-between border-t border-border pt-3 text-[13px]">
                        <span className="text-muted-foreground">Scheduled reactivation date</span>
                        <EditableDate
                          value={f.reactivate_on || ""}
                          ariaLabel="Reactivate on"
                          onSave={(next) =>
                            saveFindingField({ reactivate_on: next }, "Reactivation date updated")
                          }
                        />
                      </div>
                    </div>
                  </SectionCard>
                )}
              </div>
            )}

            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="Finding details"
            rows={[
              {
                label: "Kind",
                value: (
                  <EditableSelect
                    value={f.kind}
                    ariaLabel="Finding kind"
                    options={toOptions(FINDING_KINDS)}
                    onSave={(next) => saveFindingField({ kind: next }, "Kind updated")}
                  />
                ),
              },
              { label: "Control", value: f.control_code || "—" },
              { label: "Asset", value: f.asset || "—" },
              {
                label: "Severity",
                value: (
                  <EditableSelect
                    value={f.severity}
                    ariaLabel="Severity"
                    options={toOptions([...FINDING_SEVERITIES, ...STIG_SEVERITIES])}
                    renderValue={(sel) => <StatusBadge label={sel?.label || f.severity} />}
                    onSave={(next) => saveFindingField({ severity: next }, "Severity updated")}
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={f.status}
                    ariaLabel="Status"
                    options={toOptions(FINDING_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || f.status} />}
                    onSave={(next) => saveFindingField({ status: next }, "Status updated")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={f.owner}
                    ariaLabel="Owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveFindingField({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Due date",
                value: (
                  <EditableDate
                    value={f.due_date}
                    ariaLabel="Finding due date"
                    onSave={(next) => saveFindingField({ due_date: next }, "Due date updated")}
                  />
                ),
              },
              {
                label: "Deactivated reason",
                value: (
                  <EditableText
                    value={f.deactivated_reason || ""}
                    ariaLabel="Deactivated reason"
                    emptyLabel="None"
                    onSave={(next) =>
                      saveFindingField({ deactivated_reason: next }, "Deactivation reason updated")
                    }
                  />
                ),
              },
              {
                label: "Reactivate on",
                value: (
                  <EditableDate
                    value={f.reactivate_on || ""}
                    ariaLabel="Reactivate on"
                    onSave={(next) =>
                      saveFindingField({ reactivate_on: next }, "Reactivation date updated")
                    }
                  />
                ),
              },
              { label: "Reported", value: f.created_at.slice(0, 10) },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== ASSESSMENT SHOW PAGE ==================== */

export function AssessmentShowPage({ id }: { id: string }) {
  const { users, toast, bump } = useApp();
  const { bundle, loading, error } = useRecordBundle<Assessment>("assessment", id, true);
  const [tab, setTab] = useState<"overview" | "mapped">("overview");
  const asmt = bundle?.record ?? null;

  if (!bundle || !asmt) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/assessments"
        backLabel="Back to assessments"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveAsmt = async (patch: Partial<Assessment>, label = "Assessment updated") => {
    try {
      await api.updateAssessment(asmt.id, patch);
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
          { label: "Assessments", route: "/assessments" },
        ]}
        currentTrailLabel={asmt.title}
        title={asmt.title}
        subtitle={`${asmt.kind} · Lead ${asmt.lead_assessor}`}
        badges={<StatusBadge label={asmt.status} />}
        facts={[
          { label: "Kind", value: asmt.kind },
          { label: "Lead", value: asmt.lead_assessor || "Unassigned" },
          { label: "Controls", value: bundle.controls.length },
        ]}
        tabs={[
          { key: "overview", label: "SAP / SAR Workspace" },
          { key: "mapped", label: "Mapped Controls", count: bundle.controls.length },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <>
                <SectionCard title="Assessment summary" hint="Click to edit · Auto-saves">
                  <EditableProse
                    value={asmt.summary}
                    ariaLabel="Assessment summary"
                    rows={4}
                    placeholder="Click to record executive assessment summary…"
                    onSave={(next) => saveAsmt({ summary: next }, "Summary updated")}
                  />
                </SectionCard>
                <AssessmentWorkspacePanel
                  assessmentId={asmt.id}
                  assessmentTitle={asmt.title}
                  programId={asmt.program_id}
                />
              </>
            )}
            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="Assessment details"
            rows={[
              {
                label: "Kind",
                value: (
                  <EditableText
                    value={asmt.kind}
                    ariaLabel="Assessment kind"
                    onSave={(next) => saveAsmt({ kind: next }, "Kind updated")}
                  />
                ),
              },
              {
                label: "Lead assessor",
                value: (
                  <EditableSelect
                    value={asmt.lead_assessor}
                    ariaLabel="Lead assessor"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveAsmt({ lead_assessor: next }, "Lead assessor updated")}
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={asmt.status}
                    ariaLabel="Assessment status"
                    options={toOptions(ASSESSMENT_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || asmt.status} />}
                    onSave={(next) => saveAsmt({ status: next }, "Status updated")}
                  />
                ),
              },
              {
                label: "Window start",
                value: (
                  <EditableDate
                    value={asmt.window_start}
                    ariaLabel="Window start"
                    onSave={(next) => saveAsmt({ window_start: next }, "Window updated")}
                  />
                ),
              },
              {
                label: "Window end",
                value: (
                  <EditableDate
                    value={asmt.window_end}
                    ariaLabel="Window end"
                    onSave={(next) => saveAsmt({ window_end: next }, "Window updated")}
                  />
                ),
              },
              { label: "Findings", value: bundle.findings.length },
              { label: "Controls", value: bundle.controls.length },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== ASSESSMENT SAP/SAR WORKSPACE PANEL ==================== */

function AssessmentWorkspacePanel({
  assessmentId,
  assessmentTitle,
  programId,
}: {
  assessmentId: string;
  assessmentTitle: string;
  programId: string;
}) {
  const { toast, bump, navigate } = useApp();
  const [ws, setWs] = useState<{
    plan_controls: Array<{
      id: string;
      control_code: string;
      title: string;
      implementation_status: string;
      assessment_status: string;
      methods: string;
      assessor: string;
    }>;
    sar_revisions: Array<{
      id: string;
      rev_number: number;
      title: string;
      summary: string;
      findings_opened: number;
      published_by: string;
      published_at: string;
    }>;
    determinations_count: number;
  } | null>(null);
  const [sapOpen, setSapOpen] = useState(false);
  const [controlCodesInput, setControlCodesInput] = useState("");
  const [methodsInput, setMethodsInput] = useState("Examine, Interview, Test");
  const [sarSummary, setSarSummary] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const data = await api.getAssessmentWorkspace(assessmentId);
      setWs(data);
    } catch {
      // Ignore transient error
    }
  };

  useEffect(() => {
    void load();
  }, [assessmentId]);

  const handleAddControls = async (e: React.FormEvent) => {
    e.preventDefault();
    const codes = controlCodesInput
      .split(/[\s,;]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (codes.length === 0) return;
    setBusy(true);
    try {
      const res = await api.addAssessmentPlanControls(assessmentId, {
        control_codes: codes,
        methods: methodsInput.trim() || undefined,
      });
      toast(`Added ${res.added} control(s) to SAP`);
      setSapOpen(false);
      setControlCodesInput("");
      await load();
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handlePublishSar = async () => {
    setBusy(true);
    try {
      const res = await api.publishAssessmentSar(assessmentId, {
        title: `${assessmentTitle} — SAR`,
        summary: sarSummary.trim() || undefined,
      });
      toast(`Published SAR Rev ${res.rev_number} (${res.findings_opened} finding(s) auto-opened)`);
      setSarSummary("");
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-foreground">
              Security Assessment Plan (SAP) scope &amp; SAR publishing
            </h2>
            <p className="text-xs text-muted-foreground">
              {ws
                ? `${ws.plan_controls.length} planned control(s) · ${ws.determinations_count} objective determination(s) in ${programId}`
                : "Loading workspace…"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="xs" onClick={() => navigate("/controls")}>
              View objective determinations
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
            <Button type="button" variant="outline" size="xs" onClick={() => setSapOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Add controls to SAP
            </Button>
          </div>
        </div>

        {ws && ws.plan_controls.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-muted/40 px-3 py-4 text-center text-xs text-muted-foreground">
            No controls scoped into this SAP yet. Add controls (e.g. AC-2, AU-6, SI-2) to begin
            assessment.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {(ws?.plan_controls || []).map((pc) => (
              <div key={pc.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => navigate(`/controls/${encodeURIComponent(pc.control_code)}`)}
                    className="rounded bg-primary-soft px-1.5 py-0.5 font-mono text-[11.5px] font-semibold text-primary hover:underline cursor-pointer"
                  >
                    {pc.control_code}
                  </button>
                  <span className="truncate text-[13px] font-medium text-foreground">
                    {pc.title}
                  </span>
                  <span className="text-[11.5px] text-muted-foreground">· {pc.methods}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusBadge label={pc.implementation_status} />
                  <StatusBadge label={pc.assessment_status} />
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-2.5 border-t border-border pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">
              Security Assessment Report (SAR) revisions ({ws?.sar_revisions.length || 0})
            </span>
            <Button
              type="button"
              size="xs"
              disabled={busy}
              onClick={() => void handlePublishSar()}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {busy ? "Publishing…" : "Publish SAR"}
            </Button>
          </div>
          <Input
            value={sarSummary}
            onChange={(e) => setSarSummary(e.target.value)}
            placeholder="Optional SAR executive notes (Other-than-Satisfied scoped controls automatically open findings)…"
            className="text-xs"
          />
          {(ws?.sar_revisions || []).map((rev) => (
            <div
              key={rev.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs"
            >
              <div>
                <span className="font-semibold text-foreground">Rev {rev.rev_number}</span> ·{" "}
                {rev.title}
                {rev.summary && <span className="text-muted-foreground"> — {rev.summary}</span>}
              </div>
              <span className="text-[11px] text-muted-foreground">
                {rev.findings_opened} finding(s) opened · {rev.published_by} ·{" "}
                {rev.published_at.slice(0, 10)}
              </span>
            </div>
          ))}
        </div>
      </SectionCard>

      <Dialog
        open={sapOpen}
        onClose={() => setSapOpen(false)}
        title="Add controls to Security Assessment Plan"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setSapOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="sap-add-ctls-form" size="sm" disabled={busy}>
              {busy ? "Adding…" : "Add to SAP"}
            </Button>
          </>
        }
      >
        <form id="sap-add-ctls-form" onSubmit={handleAddControls} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="sap-ctl-codes" className="text-xs text-muted-foreground">
              Control codes (comma or space separated)
            </Label>
            <Input
              id="sap-ctl-codes"
              required
              value={controlCodesInput}
              onChange={(e) => setControlCodesInput(e.target.value)}
              placeholder="AC-2, AU-6, IA-2, SI-2"
              className="font-mono"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sap-methods" className="text-xs text-muted-foreground">
              Assessment methods
            </Label>
            <Input
              id="sap-methods"
              value={methodsInput}
              onChange={(e) => setMethodsInput(e.target.value)}
              placeholder="Examine, Interview, Test"
            />
          </div>
        </form>
      </Dialog>
    </div>
  );
}

/* ==================== STIG RULE SHOW PAGE ==================== */

export function StigShowPage({ id }: { id: string }) {
  const { toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<StigRule>("stig", id, true);
  const [tab, setTab] = useState<"overview" | "mapped">("overview");
  const rule = bundle?.record ?? null;

  if (!bundle || !rule) {
    return (
      <RecordLoadShell loading={loading} error={error} backRoute="/stig" backLabel="Back to STIG" />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveStigField = async (patch: Partial<StigRule>, label = "STIG rule updated") => {
    try {
      await api.updateStig(rule.id, patch);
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
          { label: "STIG checklist", route: "/stig" },
        ]}
        currentTrailLabel={rule.vuln_id}
        controlCode={rule.vuln_id}
        title={rule.title}
        subtitle={`Rule ${rule.rule_id}`}
        badges={
          <>
            <StatusBadge label={rule.severity} />
            <StatusBadge label={rule.status} />
          </>
        }
        facts={[
          { label: "Rule ID", value: rule.rule_id },
          { label: "Control", value: rule.control_code || "—" },
        ]}
        tabs={[
          { key: "overview", label: "Check & Finding Details" },
          { key: "mapped", label: "Mapped Elements", count: bundle.controls.length },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <SectionCard title="STIG check findings & comments" hint="Click to edit · Auto-saves">
                <div>
                  <div className="mb-1 text-xs font-medium text-muted-foreground">
                    Finding details
                  </div>
                  <EditableProse
                    value={rule.finding_details}
                    ariaLabel="Finding details"
                    rows={4}
                    placeholder="Click to document host scan output or manual check evidence…"
                    onSave={(next) =>
                      saveStigField({ finding_details: next }, "Finding details saved")
                    }
                  />
                </div>
                <div>
                  <div className="mb-1 text-xs font-medium text-muted-foreground">Comments</div>
                  <EditableProse
                    value={rule.comments}
                    ariaLabel="STIG comments"
                    rows={3}
                    placeholder="Click to add verification comments…"
                    onSave={(next) => saveStigField({ comments: next }, "Comments saved")}
                  />
                </div>
              </SectionCard>
            )}

            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="STIG details"
            rows={[
              {
                label: "Rule ID",
                value: <span className="font-mono text-xs">{rule.rule_id}</span>,
              },
              {
                label: "Vuln ID",
                value: <span className="font-mono text-xs">{rule.vuln_id}</span>,
              },
              { label: "Severity", value: <StatusBadge label={rule.severity} /> },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={rule.status}
                    ariaLabel="STIG status"
                    options={toOptions(STIG_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || rule.status} />}
                    onSave={(next) => saveStigField({ status: next }, "STIG status updated")}
                  />
                ),
              },
              {
                label: "Control",
                value: rule.control_code ? (
                  <button
                    type="button"
                    onClick={() => navigate(`/controls/${encodeURIComponent(rule.control_code)}`)}
                    className="font-mono text-primary hover:underline cursor-pointer"
                  >
                    {rule.control_code}
                  </button>
                ) : (
                  "—"
                ),
              },
              { label: "Updated", value: rule.updated_at.slice(0, 10) },
            ]}
          />
        }
      />
    </div>
  );
}
