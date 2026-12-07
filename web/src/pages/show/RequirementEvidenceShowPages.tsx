import { useEffect, useState } from "react";
import { CheckCircle2, Download, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { api } from "@/api/client";
import {
  ArtifactDocumentViewer,
  SourceSystemBadge,
} from "@/components/primitives/ArtifactDocumentViewer";
import { ConfirmDialog } from "@/components/primitives/ConfirmDialog";
import { Dialog } from "@/components/primitives/Dialog";
import {
  EditableDate,
  EditableProse,
  EditableSelect,
  EditableText,
} from "@/components/primitives/Editable";
import { FederatedEvidenceModal } from "@/components/primitives/FederatedEvidenceExplorer";
import {
  AsideLayout,
  DetailsCard,
  RecordPageHeader,
  TraceBand,
} from "@/components/primitives/RecordLayout";
import { RowActionsMenu } from "@/components/primitives/RowActionsMenu";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/context/AppContext";
import { buildChainStages, RecordLoadShell, useRecordBundle } from "@/hooks/useRecordBundle";
import {
  EVIDENCE_KINDS,
  EVIDENCE_STATUSES,
  REQUIREMENT_STATUSES,
} from "@/lib/vocabulary";
import type { Evidence, Requirement } from "@/types";
import { MappedElementsSection, SectionCard, toOptions } from "./showShared";

/* ==================== REQUIREMENT SHOW PAGE ==================== */

export function RequirementShowPage({ id }: { id: string }) {
  const { users, toast, bump, navigate } = useApp();
  const { bundle, loading, error } = useRecordBundle<Requirement>("requirement", id, true);
  const req = bundle?.record ?? null;
  const [tab, setTab] = useState<"spec" | "mapped">("spec");
  const [fedModalOpen, setFedModalOpen] = useState(false);
  const [objMapOpen, setObjMapOpen] = useState(false);
  const [objControlCode, setObjControlCode] = useState("SI-2");
  const [objChoices, setObjChoices] = useState<
    Array<{ part_id: string; label: string; prose: string }>
  >([]);
  const [selectedObjIds, setSelectedObjIds] = useState<Set<string>>(new Set());
  const [ctlPickerOpen, setCtlPickerOpen] = useState(false);
  const [ctlPickerSearch, setCtlPickerSearch] = useState("");
  const [ctlChoices, setCtlChoices] = useState<Array<{ id: string; code: string; title: string }>>(
    [],
  );
  const [ctlSelection, setCtlSelection] = useState<Set<string>>(new Set());
  const [evPickerOpen, setEvPickerOpen] = useState(false);
  const [evChoices, setEvChoices] = useState<Evidence[]>([]);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!ctlPickerOpen || !req) return;
    setCtlSelection(new Set(req.control_codes.map((c) => c.toUpperCase())));
    void api
      .listControls(req.program_id)
      .then((list) => setCtlChoices(list.map((c) => ({ id: c.id, code: c.code, title: c.title }))))
      .catch(() => setCtlChoices([]));
  }, [ctlPickerOpen, req?.program_id]);

  useEffect(() => {
    if (!evPickerOpen || !req) return;
    void api
      .listEvidence(req.program_id)
      .then(setEvChoices)
      .catch(() => setEvChoices([]));
  }, [evPickerOpen, req?.program_id]);

  const loadObjectivesFor = async (code: string) => {
    setObjControlCode(code);
    try {
      const detail = await api.getReferenceControl(code);
      setObjChoices(
        detail.objectives.map((o) => ({ part_id: o.part_id, label: o.label, prose: o.prose })),
      );
    } catch {
      setObjChoices([]);
    }
  };

  if (!bundle || !req) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/requirements"
        backLabel="Back to requirements"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveReqField = async (patch: Partial<Requirement>, label = "Requirement updated") => {
    try {
      await api.updateRequirement(req.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const removeReq = async () => {
    setDeleting(true);
    try {
      await api.deleteRequirement(req.id);
      setDeleteOpen(false);
      toast("Requirement deleted");
      bump();
      navigate("/requirements", { replace: true });
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "Requirements", route: "/requirements" },
        ]}
        currentTrailLabel={req.code}
        controlCode={req.code}
        title={req.title}
        badges={<StatusBadge label={req.status} />}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" onClick={() => setFedModalOpen(true)}>
              <Search className="h-3.5 w-3.5" />
              Pull Evidence
            </Button>
            <RowActionsMenu
              triggerVariant="header"
              ariaLabel="More requirement actions"
              items={[
                {
                  label: "Map 800-53A objectives",
                  icon: <Plus className="h-3.5 w-3.5" />,
                  onClick: () => {
                    const firstCtl = req.control_codes[0] || "SI-2";
                    setSelectedObjIds(new Set());
                    void loadObjectivesFor(firstCtl);
                    setObjMapOpen(true);
                  },
                },
                {
                  label: "Delete requirement",
                  icon: <Trash2 className="h-3.5 w-3.5" />,
                  danger: true,
                  onClick: () => setDeleteOpen(true),
                },
              ]}
            />
          </div>
        }
        facts={[
          { label: "Allocated", value: req.allocated_to || "—" },
          { label: "Owner", value: req.owner || "Unassigned" },
          { label: "Controls", value: req.control_codes.join(", ") || "None" },
        ]}
        tabs={[
          { key: "spec", label: "Specification & Controls", count: req.control_codes.length },
          {
            key: "mapped",
            label: "Mapped Elements",
            count: bundle.controls.length + bundle.evidence.length,
          },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <TraceBand stages={buildChainStages(bundle, "requirement")} activeStage="requirement" />

      <AsideLayout
        main={
          <>
            {tab === "spec" && (
              <>
                <SectionCard title="Requirement specification">
                  <div>
                    <div className="mb-1 text-xs font-medium text-muted-foreground">Title</div>
                    <EditableText
                      value={req.title}
                      ariaLabel="Requirement title"
                      displayClassName="text-[15px] font-semibold text-foreground"
                      onSave={(next) => saveReqField({ title: next }, "Title saved")}
                    />
                  </div>
                  <div>
                    <div className="mb-1 text-xs font-medium text-muted-foreground">Statement</div>
                    <EditableProse
                      value={req.statement}
                      ariaLabel="Requirement statement"
                      rows={4}
                      onSave={(next) => saveReqField({ statement: next }, "Statement saved")}
                    />
                  </div>
                </SectionCard>

                <SectionCard>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-[15px] font-semibold text-foreground">
                        Linked security controls ({req.control_codes.length})
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Bidirectional relationship with program controls and evidence artifacts.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => setCtlPickerOpen(true)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Link controls
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => setEvPickerOpen(true)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Link evidence
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="xs"
                        className="border border-info-border bg-primary-soft text-primary hover:bg-primary-soft/80"
                        onClick={() => setFedModalOpen(true)}
                      >
                        <Search className="h-3.5 w-3.5" />
                        Search external sources
                      </Button>
                    </div>
                  </div>
                  {req.control_codes.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border bg-card px-3 py-3 text-xs text-muted-foreground">
                      No controls linked yet. Click “Link controls” to allocate NIST controls to{" "}
                      {req.code}.
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {req.control_codes.map((cc) => (
                        <span
                          key={cc}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-info-border bg-primary-soft pl-3 pr-2 py-1 font-mono text-xs font-semibold text-primary"
                        >
                          <button
                            type="button"
                            onClick={() => navigate(`/controls/${encodeURIComponent(cc)}`)}
                            className="hover:underline cursor-pointer"
                          >
                            {cc}
                          </button>
                          <button
                            type="button"
                            aria-label={`Unlink ${cc}`}
                            onClick={() =>
                              void saveReqField(
                                { control_codes: req.control_codes.filter((x) => x !== cc) },
                                `Unlinked ${cc}`,
                              )
                            }
                            className="rounded-md px-1 text-primary/80 hover:bg-primary/15 hover:text-primary cursor-pointer"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </SectionCard>
              </>
            )}

            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="Requirement details"
            rows={[
              { label: "Reference", value: <span className="font-mono text-xs">{req.code}</span> },
              {
                label: "Allocated to",
                value: (
                  <EditableText
                    value={req.allocated_to}
                    ariaLabel="Allocated subsystem"
                    onSave={(next) => saveReqField({ allocated_to: next }, "Allocation saved")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={req.owner}
                    ariaLabel="Requirement owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveReqField({ owner: next }, "Owner saved")}
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={req.status}
                    ariaLabel="Requirement status"
                    options={toOptions(REQUIREMENT_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || req.status} />}
                    onSave={(next) => saveReqField({ status: next }, "Status saved")}
                  />
                ),
              },
              {
                label: "Mapped controls",
                value: (
                  <EditableText
                    value={req.control_codes.join(", ")}
                    mono
                    ariaLabel="Mapped controls"
                    onSave={(next) =>
                      saveReqField(
                        {
                          control_codes: next
                            .split(/[\s,]+/)
                            .map((s) => s.trim().toUpperCase())
                            .filter(Boolean),
                        },
                        "Controls updated",
                      )
                    }
                  />
                ),
              },
              { label: "Created", value: req.created_at.slice(0, 10) },
            ]}
          />
        }
      />

      <ConfirmDialog
        open={deleteOpen}
        title={`Delete ${req.code}?`}
        message={`This permanently removes "${req.title}" and its control allocations.`}
        confirmLabel="Delete requirement"
        tone="danger"
        busy={deleting}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void removeReq()}
      />

      <Dialog
        open={objMapOpen}
        onClose={() => setObjMapOpen(false)}
        title={`Map SP 800-53A Objectives · ${req.code}`}
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setObjMapOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={async () => {
                const mappings = [
                  ...req.control_codes
                    .filter((c) => c.toUpperCase() !== objControlCode.toUpperCase())
                    .map((c) => ({ control_code: c, objective_id: "" })),
                  ...(selectedObjIds.size > 0
                    ? Array.from(selectedObjIds).map((oid) => ({
                        control_code: objControlCode.toUpperCase(),
                        objective_id: oid,
                      }))
                    : [{ control_code: objControlCode.toUpperCase(), objective_id: "" }]),
                ];
                await api.setRequirementObjectives(req.id, mappings);
                setObjMapOpen(false);
                toast(`Mapped ${objControlCode} objectives to ${req.code}`);
                bump();
              }}
            >
              Save mappings
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <div className="flex gap-2">
            <Input
              value={objControlCode}
              onChange={(e) => setObjControlCode(e.target.value)}
              placeholder="Control code e.g. SI-2"
              className="flex-1 font-mono text-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadObjectivesFor(objControlCode.trim().toUpperCase())}
            >
              Load objectives
            </Button>
          </div>
          <div className="max-h-56 space-y-2 overflow-y-auto rounded-lg border border-border p-2.5">
            {objChoices.length === 0 ? (
              <div className="text-muted-foreground">
                Enter a NIST control code and click Load objectives.
              </div>
            ) : (
              objChoices.map((o) => {
                const checked = selectedObjIds.has(o.part_id);
                return (
                  <label key={o.part_id} className="flex items-start gap-2.5 cursor-pointer">
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(val) => {
                        const next = new Set(selectedObjIds);
                        if (val === true) next.add(o.part_id);
                        else next.delete(o.part_id);
                        setSelectedObjIds(next);
                      }}
                      className="mt-0.5"
                    />
                    <span className="leading-relaxed text-foreground">
                      <strong className="font-mono text-primary">{o.label}</strong> · {o.prose}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      </Dialog>

      <Dialog
        open={ctlPickerOpen}
        onClose={() => setCtlPickerOpen(false)}
        title={`Link security controls to ${req.code}`}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCtlPickerOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={async () => {
                await saveReqField(
                  { control_codes: Array.from(ctlSelection) },
                  `Linked ${ctlSelection.size} control(s)`,
                );
                setCtlPickerOpen(false);
              }}
            >
              Save ({ctlSelection.size})
            </Button>
          </>
        }
      >
        <div className="space-y-3 text-xs">
          <Input
            value={ctlPickerSearch}
            onChange={(e) => setCtlPickerSearch(e.target.value)}
            placeholder="Filter controls by code or title…"
          />
          <div className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {ctlChoices
              .filter((c) => {
                const q = ctlPickerSearch.trim().toLowerCase();
                return !q || c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q);
              })
              .map((c) => {
                const up = c.code.toUpperCase();
                const checked = ctlSelection.has(up);
                return (
                  <label
                    key={c.id}
                    className="flex items-center gap-2.5 px-3 py-2 hover:bg-[#f7f7f9] cursor-pointer"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={() =>
                        setCtlSelection((prev) => {
                          const next = new Set(prev);
                          if (next.has(up)) next.delete(up);
                          else next.add(up);
                          return next;
                        })
                      }
                    />
                    <span className="font-mono font-semibold text-primary">{c.code}</span>
                    <span className="truncate text-foreground">{c.title}</span>
                  </label>
                );
              })}
          </div>
        </div>
      </Dialog>

      <Dialog
        open={evPickerOpen}
        onClose={() => setEvPickerOpen(false)}
        title={`Link evidence artifact to ${req.code}`}
        footer={
          <Button type="button" variant="outline" size="sm" onClick={() => setEvPickerOpen(false)}>
            Close
          </Button>
        }
      >
        <div className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border text-xs">
          {evChoices.length === 0 ? (
            <div className="p-4 text-center text-muted-foreground">
              No evidence artifacts in this program yet.
            </div>
          ) : (
            evChoices.map((e) => {
              const linked = e.requirement_code.toUpperCase() === req.code.toUpperCase();
              return (
                <div key={e.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-foreground">
                      <span className="font-mono text-primary">{e.code}</span> · {e.title}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      Control: {e.control_code || "—"} · Req: {e.requirement_code || "—"}
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant={linked ? "outline" : "default"}
                    onClick={async () => {
                      await api.updateEvidence(e.id, {
                        requirement_code: linked ? "" : req.code,
                        control_code: e.control_code || req.control_codes[0] || "",
                      });
                      toast(linked ? `Unlinked ${e.code}` : `Linked ${e.code} to ${req.code}`);
                      bump();
                      setEvPickerOpen(false);
                    }}
                  >
                    {linked ? "Unlink" : "Link"}
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </Dialog>

      <FederatedEvidenceModal
        open={fedModalOpen}
        onClose={() => setFedModalOpen(false)}
        programId={req.program_id}
        programCode={progCode}
        defaultControlCode={req.control_codes[0] || ""}
        defaultRequirementCode={req.code}
        onPulled={() => bump()}
      />
    </div>
  );
}

/* ==================== EVIDENCE SHOW PAGE ==================== */

export function EvidenceShowPage({ id }: { id: string }) {
  const { users, toast, bump } = useApp();
  const { bundle, loading, error } = useRecordBundle<Evidence>("evidence", id, true);
  const ev = bundle?.record ?? null;
  const [tab, setTab] = useState<"preview" | "versions" | "mapped">("preview");
  const [busy, setBusy] = useState(false);

  if (!bundle || !ev) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/evidence"
        backLabel="Back to evidence"
      />
    );
  }

  const progCode = bundle.program_code || "Program";
  const saveEv = async (patch: Partial<Evidence>, label = "Evidence updated") => {
    try {
      await api.updateEvidence(ev.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const handleReview = async (status: string, note = ev.review_note || "") => {
    setBusy(true);
    try {
      await api.reviewEvidence(ev.id, { status, note });
      toast(`Evidence marked ${status}`);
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
          { label: "Evidence", route: "/evidence" },
        ]}
        currentTrailLabel={ev.code}
        controlCode={ev.code}
        title={ev.title}
        badges={
          <>
            <StatusBadge label={ev.status} />
            <SourceSystemBadge source={ev.source_system} />
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() => handleReview("Accepted")}
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Approve evidence
            </Button>
            <RowActionsMenu
              triggerVariant="header"
              ariaLabel="More evidence actions"
              items={[
                {
                  label: "Needs revision",
                  icon: <RotateCcw className="h-3.5 w-3.5" />,
                  danger: true,
                  onClick: () => void handleReview("Needs revision"),
                },
                ...(ev.file_id
                  ? [
                      {
                        label: "Download artifact",
                        icon: <Download className="h-3.5 w-3.5" />,
                        onClick: () => {
                          const a = document.createElement("a");
                          a.href = api.fileUrl(ev.file_id!, true);
                          if (ev.file_name) a.download = ev.file_name;
                          a.click();
                        },
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        }
        facts={[
          { label: "Source", value: ev.source_system || "Local upload" },
          { label: "Controls", value: ev.control_code || "—" },
          { label: "Requirement", value: ev.requirement_code || "—" },
        ]}
        tabs={[
          { key: "preview", label: "Document Preview" },
          { key: "versions", label: "Versions & Governance" },
          {
            key: "mapped",
            label: "Mapped Elements",
            count: bundle.controls.length + bundle.requirements.length,
          },
        ]}
        activeTab={tab}
        onTabChange={(k) => setTab(k as typeof tab)}
      />

      <TraceBand stages={buildChainStages(bundle, "evidence")} activeStage="evidence" />

      <AsideLayout
        main={
          <>
            {tab === "preview" && (
              <>
                <SectionCard>
                  <ArtifactDocumentViewer
                    title={ev.title}
                    sourceSystem={ev.source_system}
                    externalId={ev.external_id}
                    externalUrl={ev.external_url}
                    fileId={ev.file_id}
                    fileName={ev.file_name}
                    contentMarkdown={ev.content_preview}
                    diagramSpecJson={ev.diagram_spec_json}
                  />
                </SectionCard>
                <SectionCard
                  title="Review & verification note"
                  hint={
                    ev.reviewed_at
                      ? `Reviewed by ${ev.reviewed_by} on ${ev.reviewed_at.slice(0, 10)}`
                      : undefined
                  }
                >
                  <EditableProse
                    value={ev.review_note || ""}
                    ariaLabel="Verifier note"
                    rows={4}
                    placeholder="Click to document verifier notes, scope coverage, or revision guidance…"
                    onSave={(next) => handleReview(ev.status, next)}
                  />
                </SectionCard>
              </>
            )}

            {tab === "versions" && (
              <>
                <EvidenceGovernancePanel
                  evidenceId={ev.id}
                  mappedControls={bundle.controls.map((c) => c.code)}
                />
                <SectionCard
                  title="Review & verification note"
                  hint={
                    ev.reviewed_at
                      ? `Reviewed by ${ev.reviewed_by} on ${ev.reviewed_at.slice(0, 10)}`
                      : undefined
                  }
                >
                  <EditableProse
                    value={ev.review_note || ""}
                    ariaLabel="Verifier note"
                    rows={4}
                    placeholder="Click to document verifier notes, scope coverage, or revision guidance…"
                    onSave={(next) => handleReview(ev.status, next)}
                  />
                </SectionCard>
              </>
            )}

            {tab === "mapped" && <MappedElementsSection bundle={bundle} />}
          </>
        }
        aside={
          <DetailsCard
            title="Evidence details"
            rows={[
              { label: "Reference", value: <span className="font-mono text-xs">{ev.code}</span> },
              { label: "Source", value: <SourceSystemBadge source={ev.source_system} /> },
              ...(ev.external_id
                ? [
                    {
                      label: "External ID",
                      value: <span className="font-mono text-xs">{ev.external_id}</span>,
                    },
                  ]
                : []),
              {
                label: "Title",
                value: (
                  <EditableText
                    value={ev.title}
                    ariaLabel="Evidence title"
                    onSave={(next) => saveEv({ title: next }, "Title updated")}
                  />
                ),
              },
              {
                label: "Kind",
                value: (
                  <EditableSelect
                    value={ev.kind}
                    ariaLabel="Evidence kind"
                    options={toOptions(EVIDENCE_KINDS)}
                    onSave={(next) => saveEv({ kind: next }, "Kind updated")}
                  />
                ),
              },
              {
                label: "Control",
                value: (
                  <EditableText
                    value={ev.control_code}
                    mono
                    ariaLabel="Control code"
                    onSave={(next) => saveEv({ control_code: next }, "Control updated")}
                  />
                ),
              },
              {
                label: "Requirement",
                value: (
                  <EditableText
                    value={ev.requirement_code}
                    mono
                    ariaLabel="Requirement code"
                    onSave={(next) => saveEv({ requirement_code: next }, "Requirement updated")}
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={ev.owner}
                    ariaLabel="Owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveEv({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Status",
                value: (
                  <EditableSelect
                    value={ev.status}
                    ariaLabel="Evidence status"
                    options={toOptions(EVIDENCE_STATUSES)}
                    renderValue={(sel) => <StatusBadge label={sel?.label || ev.status} />}
                    onSave={(next) => handleReview(next)}
                  />
                ),
              },
              { label: "Collected", value: ev.collected_at.slice(0, 10) },
              {
                label: "Renew by",
                value: (
                  <EditableDate
                    value={ev.renew_by}
                    ariaLabel="Renew by"
                    onSave={(next) => saveEv({ renew_by: next }, "Renew date updated")}
                  />
                ),
              },
              { label: "Attachment", value: ev.file_name || "None" },
            ]}
          />
        }
      />
    </div>
  );
}

/* ==================== EVIDENCE GOVERNANCE PANEL ==================== */

function EvidenceGovernancePanel({
  evidenceId,
  mappedControls,
}: {
  evidenceId: string;
  mappedControls: string[];
}) {
  const { toast, bump } = useApp();
  const [versions, setVersions] = useState<
    Array<{
      id: string;
      version_num: number;
      file_name: string;
      file_size: number;
      sha256: string;
      uploaded_by: string;
      notes: string;
      created_at: string;
    }>
  >([]);
  const [citations, setCitations] = useState<
    Array<{
      id: string;
      control_code: string;
      objective_id: string;
      locator: string;
      excerpt: string;
    }>
  >([]);
  const [verOpen, setVerOpen] = useState(false);
  const [verFile, setVerFile] = useState<File | null>(null);
  const [verFileName, setVerFileName] = useState("");
  const [verNotes, setVerNotes] = useState("");
  const [citOpen, setCitOpen] = useState(false);
  const [citCtrl, setCitCtrl] = useState(mappedControls[0] || "AC-2");
  const [citObj, setCitObj] = useState("");
  const [citLoc, setCitLoc] = useState("");
  const [citExcerpt, setCitExcerpt] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const [v, c] = await Promise.all([
        api.listEvidenceVersions(evidenceId),
        api.listEvidenceCitations(evidenceId),
      ]);
      setVersions(v);
      setCitations(c);
    } catch {
      // Ignore transient errors on initial load
    }
  };

  useEffect(() => {
    void load();
  }, [evidenceId]);

  const handleUploadVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    const fname = verFile?.name || verFileName.trim();
    if (!fname) return;
    setBusy(true);
    try {
      let fileId: string | undefined;
      let fileSize = verFile?.size || 0;
      if (verFile) {
        const up = await api.uploadFile(verFile, {
          kind: "evidence",
          entity_type: "evidence",
          entity_id: evidenceId,
        });
        fileId = up.id;
        fileSize = up.size;
      }
      await api.addEvidenceVersion(evidenceId, {
        file_id: fileId,
        file_name: fname,
        file_size: fileSize,
        notes: verNotes.trim(),
      });
      toast("New evidence version recorded with digest");
      setVerOpen(false);
      setVerFile(null);
      setVerFileName("");
      setVerNotes("");
      await load();
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleAddCitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!citCtrl.trim() || !citLoc.trim()) return;
    setBusy(true);
    try {
      await api.addEvidenceCitation(evidenceId, {
        control_code: citCtrl.trim().toUpperCase(),
        objective_id: citObj.trim() || undefined,
        locator: citLoc.trim(),
        excerpt: citExcerpt.trim() || undefined,
      });
      toast("Citation added");
      setCitOpen(false);
      setCitObj("");
      setCitLoc("");
      setCitExcerpt("");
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
              Evidence versions &amp; integrity
            </h2>
            <p className="text-xs text-muted-foreground">
              Immutable version chain with checksum digest and reviewer provenance.
            </p>
          </div>
          <Button type="button" variant="outline" size="xs" onClick={() => setVerOpen(true)}>
            <Plus className="h-3.5 w-3.5" />
            Upload new version
          </Button>
        </div>
        {versions.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-card px-3 py-4 text-center text-xs text-muted-foreground">
            No structured versions recorded yet. Upload v1/v2 to stamp checksum digest.
          </div>
        ) : (
          <div className="divide-y divide-border">
            {versions.map((v) => (
              <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-primary-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary">
                      v{v.version_num}
                    </span>
                    <span className="truncate text-[13px] font-medium text-foreground">
                      {v.file_name}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-muted-foreground">
                    {v.uploaded_by} · {v.created_at.slice(0, 10)}
                    {v.file_size > 0 ? ` · ${Math.max(1, Math.round(v.file_size / 1024))} KB` : ""}
                    {v.notes ? ` · ${v.notes}` : ""}
                  </div>
                </div>
                <span className="font-mono text-[11px] text-muted-foreground">
                  digest:{v.sha256.slice(0, 14)}
                </span>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-foreground">
              Assessment citations &amp; locators
            </h2>
            <p className="text-xs text-muted-foreground">
              Pin exact page, section, or line excerpts supporting SP 800-53A objectives.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => {
              if (!citCtrl && mappedControls[0]) setCitCtrl(mappedControls[0]);
              setCitOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Add citation
          </Button>
        </div>
        {citations.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border bg-card px-3 py-4 text-center text-xs text-muted-foreground">
            No locators pinned yet. Add page/section citations for assessor traceability.
          </div>
        ) : (
          <div className="space-y-2">
            {citations.map((c) => (
              <div
                key={c.id}
                className="rounded-lg border border-border bg-card px-3 py-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                    {c.control_code}
                  </span>
                  {c.objective_id && (
                    <span className="font-mono text-[11px] text-primary">{c.objective_id}</span>
                  )}
                  <span className="font-medium text-foreground">{c.locator}</span>
                </div>
                {c.excerpt && <p className="mt-1 text-xs text-muted-foreground">“{c.excerpt}”</p>}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <Dialog
        open={verOpen}
        onClose={() => setVerOpen(false)}
        title="Upload new evidence version"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setVerOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="ev-ver-form" size="sm" disabled={busy}>
              {busy ? "Recording…" : "Record version"}
            </Button>
          </>
        }
      >
        <form id="ev-ver-form" onSubmit={handleUploadVersion} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ev-ver-file" className="text-xs text-muted-foreground">
              Select file (optional)
            </Label>
            <input
              id="ev-ver-file"
              type="file"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setVerFile(f);
                if (f && !verFileName) setVerFileName(f.name);
              }}
              className="block w-full text-xs text-muted-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-card file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-foreground"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ev-ver-name" className="text-xs text-muted-foreground">
              Version filename
            </Label>
            <Input
              id="ev-ver-name"
              required
              value={verFileName}
              onChange={(e) => setVerFileName(e.target.value)}
              placeholder="e.g. ac2-account-review-q4.pdf"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ev-ver-notes" className="text-xs text-muted-foreground">
              Change summary / notes
            </Label>
            <Textarea
              id="ev-ver-notes"
              rows={2}
              value={verNotes}
              onChange={(e) => setVerNotes(e.target.value)}
              placeholder="What changed in this revision?"
            />
          </div>
        </form>
      </Dialog>

      <Dialog
        open={citOpen}
        onClose={() => setCitOpen(false)}
        title="Add evidence citation"
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setCitOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="ev-cit-form" size="sm" disabled={busy}>
              {busy ? "Saving…" : "Save citation"}
            </Button>
          </>
        }
      >
        <form id="ev-cit-form" onSubmit={handleAddCitation} className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ev-cit-ctl" className="text-xs text-muted-foreground">
                Control code
              </Label>
              <Input
                id="ev-cit-ctl"
                required
                value={citCtrl}
                onChange={(e) => setCitCtrl(e.target.value)}
                placeholder="AC-2"
                className="font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ev-cit-obj" className="text-xs text-muted-foreground">
                800-53A Objective ID (optional)
              </Label>
              <Input
                id="ev-cit-obj"
                value={citObj}
                onChange={(e) => setCitObj(e.target.value)}
                placeholder="AC-02a.[01]"
                className="font-mono"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ev-cit-loc" className="text-xs text-muted-foreground">
              Locator (page / section / line)
            </Label>
            <Input
              id="ev-cit-loc"
              required
              value={citLoc}
              onChange={(e) => setCitLoc(e.target.value)}
              placeholder="e.g. §4.2 Table 3, pp. 14-15"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ev-cit-exc" className="text-xs text-muted-foreground">
              Quoted excerpt (optional)
            </Label>
            <Textarea
              id="ev-cit-exc"
              rows={2}
              value={citExcerpt}
              onChange={(e) => setCitExcerpt(e.target.value)}
              placeholder="Key verbatim statement from artifact…"
            />
          </div>
        </form>
      </Dialog>
    </div>
  );
}
