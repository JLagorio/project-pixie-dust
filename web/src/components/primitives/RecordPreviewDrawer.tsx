import { useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "cn";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import {
  ASSESSMENT_STATUSES,
  ASSET_STATUSES,
  CONTROL_ASMT_STATUSES,
  CONTROL_IMPL_STATUSES,
  CONTROL_RESPONSIBILITIES,
  DOC_STATUSES,
  EVIDENCE_KINDS,
  FINDING_SEVERITIES,
  FINDING_STATUSES,
  POAM_STATUSES,
  REQUIREMENT_STATUSES,
  RISK_AO_DECISIONS,
  RISK_STATUSES,
  SBOM_STATUSES,
  STIG_STATUSES,
  toSelectOptions,
} from "../../lib/vocabulary";
import type {
  Assessment,
  Control,
  Evidence,
  Finding,
  InventoryAsset,
  PoamItem,
  PolicyRecord,
  Program,
  RecordDetailBundle,
  Requirement,
  Risk,
  SecurityPlanRecord,
  StigRule,
  SystemRecord,
} from "../../types";
import { ArtifactDocumentViewer, SourceSystemBadge } from "./ArtifactDocumentViewer";
import { CommentsThread } from "./CommentsThread";
import { Drawer } from "./Drawer";
import { EditableDate, EditableProse, EditableSelect, EditableText } from "./Editable";
import { LineTabs } from "./LineTabs";
import { AuditTimelineCard } from "./RecordLayout";
import {
  countMappedElements,
  MappedElementsStack,
  type MappedItem,
} from "./RelatedRecordsCard";
import { StatusBadge } from "./StatusBadge";

export interface PreviewTarget {
  kind:
    | "program"
    | "system"
    | "control"
    | "requirement"
    | "evidence"
    | "finding"
    | "poam"
    | "risk"
    | "stig"
    | "assessment"
    | "plan"
    | "policy"
    | "asset"
    | "task"
    | "product"
    | "component"
    | "supplier"
    | "framework";
  id: string;
  initialTab?: "preview" | "mapped" | "comments" | "history";
  label?: string;
}

const KIND_META: Record<
  PreviewTarget["kind"],
  { label: string; routePrefix: string; commentEntity: string }
> = {
  program: { label: "Program", routePrefix: "/p", commentEntity: "program" },
  system: { label: "System", routePrefix: "/systems", commentEntity: "system" },
  control: { label: "Control", routePrefix: "/controls", commentEntity: "control" },
  requirement: {
    label: "Requirement",
    routePrefix: "/requirements",
    commentEntity: "requirement",
  },
  evidence: { label: "Evidence", routePrefix: "/evidence", commentEntity: "evidence" },
  finding: { label: "Finding", routePrefix: "/findings", commentEntity: "finding" },
  poam: { label: "POA&M", routePrefix: "/poam", commentEntity: "poam" },
  risk: { label: "Risk", routePrefix: "/risks", commentEntity: "risk" },
  stig: { label: "STIG check", routePrefix: "/stig", commentEntity: "stig" },
  assessment: {
    label: "Assessment",
    routePrefix: "/assessments",
    commentEntity: "assessment",
  },
  plan: { label: "Plan", routePrefix: "/plans", commentEntity: "plan" },
  policy: { label: "Policy", routePrefix: "/policies", commentEntity: "policy" },
  asset: { label: "Asset", routePrefix: "/inventory", commentEntity: "asset" },
  task: { label: "Work item", routePrefix: "/my-work", commentEntity: "task" },
  product: { label: "Product", routePrefix: "/products", commentEntity: "product" },
  component: { label: "Component", routePrefix: "/components", commentEntity: "component" },
  supplier: { label: "Supplier", routePrefix: "/suppliers", commentEntity: "supplier" },
  framework: { label: "Framework", routePrefix: "/frameworks", commentEntity: "framework" },
};

const toOptions = (opts: readonly string[]) => toSelectOptions(opts);

function CodeChip({ children }: { children: ReactNode }) {
  return (
    <Badge
      variant="secondary"
      className="shrink-0 rounded-md bg-muted px-2 py-0.5 font-mono text-[11.5px] font-medium text-muted-foreground"
    >
      {children}
    </Badge>
  );
}

function PropRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-2 py-1">
      <span className="w-[104px] shrink-0 text-xs font-medium text-muted-foreground">
        {label}
      </span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function RecordPreviewDrawer({
  target,
  onClose,
  positionLabel,
  onPrev,
  onNext,
}: {
  target: PreviewTarget | null;
  onClose: () => void;
  positionLabel?: string;
  onPrev?: () => void;
  onNext?: () => void;
}) {
  const { activeProgramId, setActiveProgramId, navigate, revision, toast, bump, users } = useApp();
  const [stack, setStack] = useState<PreviewTarget[]>([]);
  const [bundle, setBundle] = useState<RecordDetailBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<"preview" | "mapped" | "comments" | "history">("mapped");
  const [evCitations, setEvCitations] = useState<
    Array<{ id: string; control_code: string; objective_id: string; locator: string; excerpt: string }>
  >([]);

  const targetKind = target?.kind ?? null;
  const targetId = target?.id ?? null;
  const targetInitialTab = target?.initialTab;

  useEffect(() => {
    if (!targetKind || !targetId) {
      setStack([]);
      setBundle(null);
      setEvCitations([]);
      return;
    }
    setStack([{ kind: targetKind, id: targetId, label: target?.label }]);
    if (targetInitialTab) {
      setTab(targetInitialTab);
    } else if (targetKind === "evidence" || targetKind === "plan" || targetKind === "policy") {
      setTab("preview");
    } else {
      setTab("mapped");
    }
  }, [targetKind, targetId, targetInitialTab, target?.label]);

  const current = stack[stack.length - 1] || null;
  const isNested = stack.length > 1;
  const currentKind = current?.kind ?? null;
  const currentId = current?.id ?? null;

  useEffect(() => {
    if (!currentKind || !currentId) return;
    let cancelled = false;
    setBundle(null);
    setEvCitations([]);
    setLoading(true);
    const scope = activeProgramId || undefined;
    api
      .getRecordDetail(currentKind, currentId, scope)
      .then((res) => {
        if (!cancelled) setBundle(res);
      })
      .catch(() => {
        if (!cancelled) setBundle(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    if (currentKind === "evidence") {
      api
        .listEvidenceCitations(currentId)
        .then((cits) => {
          if (!cancelled) setEvCitations(cits);
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [currentKind, currentId, activeProgramId, revision]);

  if (!target || !current) return null;

  const meta = KIND_META[current.kind];
  const activeBundle = bundle && bundle.kind === current.kind ? bundle : null;
  const rec = (activeBundle?.record || {}) as Record<string, unknown>;
  const mappedCount = countMappedElements(activeBundle);
  const historyCount = activeBundle?.audit_events.length || 0;

  const fullRoute =
    current.kind === "program"
      ? `/p/${encodeURIComponent(String(rec.code || current.id))}/overview`
      : `${meta.routePrefix}/${encodeURIComponent(
          current.kind === "control" && rec.code ? String(rec.code) : current.id,
        )}`;

  const openItemFull = (item: MappedItem) => {
    onClose();
    navigate(item.route);
  };

  const pushPreview = (item: MappedItem) => {
    setBundle(null);
    setStack((prev) => [...prev, { kind: item.kind, id: item.id, label: item.code || item.title }]);
    setTab(item.kind === "evidence" ? "preview" : "mapped");
  };

  const popPreview = () => {
    setBundle(null);
    setStack((prev) => {
      const next = prev.length > 1 ? prev.slice(0, -1) : prev;
      const top = next[next.length - 1];
      setTab(
        top && (top.kind === "evidence" || top.kind === "plan" || top.kind === "policy")
          ? "preview"
          : "mapped",
      );
      return next;
    });
  };

  const saveAndToast = async (fn: () => Promise<unknown>, label = "Updated") => {
    try {
      await fn();
      toast(label);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to save", "error");
      throw err;
    }
  };

  const makeUserOptions = (currentVal?: string) => {
    const names = Array.from(
      new Set([
        ...(currentVal && currentVal.trim() ? [currentVal.trim()] : []),
        ...users.map((u) => u.name).filter(Boolean),
      ]),
    );
    return toSelectOptions(names);
  };

  const renderHeaderAndFields = () => {
    if (!activeBundle) return null;

    if (current.kind === "program") {
      const p = rec as unknown as Program;
      return (
        <div className="space-y-3 border-b border-border pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <CodeChip>{p.code}</CodeChip>
              <EditableText
                value={p.name}
                ariaLabel="Program name"
                displayClassName="text-[17px] font-semibold text-foreground"
                onSave={(next) =>
                  saveAndToast(() => api.updateProgram(p.id, { name: next }), "Program name updated")
                }
              />
            </div>
            <EditableSelect
              value={p.status}
              ariaLabel="Program status"
              options={toOptions(["Active", "In Assessment", "Authorized", "Hold", "Archived"])}
              renderValue={(sel) => <StatusBadge label={sel?.label || p.status} />}
              onSave={(next) =>
                saveAndToast(() => api.updateProgram(p.id, { status: next }), "Status updated")
              }
            />
          </div>
          <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            <PropRow label="Phase">
              <EditableSelect
                value={p.acq_phase}
                ariaLabel="Acquisition phase"
                options={toOptions(["MSA", "TMRR", "EMD", "Production & Deployment", "O&S"])}
                onSave={(next) =>
                  saveAndToast(
                    () => api.updateProgram(p.id, { acq_phase: next }),
                    "Acquisition phase updated",
                  )
                }
              />
            </PropRow>
            <PropRow label="RMF step">
              <EditableSelect
                value={p.rmf_step}
                ariaLabel="RMF step"
                options={toOptions([
                  "Prepare",
                  "Categorize",
                  "Select",
                  "Implement",
                  "Assess",
                  "Authorize",
                  "Monitor",
                ])}
                onSave={(next) =>
                  saveAndToast(() => api.updateProgram(p.id, { rmf_step: next }), "RMF step updated")
                }
              />
            </PropRow>
            <PropRow label="Business line">
              <EditableText
                value={p.business_line || ""}
                placeholder="Add business line…"
                ariaLabel="Business line"
                onSave={(next) =>
                  saveAndToast(
                    () => api.updateProgram(p.id, { business_line: next }),
                    "Business line updated",
                  )
                }
              />
            </PropRow>
            <PropRow label="Host">
              <EditableText
                value={p.host}
                ariaLabel="Host enclave"
                onSave={(next) =>
                  saveAndToast(() => api.updateProgram(p.id, { host: next }), "Host updated")
                }
              />
            </PropRow>
            <PropRow label="Owner">
              <EditableSelect
                value={p.owner}
                ariaLabel="Program owner"
                options={makeUserOptions(p.owner)}
                onSave={(next) =>
                  saveAndToast(() => api.updateProgram(p.id, { owner: next }), "Owner updated")
                }
              />
            </PropRow>
            <PropRow label="Target ATO">
              <EditableDate
                value={p.target_date || ""}
                ariaLabel="Target ATO date"
                onSave={(next) =>
                  saveAndToast(
                    () => api.updateProgram(p.id, { target_date: next }),
                    "Target ATO updated",
                  )
                }
              />
            </PropRow>
          </div>
          <EditableProse
            value={p.description || ""}
            ariaLabel="Program description"
            placeholder="Add mission & boundary summary…"
            rows={2}
            onSave={(next) =>
              saveAndToast(
                () => api.updateProgram(p.id, { description: next }),
                "Description updated",
              )
            }
          />
        </div>
      );
    }

    if (current.kind === "system") {
      const s = rec as unknown as SystemRecord;
      return (
        <>
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <CodeChip>{s.code}</CodeChip>
                <EditableText
                  value={s.name}
                  ariaLabel="System name"
                  displayClassName="text-[17px] font-semibold text-foreground"
                  onSave={(next) =>
                    saveAndToast(() => api.updateSystem(s.id, { name: next }), "System updated")
                  }
                />
              </div>
              <StatusBadge label={s.status} />
            </div>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <PropRow label="Kind">
                <EditableSelect
                  value={s.kind}
                  ariaLabel="System kind"
                  options={toOptions(["System", "Subsystem", "Enclave", "Platform"])}
                  onSave={(next) =>
                    saveAndToast(() => api.updateSystem(s.id, { kind: next }), "Kind updated")
                  }
                />
              </PropRow>
              <PropRow label="Status">
                <EditableSelect
                  value={s.status}
                  ariaLabel="System status"
                  options={toOptions(["Active", "In Baseline", "Authorized", "Monitoring", "Decommissioned"])}
                  renderValue={(sel) => <StatusBadge label={sel?.label || s.status} />}
                  onSave={(next) =>
                    saveAndToast(() => api.updateSystem(s.id, { status: next }), "Status updated")
                  }
                />
              </PropRow>
              <PropRow label="Owner">
                <EditableSelect
                  value={s.owner}
                  ariaLabel="System owner"
                  placeholder="Assign owner…"
                  options={makeUserOptions(s.owner)}
                  onSave={(next) =>
                    saveAndToast(() => api.updateSystem(s.id, { owner: next }), "Owner updated")
                  }
                />
              </PropRow>
              <PropRow label="Baseline">
                <EditableText
                  value={s.baseline_name}
                  ariaLabel="Baseline name"
                  placeholder="Set baseline…"
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateSystem(s.id, { baseline_name: next }),
                      "Baseline updated",
                    )
                  }
                />
              </PropRow>
            </div>
          </div>
          <div className="space-y-1.5 py-3">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              Boundary &amp; hardware scope
            </div>
            <EditableProse
              value={s.description}
              ariaLabel="System description"
              rows={3}
              onSave={(next) =>
                saveAndToast(
                  () => api.updateSystem(s.id, { description: next }),
                  "Description updated",
                )
              }
            />
          </div>
        </>
      );
    }

    if (current.kind === "control") {
      const c = rec as unknown as Control;
      return (
        <>
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <CodeChip>{c.code}</CodeChip>
                <span className="truncate text-[17px] font-semibold text-foreground">{c.title}</span>
              </div>
              {c.assessment_status !== "Satisfied" && (
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() =>
                    void saveAndToast(
                      () =>
                        api.updateControl(c.id, {
                          implementation_status: "Implemented",
                          assessment_status: "Satisfied",
                        }),
                      `${c.code} marked Satisfied`,
                    )
                  }
                  className="rounded-lg bg-success-soft px-2.5 py-1 text-[11.5px] font-semibold text-success hover:bg-success-soft/80 hover:text-success"
                >
                  Mark Satisfied
                </Button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <PropRow label="Implementation">
                <EditableSelect
                  value={c.implementation_status}
                  ariaLabel="Implementation status"
                  options={toOptions(CONTROL_IMPL_STATUSES)}
                  renderValue={(sel) => (
                    <StatusBadge label={sel?.label || c.implementation_status} />
                  )}
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateControl(c.id, { implementation_status: next }),
                      "Implementation updated",
                    )
                  }
                />
              </PropRow>
              <PropRow label="Assessment">
                <EditableSelect
                  value={c.assessment_status}
                  ariaLabel="Assessment status"
                  options={toOptions(CONTROL_ASMT_STATUSES)}
                  renderValue={(sel) => <StatusBadge label={sel?.label || c.assessment_status} />}
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateControl(c.id, { assessment_status: next }),
                      "Assessment updated",
                    )
                  }
                />
              </PropRow>
              <PropRow label="Responsibility">
                <EditableSelect
                  value={c.responsibility}
                  ariaLabel="Control responsibility"
                  options={toOptions(CONTROL_RESPONSIBILITIES)}
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateControl(c.id, { responsibility: next }),
                      "Responsibility updated",
                    )
                  }
                />
              </PropRow>
              <PropRow label="Owner">
                <EditableSelect
                  value={c.owner}
                  ariaLabel="Control owner"
                  placeholder="Assign owner…"
                  options={makeUserOptions(c.owner)}
                  onSave={(next) =>
                    saveAndToast(() => api.updateControl(c.id, { owner: next }), "Owner updated")
                  }
                />
              </PropRow>
            </div>
          </div>
          <div className="space-y-1.5 py-3">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              Implementation statement
            </div>
            <EditableProse
              value={c.narrative}
              ariaLabel="Control implementation"
              rows={4}
              placeholder="Click to author control implementation…"
              onSave={(next) =>
                saveAndToast(
                  () => api.updateControl(c.id, { narrative: next }),
                  "Implementation saved",
                )
              }
            />
          </div>
        </>
      );
    }

    if (current.kind === "requirement") {
      const r = rec as unknown as Requirement;
      return (
        <>
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <CodeChip>{r.code}</CodeChip>
                <EditableText
                  value={r.title}
                  ariaLabel="Requirement title"
                  displayClassName="text-[17px] font-semibold text-foreground"
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateRequirement(r.id, { title: next }),
                      "Requirement updated",
                    )
                  }
                />
              </div>
              <StatusBadge label={r.status} />
            </div>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <PropRow label="Status">
                <EditableSelect
                  value={r.status}
                  ariaLabel="Requirement status"
                  options={toOptions(REQUIREMENT_STATUSES)}
                  renderValue={(sel) => <StatusBadge label={sel?.label || r.status} />}
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateRequirement(r.id, { status: next }),
                      "Status updated",
                    )
                  }
                />
              </PropRow>
              <PropRow label="Allocated to">
                <EditableText
                  value={r.allocated_to}
                  ariaLabel="Subsystem allocation"
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateRequirement(r.id, { allocated_to: next }),
                      "Allocation updated",
                    )
                  }
                />
              </PropRow>
              <PropRow label="Controls">
                <EditableText
                  value={(r.control_codes || []).join(", ")}
                  mono
                  ariaLabel="Mapped controls"
                  onSave={(next) =>
                    saveAndToast(
                      () =>
                        api.updateRequirement(r.id, {
                          control_codes: next
                            .split(/[\s,]+/)
                            .map((s) => s.trim().toUpperCase())
                            .filter(Boolean),
                        }),
                      "Controls updated",
                    )
                  }
                />
              </PropRow>
              <PropRow label="Owner">
                <EditableSelect
                  value={r.owner}
                  ariaLabel="Requirement owner"
                  options={makeUserOptions(r.owner)}
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateRequirement(r.id, { owner: next }),
                      "Owner updated",
                    )
                  }
                />
              </PropRow>
            </div>
          </div>
          <div className="space-y-1.5 py-3">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              Specification &amp; verification method
            </div>
            <EditableProse
              value={r.statement}
              ariaLabel="Requirement statement"
              rows={3}
              onSave={(next) =>
                saveAndToast(
                  () => api.updateRequirement(r.id, { statement: next }),
                  "Statement saved",
                )
              }
            />
          </div>
        </>
      );
    }

    if (current.kind === "evidence") {
      const e = rec as unknown as Evidence;
      return (
        <>
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <CodeChip>{e.code}</CodeChip>
                <SourceSystemBadge source={e.source_system} />
                <EditableText
                  value={e.title}
                  ariaLabel="Evidence title"
                  displayClassName="text-[17px] font-semibold text-foreground"
                  onSave={(next) =>
                    saveAndToast(() => api.updateEvidence(e.id, { title: next }), "Evidence updated")
                  }
                />
              </div>
              <div className="flex items-center gap-1.5">
                <StatusBadge label={e.status} />
                {e.status !== "Accepted" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() =>
                      void saveAndToast(
                        () => api.reviewEvidence(e.id, { status: "Accepted" }),
                        `${e.code} accepted`,
                      )
                    }
                    className="rounded-lg bg-success-soft px-2.5 py-1 text-[11.5px] font-semibold text-success hover:bg-success-soft/80 hover:text-success"
                  >
                    Approve
                  </Button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <PropRow label="Kind">
                <EditableSelect
                  value={e.kind}
                  ariaLabel="Evidence kind"
                  options={toOptions(EVIDENCE_KINDS)}
                  onSave={(next) =>
                    saveAndToast(() => api.updateEvidence(e.id, { kind: next }), "Kind updated")
                  }
                />
              </PropRow>
              <PropRow label="Owner">
                <EditableSelect
                  value={e.owner}
                  ariaLabel="Evidence owner"
                  options={makeUserOptions(e.owner)}
                  onSave={(next) =>
                    saveAndToast(() => api.updateEvidence(e.id, { owner: next }), "Owner updated")
                  }
                />
              </PropRow>
              <PropRow label="Control">
                <EditableText
                  value={e.control_code}
                  mono
                  ariaLabel="Mapped control"
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateEvidence(e.id, { control_code: next }),
                      "Control mapping updated",
                    )
                  }
                />
              </PropRow>
              <PropRow label="Renew by">
                <EditableDate
                  value={e.renew_by}
                  ariaLabel="Renew by date"
                  onSave={(next) =>
                    saveAndToast(() => api.updateEvidence(e.id, { renew_by: next }), "Renew date saved")
                  }
                />
              </PropRow>
            </div>
          </div>
          {e.review_note && (
            <div className="py-2 text-[12.5px] text-muted-foreground">
              <span className="font-semibold text-foreground">Review note:</span> {e.review_note}
            </div>
          )}
        </>
      );
    }

    if (current.kind === "finding") {
      const f = rec as unknown as Finding;
      return (
        <>
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <CodeChip>{f.control_code || f.kind}</CodeChip>
                <span className="truncate text-[17px] font-semibold text-foreground">{f.title}</span>
              </div>
              <StatusBadge label={f.severity} />
            </div>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <PropRow label="Status">
                <EditableSelect
                  value={f.status}
                  ariaLabel="Finding status"
                  options={toOptions(FINDING_STATUSES)}
                  renderValue={(sel) => <StatusBadge label={sel?.label || f.status} />}
                  onSave={(next) =>
                    saveAndToast(() => api.updateFinding(f.id, { status: next }), "Status updated")
                  }
                />
              </PropRow>
              <PropRow label="Severity">
                <EditableSelect
                  value={f.severity}
                  ariaLabel="Finding severity"
                  options={toOptions(FINDING_SEVERITIES)}
                  onSave={(next) =>
                    saveAndToast(() => api.updateFinding(f.id, { severity: next }), "Severity updated")
                  }
                />
              </PropRow>
              <PropRow label="Owner">
                <EditableSelect
                  value={f.owner}
                  ariaLabel="Finding owner"
                  options={makeUserOptions(f.owner)}
                  onSave={(next) =>
                    saveAndToast(() => api.updateFinding(f.id, { owner: next }), "Owner updated")
                  }
                />
              </PropRow>
              <PropRow label="Due date">
                <EditableDate
                  value={f.due_date}
                  ariaLabel="Finding due date"
                  onSave={(next) =>
                    saveAndToast(() => api.updateFinding(f.id, { due_date: next }), "Due date saved")
                  }
                />
              </PropRow>
            </div>
          </div>
          <div className="space-y-1.5 py-3">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              Technical finding details
            </div>
            <EditableProse
              value={f.description}
              ariaLabel="Finding description"
              rows={3}
              onSave={(next) =>
                saveAndToast(
                  () => api.updateFinding(f.id, { description: next }),
                  "Description updated",
                )
              }
            />
          </div>
        </>
      );
    }

    if (current.kind === "poam") {
      const p = rec as unknown as PoamItem;
      return (
        <>
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <CodeChip>{p.code}</CodeChip>
                <span className="truncate text-[17px] font-semibold text-foreground">{p.title}</span>
              </div>
              <StatusBadge label={p.severity} />
            </div>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <PropRow label="Status">
                <EditableSelect
                  value={p.status}
                  ariaLabel="POA&M status"
                  options={toOptions(POAM_STATUSES)}
                  renderValue={(sel) => <StatusBadge label={sel?.label || p.status} />}
                  onSave={(next) =>
                    saveAndToast(() => api.updatePoam(p.id, { status: next }), "Status updated")
                  }
                />
              </PropRow>
              <PropRow label="Owner">
                <EditableSelect
                  value={p.owner}
                  ariaLabel="POA&M owner"
                  options={makeUserOptions(p.owner)}
                  onSave={(next) =>
                    saveAndToast(() => api.updatePoam(p.id, { owner: next }), "Owner updated")
                  }
                />
              </PropRow>
              <PropRow label="Resources">
                <EditableText
                  value={p.resources}
                  ariaLabel="POA&M resources"
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updatePoam(p.id, { resources: next }),
                      "Resources updated",
                    )
                  }
                />
              </PropRow>
              <PropRow label="Due date">
                <EditableDate
                  value={p.due_date}
                  ariaLabel="Due date"
                  onSave={(next) =>
                    saveAndToast(() => api.updatePoam(p.id, { due_date: next }), "Due date saved")
                  }
                />
              </PropRow>
            </div>
          </div>
          <div className="space-y-1.5 py-3">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              Milestones &amp; remediation plan
            </div>
            <EditableProse
              value={p.milestones}
              ariaLabel="Remediation milestones"
              rows={3}
              onSave={(next) =>
                saveAndToast(() => api.updatePoam(p.id, { milestones: next }), "Milestones saved")
              }
            />
          </div>
        </>
      );
    }

    if (current.kind === "risk") {
      const r = rec as unknown as Risk;
      return (
        <>
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <CodeChip>{r.control_code || "RISK"}</CodeChip>
                <span className="truncate text-[17px] font-semibold text-foreground">{r.title}</span>
              </div>
              <StatusBadge label={r.severity} />
            </div>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <PropRow label="Status">
                <EditableSelect
                  value={r.status}
                  ariaLabel="Risk status"
                  options={toOptions(RISK_STATUSES)}
                  renderValue={(sel) => <StatusBadge label={sel?.label || r.status} />}
                  onSave={(next) =>
                    saveAndToast(() => api.updateRisk(r.id, { status: next }), "Status updated")
                  }
                />
              </PropRow>
              <PropRow label="AO decision">
                <EditableSelect
                  value={r.ao_decision || ""}
                  placeholder="Pending…"
                  ariaLabel="AO decision"
                  options={toOptions(RISK_AO_DECISIONS)}
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateRisk(r.id, { ao_decision: next }),
                      "AO decision updated",
                    )
                  }
                />
              </PropRow>
              <PropRow label="Owner">
                <EditableSelect
                  value={r.owner}
                  ariaLabel="Risk owner"
                  options={makeUserOptions(r.owner)}
                  onSave={(next) =>
                    saveAndToast(() => api.updateRisk(r.id, { owner: next }), "Owner updated")
                  }
                />
              </PropRow>
              <PropRow label="Due date">
                <EditableDate
                  value={r.due_date}
                  ariaLabel="Risk due date"
                  onSave={(next) =>
                    saveAndToast(() => api.updateRisk(r.id, { due_date: next }), "Due date saved")
                  }
                />
              </PropRow>
            </div>
          </div>
          <div className="space-y-1.5 py-3">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              Mitigation rationale
            </div>
            <EditableProse
              value={r.rationale}
              ariaLabel="Risk rationale"
              rows={3}
              onSave={(next) =>
                saveAndToast(() => api.updateRisk(r.id, { rationale: next }), "Rationale saved")
              }
            />
          </div>
        </>
      );
    }

    if (current.kind === "stig") {
      const s = rec as unknown as StigRule;
      return (
        <>
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <CodeChip>{s.vuln_id}</CodeChip>
                <span className="truncate text-base font-semibold text-foreground">{s.title}</span>
              </div>
              <StatusBadge label={s.severity} />
            </div>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <PropRow label="Status">
                <EditableSelect
                  value={s.status}
                  ariaLabel="STIG status"
                  options={toOptions(STIG_STATUSES)}
                  renderValue={(sel) => <StatusBadge label={sel?.label || s.status} />}
                  onSave={(next) =>
                    saveAndToast(() => api.updateStig(s.id, { status: next }), "STIG check updated")
                  }
                />
              </PropRow>
              <PropRow label="System">
                <span className="truncate px-1.5 text-[13px] font-medium text-foreground">
                  {s.system_id || "—"}
                </span>
              </PropRow>
              <PropRow label="Rule ID">
                <span className="font-mono text-xs text-muted-foreground">{s.rule_id}</span>
              </PropRow>
              <PropRow label="Control">
                <span className="font-mono text-xs text-muted-foreground">
                  {s.control_code || "—"}
                </span>
              </PropRow>
            </div>
          </div>
          <div className="space-y-1.5 py-3">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              Verification comment
            </div>
            <EditableProse
              value={s.comments}
              ariaLabel="STIG verification comments"
              rows={3}
              placeholder="Click to record verification notes…"
              onSave={(next) =>
                saveAndToast(() => api.updateStig(s.id, { comments: next }), "Comment saved")
              }
            />
          </div>
        </>
      );
    }

    if (current.kind === "assessment") {
      const a = rec as unknown as Assessment;
      return (
        <>
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <CodeChip>{a.kind}</CodeChip>
                <EditableText
                  value={a.title}
                  ariaLabel="Assessment title"
                  displayClassName="text-[17px] font-semibold text-foreground"
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateAssessment(a.id, { title: next }),
                      "Assessment updated",
                    )
                  }
                />
              </div>
              <StatusBadge label={a.status} />
            </div>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <PropRow label="Status">
                <EditableSelect
                  value={a.status}
                  ariaLabel="Assessment status"
                  options={toOptions(ASSESSMENT_STATUSES)}
                  renderValue={(sel) => <StatusBadge label={sel?.label || a.status} />}
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateAssessment(a.id, { status: next }),
                      "Status updated",
                    )
                  }
                />
              </PropRow>
              <PropRow label="Kind">
                <EditableText
                  value={a.kind}
                  ariaLabel="Assessment kind"
                  onSave={(next) =>
                    saveAndToast(() => api.updateAssessment(a.id, { kind: next }), "Kind updated")
                  }
                />
              </PropRow>
              <PropRow label="Lead">
                <EditableSelect
                  value={a.lead_assessor}
                  ariaLabel="Lead assessor"
                  options={makeUserOptions(a.lead_assessor)}
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateAssessment(a.id, { lead_assessor: next }),
                      "Lead updated",
                    )
                  }
                />
              </PropRow>
              <PropRow label="Window end">
                <EditableDate
                  value={a.window_end}
                  ariaLabel="Assessment end date"
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updateAssessment(a.id, { window_end: next }),
                      "Window updated",
                    )
                  }
                />
              </PropRow>
            </div>
          </div>
          <div className="space-y-1.5 py-3">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              Scope &amp; findings summary
            </div>
            <EditableProse
              value={a.summary}
              ariaLabel="Assessment summary"
              rows={3}
              onSave={(next) =>
                saveAndToast(
                  () => api.updateAssessment(a.id, { summary: next }),
                  "Summary updated",
                )
              }
            />
          </div>
        </>
      );
    }

    if (current.kind === "plan") {
      const p = rec as unknown as SecurityPlanRecord;
      return (
        <>
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <CodeChip>{p.code}</CodeChip>
                <span className="truncate text-[17px] font-semibold text-foreground">{p.title}</span>
              </div>
              <StatusBadge label={p.status} />
            </div>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <PropRow label="Status">
                <EditableSelect
                  value={p.status}
                  ariaLabel="Plan status"
                  options={toOptions(DOC_STATUSES)}
                  renderValue={(sel) => <StatusBadge label={sel?.label || p.status} />}
                  onSave={(next) =>
                    saveAndToast(() => api.updatePlan(p.id, { status: next }), "Status updated")
                  }
                />
              </PropRow>
              <PropRow label="Version">
                <EditableText
                  value={p.version}
                  ariaLabel="Version"
                  onSave={(next) =>
                    saveAndToast(() => api.updatePlan(p.id, { version: next }), "Version updated")
                  }
                />
              </PropRow>
              <PropRow label="Owner">
                <EditableSelect
                  value={p.owner}
                  ariaLabel="Plan owner"
                  options={makeUserOptions(p.owner)}
                  onSave={(next) =>
                    saveAndToast(() => api.updatePlan(p.id, { owner: next }), "Owner updated")
                  }
                />
              </PropRow>
              <PropRow label="Review due">
                <EditableDate
                  value={p.review_due}
                  ariaLabel="Review due date"
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updatePlan(p.id, { review_due: next }),
                      "Review date saved",
                    )
                  }
                />
              </PropRow>
            </div>
          </div>
          <div className="space-y-1.5 py-3">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              Plan content
            </div>
            <EditableProse
              value={p.content}
              ariaLabel="Plan content"
              rows={4}
              onSave={(next) =>
                saveAndToast(() => api.updatePlan(p.id, { content: next }), "Plan saved")
              }
            />
          </div>
        </>
      );
    }

    if (current.kind === "policy") {
      const p = rec as unknown as PolicyRecord;
      return (
        <>
          <div className="space-y-2 border-b border-border pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <CodeChip>{p.code}</CodeChip>
                <span className="truncate text-[17px] font-semibold text-foreground">{p.title}</span>
              </div>
              <StatusBadge label={p.status} />
            </div>
            <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
              <PropRow label="Status">
                <EditableSelect
                  value={p.status}
                  ariaLabel="Policy status"
                  options={toOptions(DOC_STATUSES)}
                  renderValue={(sel) => <StatusBadge label={sel?.label || p.status} />}
                  onSave={(next) =>
                    saveAndToast(() => api.updatePolicy(p.id, { status: next }), "Status updated")
                  }
                />
              </PropRow>
              <PropRow label="Owner">
                <EditableSelect
                  value={p.owner}
                  ariaLabel="Policy owner"
                  options={makeUserOptions(p.owner)}
                  onSave={(next) =>
                    saveAndToast(() => api.updatePolicy(p.id, { owner: next }), "Owner updated")
                  }
                />
              </PropRow>
              <PropRow label="Category">
                <span className="px-1.5 text-[13px] font-medium text-foreground">
                  {p.category}
                </span>
              </PropRow>
              <PropRow label="Next review">
                <EditableDate
                  value={p.next_review}
                  ariaLabel="Next review"
                  onSave={(next) =>
                    saveAndToast(
                      () => api.updatePolicy(p.id, { next_review: next }),
                      "Review date saved",
                    )
                  }
                />
              </PropRow>
            </div>
          </div>
          <div className="space-y-1.5 py-3">
            <div className="text-[11.5px] font-semibold uppercase tracking-[0.04em] text-muted-foreground">
              Policy scope &amp; summary
            </div>
            <EditableProse
              value={p.summary}
              ariaLabel="Policy summary"
              rows={3}
              onSave={(next) =>
                saveAndToast(() => api.updatePolicy(p.id, { summary: next }), "Summary saved")
              }
            />
          </div>
        </>
      );
    }

    if (
      current.kind === "task" ||
      current.kind === "product" ||
      current.kind === "component" ||
      current.kind === "supplier" ||
      current.kind === "framework"
    ) {
      const codeVal = String(rec.code || rec.id || current.id);
      const titleVal = String(rec.title || rec.name || codeVal);
      const statusVal = String(rec.status || rec.approval_state || "Active");
      const summaryVal = String(
        rec.description || rec.summary || rec.notes || rec.version || "",
      );
      return (
        <div className="space-y-3 border-b border-border pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <CodeChip>{codeVal}</CodeChip>
              <span className="truncate text-[17px] font-semibold text-foreground">{titleVal}</span>
            </div>
            <StatusBadge label={statusVal} />
          </div>
          <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
            {Boolean(rec.owner) && (
              <PropRow label="Owner">
                <span className="px-1.5 text-[13px] font-medium text-foreground">
                  {String(rec.owner)}
                </span>
              </PropRow>
            )}
            {Boolean(rec.due_date) && (
              <PropRow label="Due">
                <span className="px-1.5 text-[13px] font-medium text-foreground">
                  {String(rec.due_date)}
                </span>
              </PropRow>
            )}
            {Boolean(rec.kind || rec.category) && (
              <PropRow label="Category">
                <span className="px-1.5 text-[13px] font-medium text-foreground">
                  {String(rec.kind || rec.category)}
                </span>
              </PropRow>
            )}
          </div>
          {summaryVal && (
            <Card className="rounded-lg border-border bg-card p-3 text-[13px] leading-relaxed text-foreground shadow-none">
              {summaryVal}
            </Card>
          )}
        </div>
      );
    }

    const asset = rec as unknown as InventoryAsset;
    return (
      <div className="space-y-2 border-b border-border pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <CodeChip>{asset.code}</CodeChip>
            <span className="truncate text-[17px] font-semibold text-foreground">{asset.name}</span>
          </div>
          <StatusBadge label={asset.status} />
        </div>
        <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <PropRow label="Status">
            <EditableSelect
              value={asset.status}
              ariaLabel="Asset status"
              options={toOptions(ASSET_STATUSES)}
              renderValue={(sel) => <StatusBadge label={sel?.label || asset.status} />}
              onSave={(next) =>
                saveAndToast(
                  () => api.updateInventoryAsset(asset.id, { status: next }),
                  "Status updated",
                )
              }
            />
          </PropRow>
          <PropRow label="Owner">
            <EditableSelect
              value={asset.owner}
              ariaLabel="Asset owner"
              options={makeUserOptions(asset.owner)}
              onSave={(next) =>
                saveAndToast(
                  () => api.updateInventoryAsset(asset.id, { owner: next }),
                  "Owner updated",
                )
              }
            />
          </PropRow>
          <PropRow label="Enclave">
            <EditableText
              value={asset.enclave}
              ariaLabel="Enclave"
              onSave={(next) =>
                saveAndToast(
                  () => api.updateInventoryAsset(asset.id, { enclave: next }),
                  "Enclave updated",
                )
              }
            />
          </PropRow>
          <PropRow label="Version">
            <EditableText
              value={asset.version}
              mono
              ariaLabel="Asset version"
              onSave={(next) =>
                saveAndToast(
                  () => api.updateInventoryAsset(asset.id, { version: next }),
                  "Version updated",
                )
              }
            />
          </PropRow>
          <PropRow label="SBOM">
            <EditableSelect
              value={asset.sbom_status}
              ariaLabel="SBOM status"
              options={toOptions(SBOM_STATUSES)}
              onSave={(next) =>
                saveAndToast(
                  () => api.updateInventoryAsset(asset.id, { sbom_status: next }),
                  "SBOM status updated",
                )
              }
            />
          </PropRow>
          <PropRow label="Vendor">
            <span className="px-1.5 text-[13px] font-medium text-foreground">{asset.vendor}</span>
          </PropRow>
        </div>
      </div>
    );
  };

  const titleLabel =
    String(
      rec.title || rec.name || rec.code || rec.vuln_id || current.id,
    ) || current.id;

  const hasDocTab =
    current.kind === "evidence" ||
    current.kind === "plan" ||
    current.kind === "policy";
  const sheetTabs: Array<{
    id: "preview" | "mapped" | "comments" | "history";
    label: string;
    count?: number;
  }> = [
    ...(hasDocTab ? [{ id: "preview" as const, label: "Document Preview" }] : []),
    { id: "mapped", label: "Mapped elements", count: mappedCount },
    { id: "comments", label: "Comments" },
    { id: "history", label: "History", count: historyCount },
  ];

  return (
    <Drawer
      open={Boolean(target)}
      onClose={onClose}
      title={titleLabel}
      recordKind={meta.label}
      positionLabel={isNested ? `Nested · ${stack.length}` : positionLabel}
      onBack={isNested ? popPreview : undefined}
      backLabel="Back"
      onPrev={isNested ? undefined : onPrev}
      onNext={isNested ? undefined : onNext}
      onOpenFull={() => {
        if (current.kind === "program") {
          setActiveProgramId(String(rec.id || current.id), String(rec.code || ""));
        }
        onClose();
        navigate(fullRoute);
      }}
      openFullLabel="Open full record"
    >
      {loading && !activeBundle ? (
        <div className="py-10 text-center text-[13px] text-muted-foreground">Loading record…</div>
      ) : !activeBundle ? (
        <Card className="rounded-lg border-border bg-card p-5 text-[13px] text-muted-foreground shadow-none">
          Could not load record details. Click <strong className="text-foreground">Open full record</strong> above to inspect.
        </Card>
      ) : (
        <div className="space-y-4">
          {isNested && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg bg-muted px-3 py-1.5 text-[11.5px] text-muted-foreground">
              {stack.map((s, idx) => (
                <span key={`${s.kind}-${s.id}-${idx}`} className="inline-flex items-center gap-1">
                  {idx > 0 && <span>›</span>}
                  <button
                    type="button"
                    onClick={() => {
                      if (idx < stack.length - 1) {
                        setStack((prev) => prev.slice(0, idx + 1));
                        setTab(
                          s.kind === "evidence" || s.kind === "plan" || s.kind === "policy"
                            ? "preview"
                            : "mapped",
                        );
                      }
                    }}
                    className={cn(
                      "max-w-[140px] truncate",
                      idx === stack.length - 1
                        ? "font-semibold text-foreground"
                        : "text-muted-foreground hover:text-foreground hover:underline cursor-pointer",
                    )}
                  >
                    {s.label || s.id}
                  </button>
                </span>
              ))}
            </div>
          )}

          {renderHeaderAndFields()}

          <LineTabs
            ariaLabel="Preview sections"
            surface="card"
            tabs={sheetTabs}
            active={tab}
            onChange={setTab}
          />

          {tab === "preview" && current.kind === "evidence" && (() => {
            const evRec = rec as unknown as Evidence;
            return (
              <ArtifactDocumentViewer
                title={evRec.title}
                sourceSystem={evRec.source_system || "Local"}
                externalId={evRec.external_id}
                externalUrl={evRec.external_url}
                fileId={evRec.file_id}
                fileName={evRec.file_name}
                contentMarkdown={
                  evRec.content_preview ||
                  `# ${evRec.code} · ${evRec.title}\n\n- **Kind:** ${evRec.kind}\n- **Control(s):** \`${evRec.control_code || "—"}\`\n- **Requirement:** \`${evRec.requirement_code || "—"}\`\n- **Owner:** ${evRec.owner}`
                }
                diagramSpecJson={evRec.diagram_spec_json}
                highlights={evCitations.map((c) => ({
                  locator: `${c.control_code}${c.objective_id ? ` · ${c.objective_id}` : ""} · ${c.locator}`,
                  excerpt: c.excerpt || c.locator,
                }))}
              />
            );
          })()}

          {tab === "preview" && (current.kind === "plan" || current.kind === "policy") && (() => {
            const docTitle = String(rec.title || titleLabel);
            const docBody = String(rec.summary || rec.notes || rec.content || "");
            return (
              <ArtifactDocumentViewer
                title={docTitle}
                sourceSystem="Program Document"
                externalId={String(rec.code || current.id)}
                versionLabel={String(rec.version || "v1.0")}
                contentMarkdown={
                  docBody || `# ${docTitle}\n\nStatus: **${String(rec.status || "Draft")}**`
                }
              />
            );
          })()}

          {tab === "mapped" && (
            <MappedElementsStack
              bundle={activeBundle}
              onOpenRecord={pushPreview}
              onPreviewRecord={pushPreview}
              onOpenFullRecord={openItemFull}
            />
          )}

          {tab === "comments" && (
            <CommentsThread entityType={meta.commentEntity} entityId={current.id} />
          )}

          {tab === "history" && <AuditTimelineCard events={activeBundle.audit_events} />}
        </div>
      )}
    </Drawer>
  );
}
