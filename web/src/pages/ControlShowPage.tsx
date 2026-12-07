import React, { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Eye,
  FileUp,
  Layers,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { api } from "@/api/client";
import { SourceSystemBadge } from "@/components/primitives/ArtifactDocumentViewer";
import { Dialog } from "@/components/primitives/Dialog";
import { EditableProse, EditableSelect, EditableText } from "@/components/primitives/Editable";
import { FederatedEvidenceModal } from "@/components/primitives/FederatedEvidenceExplorer";
import { FileDropzone } from "@/components/primitives/FileDropzone";
import {
  AsideLayout,
  DetailsCard,
  NextStepBanner,
  RecordPageHeader,
  TraceBand,
} from "@/components/primitives/RecordLayout";
import { PreviewTarget, RecordPreviewDrawer } from "@/components/primitives/RecordPreviewDrawer";
import { MappedElementsStack, type MappedItem } from "@/components/primitives/RelatedRecordsCard";
import { Select } from "@/components/primitives/Select";
import { StatusBadge } from "@/components/primitives/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { useApp } from "@/context/AppContext";
import { buildChainStages, RecordLoadShell, useRecordBundle } from "@/hooks/useRecordBundle";
import {
  compareControlCodes,
  CONTROL_ASMT_STATUSES,
  CONTROL_ASSESSOR_DETERMINATIONS,
  CONTROL_BASELINE_STATUSES,
  CONTROL_IMPL_STATUSES,
  CONTROL_RESPONSIBILITIES,
  EVIDENCE_KINDS,
  FINDING_SEVERITIES,
  toSelectOptions,
} from "@/lib/vocabulary";
import type {
  CommonProviderRecord,
  ComponentImplItem,
  Control,
  ControlObjectiveItem,
  ControlParamItem,
  Evidence,
  Requirement,
  SystemRecord,
} from "@/types";

function StatementWithParams({
  statement,
  parameters,
  onClickParam,
  compact = false,
}: {
  statement: string;
  parameters: ControlParamItem[];
  onClickParam: (param: ControlParamItem) => void;
  compact?: boolean;
}) {
  const byId = useMemo(() => new Map(parameters.map((p) => [p.param_id, p])), [parameters]);
  const parts = statement.split(/(\{\{param:[^}]+\}\})/g);
  return (
    <div
      className={
        compact
          ? "whitespace-pre-wrap text-[12.5px] leading-snug text-foreground"
          : "whitespace-pre-wrap text-[13.5px] leading-relaxed text-foreground"
      }
    >
      {parts.map((part, idx) => {
        const m = part.match(/^\{\{param:([^}]+)\}\}$/);
        if (!m) return <React.Fragment key={idx}>{part}</React.Fragment>;
        const pid = m[1];
        const p = byId.get(pid) || {
          param_id: pid,
          label: pid,
          guidelines: "",
          select_choices: [],
          select_how_many: "",
          value_text: "",
          updated_by: "",
        };
        const assigned = Boolean(p.value_text.trim());
        return (
          <button
            key={`${pid}-${idx}`}
            type="button"
            onClick={() => onClickParam(p)}
            title={`${p.param_id}: ${p.label}`}
            className={`mx-0.5 inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-medium transition cursor-pointer ${
              compact ? "text-[11.5px]" : ""
            } ${
              assigned
                ? "border-info-border bg-primary-soft text-primary hover:bg-primary-soft/80"
                : "border-warning-border bg-warning-soft text-warning hover:bg-warning-soft/80"
            }`}
          >
            <span>{assigned ? p.value_text : `[ODP: ${p.label}]`}</span>
          </button>
        );
      })}
    </div>
  );
}

