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
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { SourceSystemBadge } from "../components/primitives/ArtifactDocumentViewer";
import { Dialog } from "../components/primitives/Dialog";
import { EditableProse, EditableSelect, EditableText } from "../components/primitives/Editable";
import { FederatedEvidenceModal } from "../components/primitives/FederatedEvidenceExplorer";
import { FileDropzone } from "../components/primitives/FileDropzone";
import {
  AsideLayout,
  DetailsCard,
  NextStepBanner,
  RecordPageHeader,
  TraceBand,
} from "../components/primitives/RecordLayout";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { MappedElementsStack, type MappedItem } from "../components/primitives/RelatedRecordsCard";
import { Select } from "../components/primitives/Select";
import { StatusBadge } from "../components/primitives/StatusBadge";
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
} from "../lib/vocabulary";
import type {
  CommonProviderRecord,
  ComponentImplItem,
  Control,
  ControlObjectiveItem,
  ControlParamItem,
  Evidence,
  Requirement,
  SystemRecord,
} from "../types";
import { buildChainStages, RecordLoadShell, useRecordBundle } from "./AssuranceShowPages";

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
          ? "whitespace-pre-wrap text-[12.5px] leading-snug text-[#1f2128]"
          : "whitespace-pre-wrap text-[13.5px] leading-relaxed text-[#252830]"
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
            className={`mx-0.5 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium transition cursor-pointer ${
              compact ? "text-[11.5px]" : ""
            } ${
              assigned
                ? "border border-[#b9d2ff] bg-[#edf3ff] text-[#0b5cff] hover:bg-[#dce8ff]"
                : "border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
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
  }, [bundle?.program_id, activeProgramId, revision, compSysId]);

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
            <div className="inline-flex h-8 items-center rounded-lg border border-[#e3e5e9] bg-white px-1">
              <button
                type="button"
                disabled={!prevCtl}
                onClick={() => prevCtl && navigate(`/controls/${encodeURIComponent(prevCtl.code)}`)}
                aria-label="Previous control"
                className="inline-grid h-6 w-6 place-items-center rounded-full text-[#4a4f5c] hover:bg-[#f2f3f5] disabled:opacity-35 cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="num px-2 text-[11.5px] font-medium text-[#4a4f5c]">
                {curIdx >= 0 ? `${curIdx + 1} / ${programControls.length}` : ctl.code}
              </span>
              <button
                type="button"
                disabled={!nextCtl}
                onClick={() => nextCtl && navigate(`/controls/${encodeURIComponent(nextCtl.code)}`)}
                aria-label="Next control"
                className="inline-grid h-6 w-6 place-items-center rounded-full text-[#4a4f5c] hover:bg-[#f2f3f5] disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setFedObjectiveId("");
                setFedOpen(true);
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3.5 text-[12px] font-semibold text-white hover:bg-[#094ed6] cursor-pointer whitespace-nowrap"
            >
              <Search className="h-3.5 w-3.5" />
              Pull Evidence
            </button>
            <button
              type="button"
              onClick={() => {
                setReqTab(existingReqs.length > 0 ? "link" : "create");
                setReqFilter("");
                setReqModalOpen(true);
              }}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 text-[12px] font-medium text-[#1f2128] hover:bg-[#f6f7f8] cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 text-[#0b5cff]" />
              Requirement
            </button>
            <button
              type="button"
              onClick={() => navigate(`/ssp?section=s11&control=${encodeURIComponent(ctl.code)}`)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 text-[12px] font-medium text-[#1f2128] hover:bg-[#f6f7f8] cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#0b5cff]" />
              SSP §11
            </button>
            <button
              type="button"
              onClick={() => {
                setTailorRationale(extras?.tailoring_rationale || "");
                setTailorModalOpen(true);
              }}
              className={`inline-flex h-8 items-center gap-1 rounded-lg border px-3 text-[12px] font-medium cursor-pointer whitespace-nowrap ${
                isTailoredOut
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  : "border-[#e3e5e9] bg-white text-[#4a4f5c] hover:bg-[#f6f7f8]"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {isTailoredOut ? "Restore" : "Tailor"}
            </button>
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
            className={`flex items-center justify-between gap-2 rounded-[11px] border px-3 py-2 text-left transition cursor-pointer ${
              st.ok
                ? "border-[#bfe8d6] bg-[#f3fbf7] hover:border-[#0b9163]"
                : "border-[#e3e5e9] bg-white hover:border-[#0b5cff]"
            }`}
          >
            <div className="min-w-0">
              <div className="truncate text-[11px] font-semibold text-[#5e6370]">{st.step}</div>
              <div className="truncate text-[12.5px] font-semibold text-[#1f2128]">{st.detail}</div>
            </div>
            <CheckCircle2
              className={`h-4 w-4 shrink-0 ${st.ok ? "text-[#0b9163]" : "text-[#cfd4dc]"}`}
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
                <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-[15px] font-semibold text-[#1f2128]">
                        NIST SP 800-53 Rev 5 Control Statement &amp; ODPs
                      </h2>
                      <p className="text-[12px] text-[#6e7380]">
                        Click any highlighted parameter pill to set program-specific
                        organization-defined values.
                      </p>
                    </div>
                    {refCtl?.guidance && (
                      <button
                        type="button"
                        onClick={() => setGuidanceOpen((v) => !v)}
                        className="rounded-lg border border-[#e3e5e9] bg-[#fafbfc] px-3 py-1 text-[12px] font-medium text-[#4a4f5c] hover:bg-[#f1f3f5] cursor-pointer"
                      >
                        {guidanceOpen ? "Hide guidance" : "Supplemental guidance"}
                      </button>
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
                    <div className="rounded-lg border border-dashed border-[#dfe2e8] bg-[#fafbfc] p-3 text-[13px] text-[#6e7380]">
                      Custom overlay / program control. Edit organization-defined parameters
                      directly on the right.
                    </div>
                  )}

                  {paramsList.length > 0 && (
                    <div className="flex flex-wrap gap-2 border-t border-[#f1f2f5] pt-3">
                      {paramsList.map((p) => (
                        <button
                          key={p.param_id}
                          type="button"
                          onClick={() => {
                            setActiveParam(p);
                            setParamDraft(p.value_text || "");
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#e3e5e9] bg-[#fafbfc] px-2.5 py-1 text-left text-[11.5px] hover:border-[#0b5cff] cursor-pointer"
                        >
                          <span className="font-mono font-semibold text-[#0b5cff]">
                            {p.param_id}
                          </span>
                          <span className="text-[#4a4f5c] truncate max-w-[260px]">
                            {p.value_text || `Unset · ${p.label}`}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {guidanceOpen && refCtl?.guidance && (
                    <div className="rounded-lg border border-[#e6e9f0] bg-[#f8f9fb] p-3.5 text-[12.5px] leading-relaxed text-[#353a46] space-y-2">
                      <div className="font-semibold text-[#1f2128]">Supplemental Guidance</div>
                      <p className="whitespace-pre-wrap">{refCtl.guidance}</p>
                      {resLinks.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#e6e9f0]">
                          <span className="text-[11px] font-semibold text-[#6e7380]">
                            SP 800-160 Vol. 2:
                          </span>
                          {resLinks.map((rl) => (
                            <span
                              key={`${rl.technique_code}-${rl.approach_code}`}
                              className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700"
                            >
                              {rl.technique_title} · {rl.approach_title}
                            </span>
                          ))}
                        </div>
                      )}
                      {ccis.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[11px] font-semibold text-[#6e7380]">
                            DISA CCIs:
                          </span>
                          {ccis.slice(0, 8).map((c) => (
                            <span
                              key={c.cci_id}
                              title={c.definition}
                              className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#4a4f5c] border border-[#e3e5e9]"
                            >
                              {c.cci_id}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {isInherited && (
                  <div className="rounded-[12px] border border-blue-200 bg-blue-50/50 p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Layers className="h-4 w-4 text-[#0b5cff]" />
                        <span className="text-[13.5px] font-semibold text-[#1f2128]">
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
                        <span className="text-[12px] text-[#4a4f5c]">
                          Owner: <strong>{extras.provider.owner}</strong> · ATO expires{" "}
                          <span className="font-mono">{extras.provider.ato_expires || "N/A"}</span>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <TraceBand stages={buildChainStages(bundle, "control")} activeStage="control" />
              </>
            )}

            {activeTab === "implementation" && (
              <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-semibold text-[#1f2128]">
                      Implementation narrative (SSP §11) &amp; @component allocations
                    </h2>
                    <p className="text-[12px] text-[#6e7380]">
                      Document control execution across mission hardware, software, and operational
                      procedures.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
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
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#c9d8ff] bg-[#eef4ff] px-3 text-[12px] font-semibold text-[#0b5cff] hover:bg-[#dce8ff] disabled:opacity-60 cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {draftingNarr ? "Drafting…" : "AI Draft Narrative"}
                    </button>
                    <button
                      type="button"
                      onClick={() => openComponentModal()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#e3e5e9] bg-white px-3 text-[12px] font-medium text-[#1f2128] hover:bg-[#f6f7f8] cursor-pointer"
                    >
                      <Cpu className="h-3.5 w-3.5 text-[#0b5cff]" />
                      Add @component narrative
                    </button>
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
                  <div className="space-y-2 border-t border-[#f1f2f5] pt-3">
                    <div className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[#6e7380]">
                      Component / Subsystem Implementations ({compImpls.length})
                    </div>
                    <div className="divide-y divide-[#f1f2f5] rounded-lg border border-[#e3e5e9]">
                      {compImpls.map((ci) => (
                        <div
                          key={ci.id}
                          className="flex flex-wrap items-start justify-between gap-3 p-3 hover:bg-[#fafbfc]"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded bg-[#e8efff] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0b5cff]">
                                @{ci.system_code || ci.system_id}
                              </span>
                              <span className="text-[13px] font-semibold text-[#1f2128]">
                                {ci.system_name || ci.system_id}
                              </span>
                              <StatusBadge label={ci.status} />
                            </div>
                            <p className="text-[12.5px] text-[#4a4f5c]">{ci.narrative}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => openComponentModal(ci)}
                            className="shrink-0 rounded-md border border-[#e3e5e9] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#353a46] hover:bg-[#f2f3f5] cursor-pointer"
                          >
                            Edit
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="border-t border-[#f1f2f5] pt-3">
                  <div className="mb-1 text-[12px] font-medium text-[#6e7380]">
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
              </div>
            )}

            {activeTab === "evidence" && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#d6e2ff] bg-[#f4f7ff] p-4">
                  <div className="min-w-0">
                    <h2 className="text-[14px] font-semibold text-[#1f2128]">
                      Source Evidence &amp; Allocate Requirements for {ctl.code}
                    </h2>
                    <p className="text-[12px] text-[#355391]">
                      Search Jama, Cameo, SharePoint, Confluence, Box, Quip &amp; LucidDiagram,
                      upload local artifacts, or link existing program records.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setFedObjectiveId("");
                        setFedOpen(true);
                      }}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0b5cff] px-3.5 text-xs font-semibold text-white hover:bg-[#094ed6] cursor-pointer"
                    >
                      <Search className="h-3.5 w-3.5" />
                      Search Connected Sources
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEvTab(existingEvs.length > 0 ? "link" : "create");
                        setEvFilter("");
                        setEvModalOpen(true);
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 text-xs font-semibold text-[#1f2128] hover:border-[#0b5cff] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5 text-[#0b5cff]" />
                      Upload / Link Evidence
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReqTab(existingReqs.length > 0 ? "link" : "create");
                        setReqFilter("");
                        setReqModalOpen(true);
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-3 text-xs font-semibold text-[#1f2128] hover:border-[#0b5cff] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5 text-[#0b5cff]" />
                      Link / Add Requirement
                    </button>
                  </div>
                </div>

                <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[14px] font-semibold text-[#1f2128]">
                      Supporting Evidence Artifacts ({bundle.evidence.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setEvTab("link");
                        setEvFilter("");
                        setEvModalOpen(true);
                      }}
                      className="text-xs font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                    >
                      + Link existing
                    </button>
                  </div>
                  {bundle.evidence.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#e3e5e9] bg-[#fafafa] p-4 text-center text-xs text-[#6e7380]">
                      No evidence linked to {ctl.code} yet. Click{" "}
                      <strong>Search Connected Sources</strong> above to discover &amp; pull
                      artifacts.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#f1f2f5] rounded-lg border border-[#e3e5e9]">
                      {bundle.evidence.map((ev) => (
                        <div
                          key={ev.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[#fafbfc]"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded bg-[#f2f4f7] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#353a46]">
                                {ev.code}
                              </span>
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
                                className="truncate text-[13px] font-semibold text-[#1f2128] hover:text-[#0b5cff] cursor-pointer text-left"
                              >
                                {ev.title}
                              </button>
                            </div>
                            <div className="text-[11.5px] text-[#6e7380]">
                              {ev.kind} · Owner {ev.owner} · Collected {ev.collected_at}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <StatusBadge label={ev.status} />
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
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#c9d8ff] bg-[#eef4ff] px-2.5 text-[11.5px] font-semibold text-[#0b5cff] hover:bg-[#dce8ff] cursor-pointer"
                            >
                              <Eye className="h-3 w-3" />
                              Preview
                            </button>
                            <button
                              type="button"
                              onClick={() => navigate(`/evidence/${encodeURIComponent(ev.id)}`)}
                              className="h-7 rounded-lg border border-[#e3e5e9] bg-white px-2.5 text-[11.5px] font-medium text-[#353a46] hover:bg-[#f2f3f5] cursor-pointer"
                            >
                              Open
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[14px] font-semibold text-[#1f2128]">
                      Allocated Requirements ({bundle.requirements.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setReqTab("link");
                        setReqFilter("");
                        setReqModalOpen(true);
                      }}
                      className="text-xs font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                    >
                      + Link existing
                    </button>
                  </div>
                  {bundle.requirements.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#e3e5e9] bg-[#fafafa] p-4 text-center text-xs text-[#6e7380]">
                      No requirements mapped to {ctl.code} yet.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#f1f2f5] rounded-lg border border-[#e3e5e9]">
                      {bundle.requirements.map((r) => (
                        <div
                          key={r.id}
                          className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[#fafbfc]"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded bg-[#f2f4f7] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#353a46]">
                                {r.code}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setPreview({ kind: "requirement", id: r.id, label: r.code })
                                }
                                className="truncate text-[13px] font-semibold text-[#1f2128] hover:text-[#0b5cff] cursor-pointer text-left"
                              >
                                {r.title}
                              </button>
                            </div>
                            <div className="text-[11.5px] text-[#6e7380]">
                              Allocated to {r.allocated_to} · Controls: {r.control_codes.join(", ")}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <StatusBadge label={r.status} />
                            <button
                              type="button"
                              onClick={() =>
                                setPreview({ kind: "requirement", id: r.id, label: r.code })
                              }
                              className="inline-flex h-7 items-center gap-1 rounded-lg border border-[#e3e5e9] bg-white px-2.5 text-[11.5px] font-medium text-[#353a46] hover:bg-[#f2f3f5] cursor-pointer"
                            >
                              <Eye className="h-3 w-3" />
                              Preview
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === "assessment" && (
              <div className="space-y-5">
                <div className="rounded-[12px] border border-[#e3e5e9] bg-white p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-[15px] font-semibold text-[#1f2128]">
                        SP 800-53A Assessment Objectives ({objectives.length})
                      </h2>
                      <p className="text-[12px] text-[#6e7380]">
                        Assessor determinations automatically roll up the control&apos;s overall
                        assessment posture.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 text-[12px] text-[#4a4f5c]">
                      <ShieldCheck className="h-4 w-4 text-[#0b9163]" />
                      <span>
                        {satisfiedObjs} of {objectives.length} satisfied
                      </span>
                    </div>
                  </div>

                  {objectives.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#dfe2e8] bg-[#fafbfc] p-4 text-[12.5px] text-[#6e7380]">
                      No granular SP 800-53A objectives found in reference catalog for {ctl.code}.
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-lg border border-[#ebedf0]">
                      <table className="min-w-full divide-y divide-[#ebedf0] text-xs">
                        <thead className="bg-[#f9f9fb] text-left text-[11.5px] font-semibold text-[#5e6370]">
                          <tr>
                            <th className="px-3 py-2">Objective</th>
                            <th className="px-3 py-2">Methods</th>
                            <th className="px-3 py-2 w-44">Determination</th>
                            <th className="px-3 py-2 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f1f2f5] bg-white">
                          {objectives.map((obj) => (
                            <tr key={obj.part_id} className="hover:bg-[#fafbfc]">
                              <td className="px-3 py-2.5 align-top">
                                <div className="font-mono text-[11px] font-semibold text-[#0b5cff]">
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
                              </td>
                              <td className="px-3 py-2.5 align-top whitespace-nowrap text-[11.5px] text-[#5e6370]">
                                {obj.methods}
                              </td>
                              <td className="px-3 py-2.5 align-top">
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
                              </td>
                              <td className="px-3 py-2.5 align-top text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setFedObjectiveId(obj.part_id);
                                      setFedOpen(true);
                                    }}
                                    title={`Search federated evidence for ${obj.label}`}
                                    className="rounded-md border border-[#c9d8ff] bg-[#eef4ff] px-2 py-1 text-[11px] font-semibold text-[#0b5cff] hover:bg-[#dce8ff] cursor-pointer"
                                  >
                                    Pull Ev
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openObjectiveModal(obj)}
                                    className="rounded-md border border-[#e3e5e9] bg-white px-2.5 py-1 text-[11.5px] font-medium text-[#353a46] hover:bg-[#f2f3f5] cursor-pointer"
                                  >
                                    {obj.examine_notes || obj.interview_notes || obj.test_notes
                                      ? "Notes"
                                      : "+ Notes"}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <section className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[14px] font-semibold text-[#1f2128]">
                      Findings, STIG Rules, POA&amp;M &amp; Risks
                    </h3>
                    <button
                      type="button"
                      onClick={() => setFndModalOpen(true)}
                      className="text-xs font-semibold text-[#0b5cff] hover:underline cursor-pointer"
                    >
                      + Log finding
                    </button>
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
            <button
              type="button"
              onClick={() => setActiveParam(null)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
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
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Save ODP value
            </button>
          </>
        }
      >
        {activeParam && (
          <div className="space-y-3">
            {activeParam.guidelines && (
              <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
                {activeParam.guidelines}
              </div>
            )}
            {activeParam.select_choices.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium text-slate-700">
                  Suggested NIST choices ({activeParam.select_how_many || "one"}):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {activeParam.select_choices.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setParamDraft(ch)}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:border-blue-400 hover:text-blue-700 cursor-pointer"
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Organization-defined value
              </label>
              <textarea
                rows={3}
                value={paramDraft}
                onChange={(e) => setParamDraft(e.target.value)}
                placeholder={`Specify ${activeParam.label}…`}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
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
            <button
              type="button"
              onClick={() => setCompModalOpen(false)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!compSysId) return;
                try {
                  await api.upsertComponentImplementation(ctl.id, {
                    system_id: compSysId,
                    status: compStatus,
                    narrative: compNarrative.trim(),
                    owner: actor,
                  });
                  toast(`Saved subsystem implementation`);
                  setCompModalOpen(false);
                  bump();
                } catch (err) {
                  toast((err as Error).message, "error");
                }
              }}
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Save implementation
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Subsystem / Boundary
              </label>
              <Select
                value={compSysId}
                onChange={setCompSysId}
                options={systems.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Status</label>
              <Select
                value={compStatus}
                onChange={setCompStatus}
                options={toSelectOptions(CONTROL_IMPL_STATUSES)}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Component implementation narrative
            </label>
            <textarea
              rows={4}
              value={compNarrative}
              onChange={(e) => setCompNarrative(e.target.value)}
              placeholder="Describe how this subsystem satisfies the control…"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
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
            <button
              type="button"
              onClick={() => setObjModal(null)}
              className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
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
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Save determination
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Determination</label>
            <Select
              value={objDet}
              onChange={setObjDet}
              options={[
                { value: "Not assessed", label: "Not assessed" },
                ...toSelectOptions(CONTROL_ASSESSOR_DETERMINATIONS),
              ]}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Examine notes</label>
            <textarea
              rows={2}
              value={objExam}
              onChange={(e) => setObjExam(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Interview notes</label>
            <textarea
              rows={2}
              value={objInt}
              onChange={(e) => setObjInt(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Test notes</label>
            <textarea
              rows={2}
              value={objTest}
              onChange={(e) => setObjTest(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-none"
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
            <button
              type="button"
              onClick={() => setReqModalOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Close
            </button>
            {reqTab === "create" && (
              <button
                type="button"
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
                className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
              >
                Create &amp; map
              </button>
            )}
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex gap-1.5 border-b border-slate-200 pb-2">
            {(
              [
                ["link", `Link existing (${existingReqs.length})`],
                ["create", "Create new"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setReqTab(k)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold cursor-pointer ${
                  reqTab === k ? "bg-[#e8efff] text-[#0b5cff]" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {reqTab === "link" ? (
            <div className="space-y-2.5 text-xs">
              <input
                value={reqFilter}
                onChange={(e) => setReqFilter(e.target.value)}
                placeholder="Search requirements by code or title…"
                className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
              <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {existingReqs.length === 0 ? (
                  <div className="p-4 text-center text-slate-500">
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
                            <div className="font-semibold text-slate-900 truncate">
                              <span className="font-mono text-[#0b5cff]">{r.code}</span> · {r.title}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Controls: {r.control_codes.join(", ") || "—"}
                            </div>
                          </div>
                          <button
                            type="button"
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
                            className={`shrink-0 rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                              linked
                                ? "border border-slate-200 bg-slate-100 text-slate-700"
                                : "bg-[#0b5cff] text-white"
                            }`}
                          >
                            {linked ? "Unlink" : "Link"}
                          </button>
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Title</label>
                <input
                  value={reqTitle}
                  onChange={(e) => setReqTitle(e.target.value)}
                  placeholder={`Verify ${ctl.code} enforcement`}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Allocated to
                </label>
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
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Statement</label>
                <textarea
                  rows={3}
                  value={reqStmt}
                  onChange={(e) => setReqStmt(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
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
            <button
              type="button"
              onClick={() => setEvModalOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Close
            </button>
            {evTab === "create" && (
              <button
                type="button"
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
              >
                <FileUp className="h-3.5 w-3.5" />
                Save evidence
              </button>
            )}
          </>
        }
      >
        <div className="space-y-3">
          <div className="flex gap-1.5 border-b border-slate-200 pb-2">
            {(
              [
                ["link", `Link existing (${existingEvs.length})`],
                ["create", "Upload new"],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setEvTab(k)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold cursor-pointer ${
                  evTab === k ? "bg-[#e8efff] text-[#0b5cff]" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {evTab === "link" ? (
            <div className="space-y-2.5 text-xs">
              <input
                value={evFilter}
                onChange={(e) => setEvFilter(e.target.value)}
                placeholder="Search evidence by code or title…"
                className="h-9 w-full rounded-lg border border-slate-300 px-3 text-xs"
              />
              <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {existingEvs.length === 0 ? (
                  <div className="p-4 text-center text-slate-500">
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
                            <div className="font-semibold text-slate-900 truncate">
                              <span className="font-mono text-[#0b5cff]">{ev.code}</span> ·{" "}
                              {ev.title}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Controls: {ev.control_code || "—"} · Status: {ev.status}
                            </div>
                          </div>
                          <button
                            type="button"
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
                            className={`shrink-0 rounded-lg px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                              linked
                                ? "border border-slate-200 bg-slate-100 text-slate-700"
                                : "bg-[#0b5cff] text-white"
                            }`}
                          >
                            {linked ? "Unlink" : "Link"}
                          </button>
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Artifact title
                </label>
                <input
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder={`${ctl.code} Verification Report`}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">Kind</label>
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
            <button
              type="button"
              onClick={() => setFndModalOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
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
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Log finding
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Finding title</label>
            <input
              value={fndTitle}
              onChange={(e) => setFndTitle(e.target.value)}
              placeholder={`${ctl.code} discrepancy detected during verification`}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">Severity</label>
              <Select
                value={fndSev}
                onChange={setFndSev}
                options={toSelectOptions(FINDING_SEVERITIES)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Affected asset
              </label>
              <input
                value={fndAsset}
                onChange={(e) => setFndAsset(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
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
            <button
              type="button"
              onClick={() => setTailorModalOpen(false)}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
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
              className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              {isTailoredOut ? "Restore control" : "Confirm tailor-out"}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-600">
            Provide technical, operational, or compensating-control justification required for
            AO/SCA review in SSP §2.
          </p>
          <textarea
            rows={3}
            value={tailorRationale}
            onChange={(e) => setTailorRationale(e.target.value)}
            placeholder="E.g., Hardware air-gapped enclave; wireless interface disabled in BIOS."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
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
