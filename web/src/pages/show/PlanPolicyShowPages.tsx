import { useState } from "react";
import { Trash2 } from "lucide-react";
import { api } from "@/api/client";
import { ArtifactDocumentViewer } from "@/components/primitives/ArtifactDocumentViewer";
import { ConfirmDialog } from "@/components/primitives/ConfirmDialog";
import {
  EditableDate,
  EditableProse,
  EditableSelect,
  EditableText,
} from "@/components/primitives/Editable";
import { AsideLayout, DetailsCard, RecordPageHeader } from "@/components/primitives/RecordLayout";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { Button } from "@/components/ui/button";
import { useApp } from "@/context/AppContext";
import { RecordLoadShell, useRecordBundle } from "@/hooks/useRecordBundle";
import { DOC_STATUSES } from "@/lib/vocabulary";
import type { PolicyRecord, SecurityPlanRecord } from "@/types";
import { MappedElementsSection, SectionCard, toOptions } from "./showShared";

/* ==================== SECURITY PLAN SHOW PAGE ==================== */

export function PlanShowPage({ id }: { id: string }) {
  const { users, toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<SecurityPlanRecord>("plan", id, true);
  const [tab, setTab] = useState<"overview" | "preview">("overview");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const plan = bundle?.record ?? null;

  if (!bundle || !plan) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/plans"
        backLabel="Back to plans"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const savePlanField = async (patch: Partial<SecurityPlanRecord>, label = "Plan updated") => {
    try {
      await api.updatePlan(plan.id, patch);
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
          { label: "Security plans", route: "/plans" },
        ]}
        currentTrailLabel={plan.code}
        controlCode={plan.code}
        title={plan.title}
        subtitle={`${plan.plan_type} · ${plan.version}`}
        badges={<StatusBadge label={plan.status} />}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-danger-border bg-card text-danger hover:bg-danger-soft"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete plan
          </Button>
        }
        facts={[
          { label: "Type", value: plan.plan_type },
          { label: "Version", value: plan.version },
          { label: "Owner", value: plan.owner || "Unassigned" },
        ]}
        tabs={[
          { key: "overview", label: "Editor" },
          { key: "preview", label: "Formatted Preview" },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <SectionCard title="Plan title & content" hint="Click to edit · Auto-saves">
                <EditableText
                  value={plan.title}
                  ariaLabel="Plan title"
                  displayClassName="text-[15px] font-semibold text-foreground"
                  onSave={(next) => savePlanField({ title: next }, "Plan title saved")}
                />
                <EditableProse
                  value={plan.content}
                  ariaLabel="Plan content"
                  rows={10}
                  onSave={(next) => savePlanField({ content: next }, "Plan content saved")}
                />
              </SectionCard>
            )}
            {tab === "preview" && (
              <SectionCard>
                <ArtifactDocumentViewer
                  title={plan.title}
                  sourceSystem="Local"
                  externalId={plan.code}
                  versionLabel={plan.version}
                  contentMarkdown={plan.content || "_No plan content authored yet._"}
                />
              </SectionCard>
            )}
          </>
        }
        aside={
          <DetailsCard
            title="Plan details"
            rows={[
              { label: "Code", value: <span className="font-mono text-xs">{plan.code}</span> },
              { label: "Type", value: plan.plan_type },
              {
                label: "Version",
                value: (
                  <EditableText
                    value={plan.version}
                    ariaLabel="Version"
                    onSave={(next) => savePlanField({ version: next }, "Version updated")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={plan.owner}
                    ariaLabel="Plan owner"
                    options={toOptions(
                      Array.from(
                        new Set([...(plan.owner ? [plan.owner] : []), ...users.map((u) => u.name)]),
                      ),
                    )}
                    onSave={(next) => savePlanField({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Review due",
                value: (
                  <EditableDate
                    value={plan.review_due}
                    ariaLabel="Review due date"
                    onSave={(next) => savePlanField({ review_due: next }, "Review date updated")}
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={plan.status}
                    ariaLabel="Plan status"
                    options={toOptions(DOC_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || plan.status} />}
                    onSave={(next) => savePlanField({ status: next }, "Status updated")}
                  />
                ),
              },
            ]}
          />
        }
      />

      <ConfirmDialog
        open={deleteOpen}
        title={`Delete ${plan.code}?`}
        message={`This permanently removes ${plan.title}.`}
        confirmLabel="Delete plan"
        tone="danger"
        onCancel={() => setDeleteOpen(false)}
        onConfirm={async () => {
          try {
            await api.deletePlan(plan.id);
            setDeleteOpen(false);
            toast(`Deleted ${plan.code}`);
            bump();
            navigate("/plans", { replace: true });
          } catch (err) {
            toast(err instanceof Error ? err.message : "Failed to delete plan", "error");
          }
        }}
      />
    </div>
  );
}

/* ==================== POLICY SHOW PAGE ==================== */

export function PolicyShowPage({ id }: { id: string }) {
  const { users, toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<PolicyRecord>("policy", id, true);
  const [tab, setTab] = useState<"overview" | "mapped">("overview");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const policy = bundle?.record ?? null;

  if (!bundle || !policy) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/policies"
        backLabel="Back to policies"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const savePolicyField = async (patch: Partial<PolicyRecord>, label = "Policy updated") => {
    try {
      await api.updatePolicy(policy.id, patch);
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
          { label: "Policies", route: "/policies" },
        ]}
        currentTrailLabel={policy.code}
        controlCode={policy.code}
        title={policy.title}
        subtitle={`${policy.category} · Owner ${policy.owner}`}
        badges={<StatusBadge label={policy.status} />}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="border-danger-border bg-card text-danger hover:bg-danger-soft"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete policy
          </Button>
        }
        facts={[
          { label: "Category", value: policy.category },
          { label: "Next review", value: policy.next_review || "—" },
          { label: "Owner", value: policy.owner || "Unassigned" },
        ]}
        tabs={[
          { key: "overview", label: "Policy Statement" },
          { key: "mapped", label: "Mapped Elements", count: bundle.controls.length },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <AsideLayout
        main={
          <>
            {tab === "overview" && (
              <SectionCard title="Policy title & summary" hint="Click to edit · Auto-saves">
                <EditableText
                  value={policy.title}
                  ariaLabel="Policy title"
                  displayClassName="text-[15px] font-semibold text-foreground"
                  onSave={(next) => savePolicyField({ title: next }, "Policy title saved")}
                />
                <EditableProse
                  value={policy.summary}
                  ariaLabel="Policy summary"
                  rows={6}
                  onSave={(next) => savePolicyField({ summary: next }, "Policy summary saved")}
                />
              </SectionCard>
            )}
            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="Policy details"
            rows={[
              { label: "Code", value: <span className="font-mono text-xs">{policy.code}</span> },
              {
                label: "Category",
                value: (
                  <EditableText
                    value={policy.category}
                    ariaLabel="Policy category"
                    onSave={(next) => savePolicyField({ category: next }, "Category updated")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={policy.owner}
                    ariaLabel="Policy owner"
                    options={toOptions(
                      Array.from(
                        new Set([
                          ...(policy.owner ? [policy.owner] : []),
                          ...users.map((u) => u.name),
                        ]),
                      ),
                    )}
                    onSave={(next) => savePolicyField({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Next review",
                value: (
                  <EditableDate
                    value={policy.next_review}
                    ariaLabel="Next review date"
                    onSave={(next) => savePolicyField({ next_review: next }, "Review date updated")}
                  />
                ),
              },
              {
                label: "Mapped controls",
                value: (
                  <EditableText
                    value={policy.mapped_controls.join(", ")}
                    mono
                    ariaLabel="Mapped controls"
                    onSave={(next) =>
                      savePolicyField(
                        {
                          mapped_controls: next
                            .split(/[\s,]+/)
                            .map((s) => s.trim().toUpperCase())
                            .filter(Boolean),
                        },
                        "Mapped controls updated",
                      )
                    }
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={policy.status}
                    ariaLabel="Policy status"
                    options={toOptions(DOC_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || policy.status} />}
                    onSave={(next) => savePolicyField({ status: next }, "Status updated")}
                  />
                ),
              },
            ]}
          />
        }
      />

      <ConfirmDialog
        open={deleteOpen}
        title={`Delete ${policy.code}?`}
        message={`This permanently removes ${policy.title}.`}
        confirmLabel="Delete policy"
        tone="danger"
        onCancel={() => setDeleteOpen(false)}
        onConfirm={async () => {
          try {
            await api.deletePolicy(policy.id);
            setDeleteOpen(false);
            toast(`Deleted ${policy.code}`);
            bump();
            navigate("/policies", { replace: true });
          } catch (err) {
            toast(err instanceof Error ? err.message : "Failed to delete policy", "error");
          }
        }}
      />
    </div>
  );
}