export function ControlShowPage({ id }: { id: string }) {
  const {
    activeProgramId,
    actor,
    users,
    toast,
    bump,
    revision,
    navigate,
    searchParams,
    setSearchParams,
  } = useApp();
  const { bundle, loading, error } = useRecordBundle<Control>("control", id, true);
  const ctl = bundle?.record ?? null;

  type CtlTab = "overview" | "implementation" | "evidence" | "assessment";
  const urlTab = searchParams.get("tab") as CtlTab | null;
  const activeTab: CtlTab =
    urlTab && ["overview", "implementation", "evidence", "assessment"].includes(urlTab)
      ? urlTab
      : "overview";
  const setTab = (next: CtlTab) => {
    setSearchParams((prev) => {
      if (next === "overview") prev.delete("tab");
      else prev.set("tab", next);
    });
  };

  const [programControls, setProgramControls] = useState<Control[]>([]);
  const [systems, setSystems] = useState<SystemRecord[]>([]);
  const [providers, setProviders] = useState<CommonProviderRecord[]>([]);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [guidanceOpen, setGuidanceOpen] = useState(false);
  const [fedOpen, setFedOpen] = useState(false);
  const [fedObjectiveId, setFedObjectiveId] = useState("");
  const [draftingNarr, setDraftingNarr] = useState(false);

  // Modals
  const [activeParam, setActiveParam] = useState<ControlParamItem | null>(null);
  const [paramDraft, setParamDraft] = useState("");

  const [compModalOpen, setCompModalOpen] = useState(false);
  const [compSysId, setCompSysId] = useState("");
  const [compStatus, setCompStatus] = useState("Implemented");
  const [compNarrative, setCompNarrative] = useState("");

  const [objModal, setObjModal] = useState<ControlObjectiveItem | null>(null);
  const [objDet, setObjDet] = useState("Satisfied");
  const [objExam, setObjExam] = useState("");
  const [objInt, setObjInt] = useState("");
  const [objTest, setObjTest] = useState("");

  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [reqTab, setReqTab] = useState<"link" | "create">("create");
  const [existingReqs, setExistingReqs] = useState<Requirement[]>([]);
  const [reqFilter, setReqFilter] = useState("");
  const [reqTitle, setReqTitle] = useState("");
  const [reqStmt, setReqStmt] = useState("");
  const [reqAlloc, setReqAlloc] = useState("System Enclave");

  const [evModalOpen, setEvModalOpen] = useState(false);
  const [evTab, setEvTab] = useState<"link" | "create">("create");
  const [existingEvs, setExistingEvs] = useState<Evidence[]>([]);
  const [evFilter, setEvFilter] = useState("");
  const [evTitle, setEvTitle] = useState("");
  const [evKind, setEvKind] = useState<string>(EVIDENCE_KINDS[0]);
  const [evFile, setEvFile] = useState<File | null>(null);

  const [fndModalOpen, setFndModalOpen] = useState(false);
  const [fndTitle, setFndTitle] = useState("");
  const [fndSev, setFndSev] = useState("High");
  const [fndAsset, setFndAsset] = useState("LRU-001");

  const [tailorModalOpen, setTailorModalOpen] = useState(false);
  const [tailorRationale, setTailorRationale] = useState("");

  useEffect(() => {
    const pid = bundle?.program_id || activeProgramId;
    if (!pid) return;
    void Promise.all([
      api.listControls(pid),
      api.listSystems(pid),
      api.listProviders(),
      api.listRequirements(pid).catch(() => [] as Requirement[]),
      api.listEvidence(pid).catch(() => [] as Evidence[]),
    ]).then(([ctls, sysList, provList, reqList, evList]) => {
      setProgramControls([...ctls].sort((a, b) => compareControlCodes(a.code, b.code)));
      setSystems(sysList);
      setProviders(provList);
      setExistingReqs(reqList);
      setExistingEvs(evList);
      if (sysList[0] && !compSysId) setCompSysId(sysList[0].id);
      if (sysList[0] && reqAlloc === "System Enclave") {
        setReqAlloc(`${sysList[0].code} · ${sysList[0].name}`);
      }
    });
  }, [bundle?.program_id, activeProgramId, revision, compSysId, reqAlloc]);

  if (!bundle || !ctl) {
    return (
      <RecordLoadShell
        loading={loading}
        error={error}
        backRoute="/controls"
        backLabel="Back to controls"
      />
    );
  }

  const progId = bundle.program_id || activeProgramId;
  const progCode = bundle.program_code || "Program";
  const extras = bundle.control_extras;
  const refCtl = extras?.ref_control ?? null;
  const paramsList = extras?.parameters ?? [];
  const objectives = extras?.objectives ?? [];
  const compImpls = extras?.component_implementations ?? [];
  const ccis = extras?.ccis ?? [];
  const resLinks = extras?.resiliency_links ?? [];

  const curIdx = programControls.findIndex(
    (c) => c.id === ctl.id || c.code.toUpperCase() === ctl.code.toUpperCase(),
  );
  const prevCtl = curIdx > 0 ? programControls[curIdx - 1] : null;
  const nextCtl =
    curIdx >= 0 && curIdx < programControls.length - 1 ? programControls[curIdx + 1] : null;

  const saveControlField = async (patch: Partial<Control>, label = "Control updated") => {
    try {
      await api.updateControl(ctl.id, patch);
      toast(label);
      bump();
    } catch (err) {
      toast((err as Error).message, "error");
    }
  };

  const openComponentModal = (existing?: ComponentImplItem) => {
    if (existing) {
      setCompSysId(existing.system_id);
      setCompStatus(existing.status);
      setCompNarrative(existing.narrative);
    } else {
      setCompSysId(systems[0]?.id || "");
      setCompStatus(ctl.implementation_status || "Implemented");
      setCompNarrative("");
    }
    setCompModalOpen(true);
  };

  const openObjectiveModal = (obj: ControlObjectiveItem) => {
    setObjModal(obj);
    setObjDet(obj.determination || "Not assessed");
    setObjExam(obj.examine_notes || "");
    setObjInt(obj.interview_notes || "");
    setObjTest(obj.test_notes || "");
  };

  const handleOpenItem = (item: MappedItem) => navigate(item.route);
  const handlePreviewItem = (item: MappedItem) => setPreview({ kind: item.kind, id: item.id });

  const isTailoredOut = ctl.baseline_status.toLowerCase() === "tailored out";
  const isInherited =
    ctl.responsibility.toLowerCase() === "inherited" ||
    ctl.responsibility.toLowerCase() === "hybrid";
  const satisfiedObjs = objectives.filter((o) => o.determination === "Satisfied").length;
  const unsetParamsCount = paramsList.filter((p) => !p.value_text.trim()).length;
  const setParamsCount = paramsList.length - unsetParamsCount;

  return (
    <div className="space-y-5">
      <RecordPageHeader
        trail={[
          { label: progCode, route: "/overview" },
          { label: "Controls", route: "/controls" },
        ]}
        currentTrailLabel={ctl.code}
        controlCode={ctl.code}
        title={ctl.title}
        subtitle={`${ctl.family}${refCtl ? ` · Scope: ${refCtl.implementation_level}` : ""}`}
        badges={
          <>
            <StatusBadge label={ctl.baseline_status} />
            <StatusBadge label={ctl.implementation_status} />
            <StatusBadge label={ctl.assessment_status} />
          </>
        }
        facts={[
          { label: "Responsibility", value: ctl.responsibility },
          { label: "Requirements", value: bundle.requirements.length },
          { label: "Evidence", value: bundle.evidence.length },
          { label: "800-53A Satisfied", value: `${satisfiedObjs}/${objectives.length}` },
        ]}
        stepper={
          programControls.length > 0 ? (
            <div className="inline-flex h-8 items-center rounded-lg border border-border bg-card px-1">
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={!prevCtl}
                onClick={() => prevCtl && navigate(`/controls/${encodeURIComponent(prevCtl.code)}`)}
                aria-label="Previous control"
                className="rounded-full"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>
              <span className="num px-2 text-[11.5px] font-medium text-muted-foreground">
                {curIdx >= 0 ? `${curIdx + 1} / ${programControls.length}` : ctl.code}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                disabled={!nextCtl}
                onClick={() => nextCtl && navigate(`/controls/${encodeURIComponent(nextCtl.code)}`)}
                aria-label="Next control"
                className="rounded-full"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                setFedObjectiveId("");
                setFedOpen(true);
              }}
            >
              <Search className="h-3.5 w-3.5" />
              Pull Evidence
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                setReqTab(existingReqs.length > 0 ? "link" : "create");
                setReqFilter("");
                setReqModalOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5 text-primary" />
              Requirement
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => navigate(`/ssp?section=s11&control=${encodeURIComponent(ctl.code)}`)}
            >
              <BookOpen className="h-3.5 w-3.5 text-primary" />
              SSP §11
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className={`h-8 text-xs ${
                isTailoredOut
                  ? "border-success-border bg-success-soft text-success hover:bg-success-soft/80"
                  : ""
              }`}
              onClick={() => {
                setTailorRationale(extras?.tailoring_rationale || "");
                setTailorModalOpen(true);
              }}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {isTailoredOut ? "Restore" : "Tailor"}
            </Button>
          </div>
        }
        tabs={[
          { key: "overview", label: "Overview" },
          {
            key: "implementation",
            label: "Implementation & SSP",
            count: compImpls.length > 0 ? compImpls.length : undefined,
          },
          {
            key: "evidence",
            label: "Requirements & Evidence",
            count: bundle.requirements.length + bundle.evidence.length,
          },
          {
            key: "assessment",
            label: "800-53A Assessment",
            count: `${satisfiedObjs}/${objectives.length}`,
          },
        ]}
        activeTab={activeTab}
        onTabChange={(k) => setTab(k as CtlTab)}
      />

      {/* Interactive 5-Stage Control Workflow Progress Bar */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {[
          {
            step: "1. Parameters (ODPs)",
            ok: paramsList.length === 0 || unsetParamsCount === 0,
            detail:
              paramsList.length === 0
                ? "No ODPs required"
                : `${setParamsCount}/${paramsList.length} set`,
            onClick: () => setTab("overview"),
          },
          {
            step: "2. Requirements",
            ok: bundle.requirements.length > 0,
            detail:
              bundle.requirements.length > 0
                ? `${bundle.requirements.length} linked`
                : "Needs SSRD link",
            onClick: () => setTab("evidence"),
          },
          {
            step: "3. Implementation",
            ok: Boolean(ctl.narrative.trim()),
            detail: ctl.narrative.trim() ? ctl.implementation_status : "Draft SSP §11",
            onClick: () => setTab("implementation"),
          },
          {
            step: "4. Evidence",
            ok: bundle.evidence.length > 0,
            detail:
              bundle.evidence.length > 0
                ? `${bundle.evidence.length} artifact(s)`
                : "Pull from sources",
            onClick: () => setTab("evidence"),
          },
          {
            step: "5. 800-53A Assessment",
            ok: objectives.length > 0 && satisfiedObjs === objectives.length,
            detail:
              objectives.length > 0
                ? `${satisfiedObjs}/${objectives.length} satisfied`
                : ctl.assessment_status,
            onClick: () => setTab("assessment"),
          },
        ].map((st) => (
          <button
            key={st.step}
            type="button"
            onClick={st.onClick}
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
              st.ok
                ? "border-success-border bg-success-soft/60 hover:border-success"
                : "border-border bg-card hover:border-primary"
            }`}
          >
            <div className="min-w-0">
              <div className="truncate text-[11px] font-semibold text-muted-foreground">
                {st.step}
              </div>
              <div className="truncate text-[12.5px] font-semibold text-foreground">
                {st.detail}
              </div>
            </div>
            <CheckCircle2
              className={`h-4 w-4 shrink-0 ${st.ok ? "text-success" : "text-muted-foreground/40"}`}
            />
          </button>
        ))}
      </div>

      <AsideLayout
        main={
          <>
            {activeTab === "overview" && (
              <>
                {bundle.evidence.length === 0 ? (
                  <NextStepBanner
                    tone="warning"
                    title="No evidence linked to this control"
                    description="Search Jama, Cameo, SharePoint, Confluence, Box, Quip & LucidDiagram—or upload a local artifact—so an assessor can evaluate 800-53A objectives."
                    actionLabel="Search Connected Sources"
                    onAction={() => {
                      setFedObjectiveId("");
                      setFedOpen(true);
                    }}
                  />
                ) : bundle.findings.some((f) => f.status !== "Closed") ? (
                  <NextStepBanner
                    tone="warning"
                    title="Open findings require remediation"
                    description="Track findings into POA&M milestones or verify corrective evidence before signing SAR."
                    actionLabel="Open findings"
                    onAction={() =>
                      navigate(`/findings/${encodeURIComponent(bundle.findings[0].id)}`)
                    }
                  />
                ) : (
                  <NextStepBanner
                    tone="success"
                    title="Traceability & evidence posture healthy"
                    description="Requirements, implementation narratives, and evidence artifacts are aligned for this baseline control."
                  />
                )}

                {/* NIST SP 800-53 Rev 5 Authoritative Statement + Clickable ODP Pills */}
                <Card className="py-5 gap-0">
                  <CardContent className="px-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-[15px] font-semibold text-foreground">
                          NIST SP 800-53 Rev 5 Control Statement &amp; ODPs
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          Click any highlighted parameter pill to set program-specific
                          organization-defined values.
                        </p>
                      </div>
                      {refCtl?.guidance && (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => setGuidanceOpen((v) => !v)}
                        >
                          {guidanceOpen ? "Hide guidance" : "Supplemental guidance"}
                        </Button>
                      )}
                    </div>

                    {refCtl?.statement ? (
                      <StatementWithParams
                        statement={refCtl.statement}
                        parameters={paramsList}
                        onClickParam={(p) => {
                          setActiveParam(p);
                          setParamDraft(p.value_text || "");
                        }}
                      />
                    ) : (
                      <div className="rounded-lg border border-dashed border-border bg-muted/40 p-3 text-[13px] text-muted-foreground">
                        Custom overlay / program control. Edit organization-defined parameters
                        directly on the right.
                      </div>
                    )}

                    {paramsList.length > 0 && (
                      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                        {paramsList.map((p) => (
                          <button
                            key={p.param_id}
                            type="button"
                            onClick={() => {
                              setActiveParam(p);
                              setParamDraft(p.value_text || "");
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-left text-[11.5px] hover:border-primary cursor-pointer"
                          >
                            <span className="font-mono font-semibold text-primary">
                              {p.param_id}
                            </span>
                            <span className="max-w-[260px] truncate text-muted-foreground">
                              {p.value_text || `Unset · ${p.label}`}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}

                    {guidanceOpen && refCtl?.guidance && (
                      <div className="space-y-2 rounded-lg border border-border bg-muted/50 p-3.5 text-[12.5px] leading-relaxed text-foreground">
                        <div className="font-semibold text-foreground">Supplemental Guidance</div>
                        <p className="whitespace-pre-wrap text-muted-foreground">
                          {refCtl.guidance}
                        </p>
                        {resLinks.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-2">
                            <span className="text-[11px] font-semibold text-muted-foreground">
                              SP 800-160 Vol. 2:
                            </span>
                            {resLinks.map((rl) => (
                              <Badge
                                key={`${rl.technique_code}-${rl.approach_code}`}
                                variant="secondary"
                                className="bg-primary-soft text-[11px] text-primary"
                              >
                                {rl.technique_title} · {rl.approach_title}
                              </Badge>
                            ))}
                          </div>
                        )}
                        {ccis.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <span className="text-[11px] font-semibold text-muted-foreground">
                              DISA CCIs:
                            </span>
                            {ccis.slice(0, 8).map((c) => (
                              <Badge
                                key={c.cci_id}
                                variant="outline"
                                title={c.definition}
                                className="rounded font-mono text-[11px] text-muted-foreground"
                              >
                                {c.cci_id}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {isInherited && (
                  <Card className="border-info-border bg-info-soft/50 py-4 gap-0">
                    <CardContent className="px-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Layers className="h-4 w-4 text-primary" />
                          <span className="text-[13.5px] font-semibold text-foreground">
                            Common Control Provider Inheritance ({ctl.responsibility})
                          </span>
                        </div>
                        {extras?.provider && <StatusBadge label={extras.provider.status} />}
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="w-72">
                          <Select
                            ariaLabel="Common control provider"
                            value={extras?.provider_id || ""}
                            onChange={async (pid) => {
                              try {
                                await api.updateControlResponsibility(ctl.id, {
                                  responsibility: ctl.responsibility,
                                  provider_id: pid,
                                });
                                toast("Common control provider updated");
                                bump();
                              } catch (err) {
                                toast((err as Error).message, "error");
                              }
                            }}
                            options={[
                              { value: "", label: "Select Common Provider…" },
                              ...providers.map((p) => ({
                                value: p.id,
                                label: `${p.code} · ${p.name} (${p.status})`,
                              })),
                            ]}
                          />
                        </div>
                        {extras?.provider && (
                          <span className="text-xs text-muted-foreground">
                            Owner: <strong className="text-foreground">{extras.provider.owner}</strong>{" "}
                            · ATO expires{" "}
                            <span className="font-mono">{extras.provider.ato_expires || "N/A"}</span>
                          </span>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                )}

                <TraceBand stages={buildChainStages(bundle, "control")} activeStage="control" />
              </>
            )}

            {activeTab === "implementation" && (
              <Card className="py-5 gap-0">
                <CardContent className="px-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-[15px] font-semibold text-foreground">
                        Implementation narrative (SSP §11) &amp; @component allocations
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Document control execution across mission hardware, software, and operational
                        procedures.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-8 border border-info-border bg-primary-soft text-xs text-primary hover:bg-primary-soft/80"
                        disabled={draftingNarr}
                        onClick={async () => {
                          setDraftingNarr(true);
                          try {
                            const res = await api.draftSspNarrative(progId, {
                              control_code: ctl.code,
                            });
                            await saveControlField(
                              { narrative: res.draft },
                              `Drafted ${ctl.code} SSP narrative`,
                            );
                          } catch (err) {
                            toast((err as Error).message, "error");
                          } finally {
                            setDraftingNarr(false);
                          }
                        }}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {draftingNarr ? "Drafting…" : "AI Draft Narrative"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => openComponentModal()}
                      >
                        <Cpu className="h-3.5 w-3.5 text-primary" />
                        Add @component narrative
                      </Button>
                    </div>
                  </div>
                  <EditableProse
                    value={ctl.narrative}
                    ariaLabel="Control implementation narrative"
                    rows={5}
                    placeholder="Click to describe how the control is implemented across hardware, software, and operational procedures…"
                    onSave={(next) => saveControlField({ narrative: next }, "Narrative saved")}
                  />

                  {compImpls.length > 0 && (
                    <div className="space-y-2 border-t border-border pt-3">
                      <div className="text-xs font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                        Component / Subsystem Implementations ({compImpls.length})
                      </div>
                      <div className="divide-y divide-border rounded-lg border border-border">
                        {compImpls.map((ci) => (
                          <div
                            key={ci.id}
                            className="flex flex-wrap items-start justify-between gap-3 p-3 hover:bg-muted/40"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="rounded bg-primary-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
                                  @{ci.system_code || ci.system_id}
                                </span>
                                <span className="text-[13px] font-semibold text-foreground">
                                  {ci.system_name || ci.system_id}
                                </span>
                                <StatusBadge label={ci.status} />
                              </div>
                              <p className="text-[12.5px] text-muted-foreground">{ci.narrative}</p>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="xs"
                              onClick={() => openComponentModal(ci)}
                            >
                              Edit
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="border-t border-border pt-3">
                    <div className="mb-1 text-xs font-medium text-muted-foreground">
                      Program parameter summary
                    </div>
                    <EditableText
                      value={ctl.parameter_values}
                      ariaLabel="Parameter values"
                      placeholder="Click to set organization-defined parameter summary…"
                      onSave={(next) =>
                        saveControlField({ parameter_values: next }, "Parameters saved")
                      }
                    />
                  </div>
                </CardContent>
              </Card>
            )}

            {activeTab === "evidence" && (
              <div className="space-y-5">
                <Card className="border-info-border bg-info-soft/50 py-4 gap-0">
                  <CardContent className="flex flex-wrap items-center justify-between gap-3 px-4">
                    <div className="min-w-0">
                      <h2 className="text-[14px] font-semibold text-foreground">
                        Source Evidence &amp; Allocate Requirements for {ctl.code}
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        Search Jama, Cameo, SharePoint, Confluence, Box, Quip &amp; LucidDiagram,
                        upload local artifacts, or link existing program records.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => {
                          setFedObjectiveId("");
                          setFedOpen(true);
                        }}
                      >
                        <Search className="h-3.5 w-3.5" />
                        Search Connected Sources
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => {
                          setEvTab(existingEvs.length > 0 ? "link" : "create");
                          setEvFilter("");
                          setEvModalOpen(true);
                        }}
                      >
                        <Plus className="h-3.5 w-3.5 text-primary" />
                        Upload / Link Evidence
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={() => {
                          setReqTab(existingReqs.length > 0 ? "link" : "create");
                          setReqFilter("");
                          setReqModalOpen(true);
                        }}
                      >
                        <Plus className="h-3.5 w-3.5 text-primary" />
                        Link / Add Requirement
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                <Card className="py-5 gap-0">
                  <CardContent className="px-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[14px] font-semibold text-foreground">
                        Supporting Evidence Artifacts ({bundle.evidence.length})
                      </h3>
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        onClick={() => {
                          setEvTab("link");
                          setEvFilter("");
                          setEvModalOpen(true);
                        }}
                      >
                        + Link existing
                      </Button>
                    </div>
                    {bundle.evidence.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border bg-muted/40 p-4 text-center text-xs text-muted-foreground">
                        No evidence linked to {ctl.code} yet. Click{" "}
                        <strong>Search Connected Sources</strong> above to discover &amp; pull
                        artifacts.
                      </div>
                    ) : (
                      <div className="divide-y divide-border rounded-lg border border-border">
                        {bundle.evidence.map((ev) => (
                          <div
                            key={ev.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40"
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="secondary" className="rounded font-mono text-[11px]">
                                  {ev.code}
                                </Badge>
                                <SourceSystemBadge source={ev.source_system || "Local"} />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreview({
                                      kind: "evidence",
                                      id: ev.id,
                                      initialTab: "preview",
                                      label: ev.code,
                                    })
                                  }
                                  className="truncate text-left text-[13px] font-semibold text-foreground hover:text-primary cursor-pointer"
                                >
                                  {ev.title}
                                </button>
                              </div>
                              <div className="text-[11.5px] text-muted-foreground">
                                {ev.kind} · Owner {ev.owner} · Collected {ev.collected_at}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <StatusBadge label={ev.status} />
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                className="border-info-border bg-primary-soft text-primary hover:bg-primary-soft/80"
                                onClick={() =>
                                  setPreview({
                                    kind: "evidence",
                                    id: ev.id,
                                    initialTab: "preview",
                                    label: ev.code,
                                  })
                                }
                              >
                                <Eye className="h-3 w-3" />
                                Preview
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() => navigate(`/evidence/${encodeURIComponent(ev.id)}`)}
                              >
                                Open
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="py-5 gap-0">
                  <CardContent className="px-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[14px] font-semibold text-foreground">
                        Allocated Requirements ({bundle.requirements.length})
                      </h3>
                      <Button
                        type="button"
                        variant="link"
                        size="xs"
                        onClick={() => {
                          setReqTab("link");
                          setReqFilter("");
                          setReqModalOpen(true);
                        }}
                      >
                        + Link existing
                      </Button>
                    </div>
                    {bundle.requirements.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border bg-muted/40 p-4 text-center text-xs text-muted-foreground">
                        No requirements mapped to {ctl.code} yet.
                      </div>
                    ) : (
                      <div className="divide-y divide-border rounded-lg border border-border">
                        {bundle.requirements.map((r) => (
                          <div
                            key={r.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="secondary" className="rounded font-mono text-[11px]">
                                  {r.code}
                                </Badge>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPreview({ kind: "requirement", id: r.id, label: r.code })
                                  }
                                  className="truncate text-left text-[13px] font-semibold text-foreground hover:text-primary cursor-pointer"
                                >
                                  {r.title}
                                </button>
                              </div>
                              <div className="text-[11.5px] text-muted-foreground">
                                Allocated to {r.allocated_to} · Controls: {r.control_codes.join(", ")}
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <StatusBadge label={r.status} />
                              <Button
                                type="button"
                                variant="outline"
                                size="xs"
                                onClick={() =>
                                  setPreview({ kind: "requirement", id: r.id, label: r.code })
                                }
                              >
                                <Eye className="h-3 w-3" />
                                Preview
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}

            {activeTab === "assessment" && (
              <div className="space-y-5">
                <Card className="py-5 gap-0">
                  <CardContent className="px-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-[15px] font-semibold text-foreground">
                          SP 800-53A Assessment Objectives ({objectives.length})
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          Assessor determinations automatically roll up the control&apos;s overall
                          assessment posture.
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <ShieldCheck className="h-4 w-4 text-success" />
                        <span>
                          {satisfiedObjs} of {objectives.length} satisfied
                        </span>
                      </div>
                    </div>

                    {objectives.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border bg-muted/40 p-4 text-[12.5px] text-muted-foreground">
                        No granular SP 800-53A objectives found in reference catalog for {ctl.code}.
                      </div>
                    ) : (
                      <div className="overflow-hidden rounded-lg border border-border">
                        <Table className="text-xs">
                          <TableHeader className="bg-muted/60">
                            <TableRow>
                              <TableHead className="px-3">Objective</TableHead>
                              <TableHead className="px-3">Methods</TableHead>
                              <TableHead className="w-44 px-3">Determination</TableHead>
                              <TableHead className="px-3 text-right">Actions</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {objectives.map((obj) => (
                              <TableRow key={obj.part_id}>
                                <TableCell className="px-3 py-2.5 align-top whitespace-normal">
                                  <div className="font-mono text-[11px] font-semibold text-primary">
                                    {obj.label}
                                  </div>
                                  <div className="mt-0.5">
                                    <StatementWithParams
                                      compact
                                      statement={obj.prose}
                                      parameters={paramsList}
                                      onClickParam={(p) => {
                                        setActiveParam(p);
                                        setParamDraft(p.value_text || "");
                                      }}
                                    />
                                  </div>
                                </TableCell>
                                <TableCell className="px-3 py-2.5 align-top text-[11.5px] text-muted-foreground">
                                  {obj.methods}
                                </TableCell>
                                <TableCell className="px-3 py-2.5 align-top">
                                  <Select
                                    variant="compact"
                                    ariaLabel={`Determination for ${obj.label}`}
                                    value={obj.determination}
                                    options={[
                                      { value: "Not assessed", label: "Not assessed" },
                                      ...toSelectOptions(CONTROL_ASSESSOR_DETERMINATIONS),
                                    ]}
                                    onChange={async (val) => {
                                      try {
                                        await api.upsertObjectiveDetermination(ctl.id, obj.part_id, {
                                          determination: val,
                                          examine_notes: obj.examine_notes,
                                          interview_notes: obj.interview_notes,
                                          test_notes: obj.test_notes,
                                        });
                                        toast(`${obj.label} → ${val}`);
                                        bump();
                                      } catch (err) {
                                        toast((err as Error).message, "error");
                                      }
                                    }}
                                  />
                                </TableCell>
                                <TableCell className="px-3 py-2.5 align-top text-right">
                                  <div className="inline-flex items-center gap-1">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="xs"
                                      onClick={() => {
                                        setFedObjectiveId(obj.part_id);
                                        setFedOpen(true);
                                      }}
                                      title={`Search federated evidence for ${obj.label}`}
                                      className="border-info-border bg-primary-soft text-primary hover:bg-primary-soft/80"
                                    >
                                      Pull Ev
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="xs"
                                      onClick={() => openObjectiveModal(obj)}
                                    >
                                      {obj.examine_notes || obj.interview_notes || obj.test_notes
                                        ? "Notes"
                                        : "+ Notes"}
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[14px] font-semibold text-foreground">
                      Findings, STIG Rules, POA&amp;M &amp; Risks
                    </h3>
                    <Button
                      type="button"
                      variant="link"
                      size="xs"
                      onClick={() => setFndModalOpen(true)}
                    >
                      + Log finding
                    </Button>
                  </div>
                  <MappedElementsStack
                    bundle={bundle}
                    onOpenRecord={handleOpenItem}
                    onPreviewRecord={handlePreviewItem}
                    onOpenFullRecord={handleOpenItem}
                    actions={{
                      requirement: {
                        label: "Link / Add req",
                        onAdd: () => {
                          setReqTab(existingReqs.length > 0 ? "link" : "create");
                          setReqFilter("");
                          setReqModalOpen(true);
                        },
                      },
                      evidence: {
                        label: "Link / Upload ev",
                        onAdd: () => {
                          setEvTab(existingEvs.length > 0 ? "link" : "create");
                          setEvFilter("");
                          setEvModalOpen(true);
                        },
                      },
                      finding: { label: "Log finding", onAdd: () => setFndModalOpen(true) },
                    }}
                  />
                </section>
              </div>
            )}
          </>
        }
        aside={
          <DetailsCard
            title="Control details"
            rows={[
              { label: "Control code", value: <span className="font-mono">{ctl.code}</span> },
              { label: "Family", value: ctl.family },
              {
                label: "Baseline",
                value: (
                  <EditableSelect
                    value={ctl.baseline_status}
                    ariaLabel="Baseline status"
                    options={toSelectOptions(CONTROL_BASELINE_STATUSES)}
                    onSave={(next) =>
                      saveControlField({ baseline_status: next }, "Baseline updated")
                    }
                  />
                ),
              },
              {
                label: "Responsibility",
                value: (
                  <EditableSelect
                    value={ctl.responsibility}
                    ariaLabel="Control responsibility"
                    options={toSelectOptions(CONTROL_RESPONSIBILITIES)}
                    onSave={(next) =>
                      api
                        .updateControlResponsibility(ctl.id, {
                          responsibility: next,
                          provider_id:
                            next.toLowerCase() === "system-specific"
                              ? ""
                              : extras?.provider_id || providers[0]?.id || "",
                        })
                        .then(() => {
                          toast("Responsibility updated");
                          bump();
                        })
                        .catch((err) => toast((err as Error).message, "error"))
                    }
                  />
                ),
              },
              {
                label: "Owner",
                value: (
                  <EditableSelect
                    value={ctl.owner}
                    ariaLabel="Control owner"
                    options={users.map((u) => ({ value: u.name, label: u.name }))}
                    onSave={(next) => saveControlField({ owner: next }, "Owner updated")}
                  />
                ),
              },
              {
                label: "Implementation",
                value: (
                  <EditableSelect
                    value={ctl.implementation_status}
                    ariaLabel="Implementation status"
                    options={toSelectOptions(CONTROL_IMPL_STATUSES)}
                    renderValue={(sel) => (
                      <StatusBadge label={sel?.label || ctl.implementation_status} />
                    )}
                    onSave={(next) =>
                      saveControlField({ implementation_status: next }, "Implementation updated")
                    }
                  />
                ),
              },
              {
                label: "Assessment",
                value: (
                  <EditableSelect
                    value={ctl.assessment_status}
                    ariaLabel="Assessment status"
                    options={toSelectOptions(CONTROL_ASMT_STATUSES)}
                    renderValue={(sel) => (
                      <StatusBadge label={sel?.label || ctl.assessment_status} />
                    )}
                    onSave={(next) =>
                      saveControlField({ assessment_status: next }, "Assessment updated")
                    }
                  />
                ),
              },
              { label: "Updated", value: ctl.updated_at.slice(0, 10) },
            ]}
          />
        }
      />

      {/* ODP Editor Modal */}
      <Dialog
        open={Boolean(activeParam)}
        onClose={() => setActiveParam(null)}
        title={activeParam ? `Set ODP · ${activeParam.param_id}` : "Set Parameter"}
        subtitle={activeParam?.label}
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setActiveParam(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={async () => {
                if (!activeParam) return;
                try {
                  await api.upsertParameterValue(progId, activeParam.param_id, {
                    control_code: ctl.code,
                    value_text: paramDraft.trim(),
                  });
                  toast(`Saved ${activeParam.param_id}`);
                  setActiveParam(null);
                  bump();
                } catch (err) {
                  toast((err as Error).message, "error");
                }
              }}
            >
              Save ODP value
            </Button>
          </>
        }
      >
        {activeParam && (
          <div className="space-y-3">
            {activeParam.guidelines && (
              <div className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
                {activeParam.guidelines}
              </div>
            )}
            {activeParam.select_choices.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-foreground">
                  Suggested NIST choices ({activeParam.select_how_many || "one"}):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeParam.select_choices.map((ch) => (
                    <Button
                      key={ch}
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => setParamDraft(ch)}
                    >
                      {ch}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="ctl-odp-draft" className="text-xs text-muted-foreground">
                Organization-defined value
              </Label>
              <Textarea
                id="ctl-odp-draft"
                rows={3}
                value={paramDraft}
                onChange={(e) => setParamDraft(e.target.value)}
                placeholder={`Specify ${activeParam.label}…`}
              />
            </div>
          </div>
        )}
      </Dialog>

      {/* @component Implementation Modal */}
      <Dialog
        open={compModalOpen}
        onClose={() => setCompModalOpen(false)}
        title={`Subsystem @component implementation · ${ctl.code}`}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setCompModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={async () => {
                if (!compSysId) return;
                try {
                  await api.upsertComponentImplementation(ctl.id, {
                    system_id: compSysId,
                    status: compStatus,
                    narrative: compNarrative.trim(),
                    owner: actor,
                  });
                  toast("Saved subsystem implementation");
                  setCompModalOpen(false);
                  bump();
                } catch (err) {
                  toast((err as Error).message, "error");
                }
              }}
            >
              Save implementation
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Subsystem / Boundary</Label>
              <Select
                value={compSysId}
                onChange={setCompSysId}
                options={systems.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Status</Label>
              <Select
                value={compStatus}
                onChange={setCompStatus}
                options={toSelectOptions(CONTROL_IMPL_STATUSES)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ctl-comp-narr" className="text-xs text-muted-foreground">
              Component implementation narrative
            </Label>
            <Textarea
              id="ctl-comp-narr"
              rows={4}
              value={compNarrative}
              onChange={(e) => setCompNarrative(e.target.value)}
              placeholder="Describe how this subsystem satisfies the control…"
            />
          </div>
        </div>
      </Dialog>

      {/* SP 800-53A Objective Notes Modal */}
      <Dialog
        open={Boolean(objModal)}
        onClose={() => setObjModal(null)}
        title={objModal ? `Assess Objective · ${objModal.label}` : "Assess Objective"}
        subtitle={objModal?.prose}
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setObjModal(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={async () => {
                if (!objModal) return;
                try {
                  await api.upsertObjectiveDetermination(ctl.id, objModal.part_id, {
                    determination: objDet,
                    examine_notes: objExam,
                    interview_notes: objInt,
                    test_notes: objTest,
                  });
                  toast(`Saved ${objModal.label} assessment`);
                  setObjModal(null);
                  bump();
                } catch (err) {
                  toast((err as Error).message, "error");
                }
              }}
            >
              Save determination
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Determination</Label>
            <Select
              value={objDet}
              onChange={setObjDet}
              options={[
                { value: "Not assessed", label: "Not assessed" },
                ...toSelectOptions(CONTROL_ASSESSOR_DETERMINATIONS),
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-exam" className="text-xs text-muted-foreground">
              Examine notes
            </Label>
            <Textarea
              id="obj-exam"
              rows={2}
              value={objExam}
              onChange={(e) => setObjExam(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-int" className="text-xs text-muted-foreground">
              Interview notes
            </Label>
            <Textarea
              id="obj-int"
              rows={2}
              value={objInt}
              onChange={(e) => setObjInt(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="obj-test" className="text-xs text-muted-foreground">
              Test notes
            </Label>
            <Textarea
              id="obj-test"
              rows={2}
              value={objTest}
              onChange={(e) => setObjTest(e.target.value)}
            />
          </div>
        </div>
      </Dialog>

      {/* Quick Link / Create Requirement */}
      <Dialog
        open={reqModalOpen}
        onClose={() => setReqModalOpen(false)}
        title={`Link or Create Requirement · ${ctl.code}`}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReqModalOpen(false)}
            >
              Close
            </Button>
            {reqTab === "create" && (
              <Button
                type="button"
                size="sm"
                onClick={async () => {
                  if (!reqTitle.trim()) return;
                  try {
                    await api.createRequirement(progId, {
                      title: reqTitle.trim(),
                      statement: reqStmt.trim(),
                      allocated_to: reqAlloc,
                      control_codes: [ctl.code],
                      owner: actor,
                    });
                    setReqTitle("");
                    setReqStmt("");
                    setReqModalOpen(false);
                    toast(`Requirement linked to ${ctl.code}`);
                    bump();
                  } catch (err) {
                    toast((err as Error).message, "error");
                  }
                }}
              >
                Create &amp; map
              </Button>
            )}
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex gap-1.5 border-b border-border pb-2">
            {(
              [
                ["link", `Link existing (${existingReqs.length})`],
                ["create", "Create new"],
              ] as const
            ).map(([k, lbl]) => (
              <Button
                key={k}
                type="button"
                size="xs"
                variant={reqTab === k ? "secondary" : "ghost"}
                className={reqTab === k ? "bg-primary-soft text-primary" : "text-muted-foreground"}
                onClick={() => setReqTab(k)}
              >
                {lbl}
              </Button>
            ))}
          </div>

          {reqTab === "link" ? (
            <div className="space-y-2.5 text-xs">
              <Input
                value={reqFilter}
                onChange={(e) => setReqFilter(e.target.value)}
                placeholder="Search requirements by code or title…"
                className="text-xs"
              />
              <div className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {existingReqs.length === 0 ? (
                  <div className="p-4 text-center text-muted-foreground">
                    No requirements in this program yet. Switch to “Create new”.
                  </div>
                ) : (
                  existingReqs
                    .filter((r) => {
                      const q = reqFilter.trim().toLowerCase();
                      return (
                        !q || r.code.toLowerCase().includes(q) || r.title.toLowerCase().includes(q)
                      );
                    })
                    .map((r) => {
                      const upCtl = ctl.code.toUpperCase();
                      const linked = r.control_codes.some((c) => c.toUpperCase() === upCtl);
                      return (
                        <div
                          key={r.id}
                          className="flex items-center justify-between gap-2 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-foreground">
                              <span className="font-mono text-primary">{r.code}</span> · {r.title}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              Controls: {r.control_codes.join(", ") || "—"}
                            </div>
                          </div>
                          <Button
                            type="button"
                            size="xs"
                            variant={linked ? "outline" : "default"}
                            onClick={async () => {
                              const nextCodes = linked
                                ? r.control_codes.filter((c) => c.toUpperCase() !== upCtl)
                                : [...r.control_codes, upCtl];
                              await api.updateRequirement(r.id, { control_codes: nextCodes });
                              toast(
                                linked
                                  ? `Unlinked ${r.code} from ${ctl.code}`
                                  : `Linked ${r.code} to ${ctl.code}`,
                              );
                              bump();
                            }}
                          >
                            {linked ? "Unlink" : "Link"}
                          </Button>
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="ctl-req-title" className="text-xs text-muted-foreground">
                  Title
                </Label>
                <Input
                  id="ctl-req-title"
                  value={reqTitle}
                  onChange={(e) => setReqTitle(e.target.value)}
                  placeholder={`Verify ${ctl.code} enforcement`}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Allocated to</Label>
                <Select
                  value={reqAlloc}
                  onChange={setReqAlloc}
                  options={[
                    { value: "System Enclave", label: "System Enclave" },
                    ...systems.map((s) => ({
                      value: `${s.code} · ${s.name}`,
                      label: `${s.code} · ${s.name}`,
                    })),
                  ]}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ctl-req-stmt" className="text-xs text-muted-foreground">
                  Statement
                </Label>
                <Textarea
                  id="ctl-req-stmt"
                  rows={3}
                  value={reqStmt}
                  onChange={(e) => setReqStmt(e.target.value)}
                />
              </div>
            </div>
          )}
        </div>
      </Dialog>

      {/* Quick Link / Upload Evidence */}
      <Dialog
        open={evModalOpen}
        onClose={() => setEvModalOpen(false)}
        title={`Link or Upload Evidence · ${ctl.code}`}
        footer={
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => setEvModalOpen(false)}>
              Close
            </Button>
            {evTab === "create" && (
              <Button
                type="button"
                size="sm"
                onClick={async () => {
                  if (!evTitle.trim()) return;
                  try {
                    let fileId = "";
                    let fileName = "";
                    if (evFile) {
                      const meta = await api.uploadFile(evFile, { kind: "evidence" });
                      fileId = meta.id;
                      fileName = meta.name;
                    }
                    await api.createEvidence(progId, {
                      title: evTitle.trim(),
                      kind: evKind,
                      control_code: ctl.code,
                      requirement_code: bundle.requirements[0]?.code || "",
                      owner: actor,
                      file_id: fileId || undefined,
                      file_name: fileName || undefined,
                    });
                    setEvTitle("");
                    setEvFile(null);
                    setEvModalOpen(false);
                    toast(`Evidence attached to ${ctl.code}`);
                    bump();
                  } catch (err) {
                    toast((err as Error).message, "error");
                  }
                }}
              >
                <FileUp className="h-3.5 w-3.5" />
                Save evidence
              </Button>
            )}
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex gap-1.5 border-b border-border pb-2">
            {(
              [
                ["link", `Link existing (${existingEvs.length})`],
                ["create", "Upload new"],
              ] as const
            ).map(([k, lbl]) => (
              <Button
                key={k}
                type="button"
                size="xs"
                variant={evTab === k ? "secondary" : "ghost"}
                className={evTab === k ? "bg-primary-soft text-primary" : "text-muted-foreground"}
                onClick={() => setEvTab(k)}
              >
                {lbl}
              </Button>
            ))}
          </div>

          {evTab === "link" ? (
            <div className="space-y-2.5 text-xs">
              <Input
                value={evFilter}
                onChange={(e) => setEvFilter(e.target.value)}
                placeholder="Search evidence by code or title…"
                className="text-xs"
              />
              <div className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                {existingEvs.length === 0 ? (
                  <div className="p-4 text-center text-muted-foreground">
                    No evidence in this program yet. Switch to “Upload new”.
                  </div>
                ) : (
                  existingEvs
                    .filter((ev) => {
                      const q = evFilter.trim().toLowerCase();
                      return (
                        !q ||
                        ev.code.toLowerCase().includes(q) ||
                        ev.title.toLowerCase().includes(q)
                      );
                    })
                    .map((ev) => {
                      const upCtl = ctl.code.toUpperCase();
                      const parts = ev.control_code
                        .split(/[\s,;]+/)
                        .map((x) => x.trim().toUpperCase())
                        .filter(Boolean);
                      const linked = parts.includes(upCtl);
                      return (
                        <div
                          key={ev.id}
                          className="flex items-center justify-between gap-2 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-foreground">
                              <span className="font-mono text-primary">{ev.code}</span> · {ev.title}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              Controls: {ev.control_code || "—"} · Status: {ev.status}
                            </div>
                          </div>
                          <Button
                            type="button"
                            size="xs"
                            variant={linked ? "outline" : "default"}
                            onClick={async () => {
                              const nextParts = linked
                                ? parts.filter((c) => c !== upCtl)
                                : [...parts, upCtl];
                              await api.updateEvidence(ev.id, {
                                control_code: nextParts.join(", "),
                              });
                              toast(
                                linked ? `Unlinked ${ev.code}` : `Linked ${ev.code} to ${ctl.code}`,
                              );
                              bump();
                            }}
                          >
                            {linked ? "Unlink" : "Link"}
                          </Button>
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="ctl-ev-title" className="text-xs text-muted-foreground">
                  Artifact title
                </Label>
                <Input
                  id="ctl-ev-title"
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder={`${ctl.code} Verification Report`}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Kind</Label>
                <Select
                  value={evKind}
                  onChange={setEvKind}
                  options={toSelectOptions(EVIDENCE_KINDS)}
                />
              </div>
              <FileDropzone file={evFile} onFile={setEvFile} />
            </div>
          )}
        </div>
      </Dialog>

      {/* Quick Log Finding */}
      <Dialog
        open={fndModalOpen}
        onClose={() => setFndModalOpen(false)}
        title={`Log Finding against ${ctl.code}`}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setFndModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={async () => {
                if (!fndTitle.trim()) return;
                try {
                  await api.createFinding(progId, {
                    title: fndTitle.trim(),
                    kind: "Assessment finding",
                    severity: fndSev,
                    control_code: ctl.code,
                    asset: fndAsset.trim(),
                    owner: actor,
                  });
                  setFndTitle("");
                  setFndModalOpen(false);
                  toast(`Logged finding on ${ctl.code}`);
                  bump();
                } catch (err) {
                  toast((err as Error).message, "error");
                }
              }}
            >
              Log finding
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="ctl-fnd-title" className="text-xs text-muted-foreground">
              Finding title
            </Label>
            <Input
              id="ctl-fnd-title"
              value={fndTitle}
              onChange={(e) => setFndTitle(e.target.value)}
              placeholder={`${ctl.code} discrepancy detected during verification`}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Severity</Label>
              <Select
                value={fndSev}
                onChange={setFndSev}
                options={toSelectOptions(FINDING_SEVERITIES)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ctl-fnd-asset" className="text-xs text-muted-foreground">
                Affected asset
              </Label>
              <Input
                id="ctl-fnd-asset"
                value={fndAsset}
                onChange={(e) => setFndAsset(e.target.value)}
              />
            </div>
          </div>
        </div>
      </Dialog>

      {/* Tailor Control Modal */}
      <Dialog
        open={tailorModalOpen}
        onClose={() => setTailorModalOpen(false)}
        title={isTailoredOut ? `Restore ${ctl.code} to Baseline` : `Tailor ${ctl.code}`}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setTailorModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={async () => {
                try {
                  await api.tailorControl(progId, {
                    code: ctl.code,
                    action: isTailoredOut ? "restore" : "tailor_out",
                    rationale: tailorRationale.trim(),
                  });
                  toast(isTailoredOut ? `${ctl.code} restored` : `${ctl.code} tailored out`);
                  setTailorModalOpen(false);
                  bump();
                } catch (err) {
                  toast((err as Error).message, "error");
                }
              }}
            >
              {isTailoredOut ? "Restore control" : "Confirm tailor-out"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Provide technical, operational, or compensating-control justification required for
            AO/SCA review in SSP §2.
          </p>
          <Textarea
            rows={3}
            value={tailorRationale}
            onChange={(e) => setTailorRationale(e.target.value)}
            placeholder="E.g., Hardware air-gapped enclave; wireless interface disabled in BIOS."
          />
        </div>
      </Dialog>

      <RecordPreviewDrawer target={preview} onClose={() => setPreview(null)} />

      <FederatedEvidenceModal
        open={fedOpen}
        onClose={() => setFedOpen(false)}
        programId={progId}
        programCode={progCode}
        defaultControlCode={ctl.code}
        defaultObjectiveId={fedObjectiveId}
        onPulled={() => bump()}
      />
    </div>
  );
}
