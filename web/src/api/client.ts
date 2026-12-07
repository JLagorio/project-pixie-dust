import type {
  AiAgentRecord,
  AiDraftRecord,
  AiOverviewBundle,
  AiRunRecord,
  ApplyLayersResp,
  Assessment,
  AuditEvent,
  AuthorizationBundle,
  AuthorizationPackage,
  BaselineLayerRow,
  ChangeImpact,
  Comment,
  CommonProviderRecord,
  ComponentRecord,
  ComponentWorkbenchResp,
  ConMonCheck,
  Control,
  ControlsSummary,
  CyberTeCampaign,
  DashboardData,
  DataCallRecord,
  DeadlinesConfig,
  DocumentsBundle,
  EnclaveRecord,
  Evidence,
  FederatedArtifact,
  FederatedSearchResponse,
  FileMeta,
  Finding,
  FrameworkOverlay,
  IntegrationConnector,
  Interconnection,
  InventoryAsset,
  ItcscField,
  LifecycleGate,
  LruSoftwareArtifact,
  NotificationsConfig,
  PackageShare,
  PoamItem,
  PolicyRecord,
  PpsmEntry,
  ProductCatalogEntry,
  ProductElementRecord,
  ProductRecord,
  ProductWorkbenchResp,
  Program,
  ProgramAdoptionsResp,
  ProgramOverview,
  ProgramRole,
  ProgramSummaryRow,
  ProgramWizardResp,
  RecordDetailBundle,
  RefAttackTechnique,
  RefCci,
  RefControlDetail,
  RefControlSummary,
  RefProfile,
  RefResiliencyTechnique,
  RefSseOutcome,
  ReportRecord,
  Requirement,
  ReviewQueueItem,
  Risk,
  SctmCellEdit,
  SctmWorkbookResp,
  SearchResult,
  SecurityPlanRecord,
  SspBundleResp,
  SspComment,
  SspRevision,
  SspSection,
  SspSignoff,
  StigChecklistSummary,
  StigRule,
  SupplierRecord,
  SystemHubBundle,
  SystemRecord,
  Task,
  ThreatTechnique,
  TraceChain,
  User,
  WorkspaceHealth,
} from "../types";

let activeActor = "Ingrid Solberg";

export function setApiActor(actor: string) {
  activeActor = actor || "Ingrid Solberg";
}

async function req<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("X-Actor", activeActor);
  if (init.body && typeof init.body === "string" && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const payload = (await res.json()) as { error?: string };
      if (payload?.error) message = payload.error;
    } catch {
      /* ignore json parse error */
    }
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  health: () => req<WorkspaceHealth>("/api/health"),
  dashboard: () => req<DashboardData>("/api/dashboard"),
  search: (q: string) => req<SearchResult[]>(`/api/search?q=${encodeURIComponent(q)}`),

  // Programs & Systems & Gates
  listPrograms: (includeArchived = false) =>
    req<ProgramSummaryRow[]>(`/api/programs?include_archived=${includeArchived}`),
  getProgram: (id: string) => req<Program>(`/api/programs/${encodeURIComponent(id)}`),
  getOverview: (id: string) =>
    req<ProgramOverview>(`/api/programs/${encodeURIComponent(id)}/overview`),
  createProgram: (body: {
    code: string;
    name: string;
    host?: string;
    acq_phase?: string;
    rmf_step?: string;
    confidentiality?: string;
    integrity?: string;
    availability?: string;
    owner?: string;
    description?: string;
  }) => req<Program>("/api/programs", { method: "POST", body: JSON.stringify(body) }),
  updateProgram: (id: string, body: Partial<Program>) =>
    req<Program>(`/api/programs/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteProgram: (id: string) =>
    req<void>(`/api/programs/${encodeURIComponent(id)}`, { method: "DELETE" }),

  listSystems: (programId: string) =>
    req<SystemRecord[]>(`/api/programs/${encodeURIComponent(programId)}/systems`),
  createSystem: (programId: string, body: Partial<SystemRecord> & { seed_from_product?: boolean }) =>
    req<SystemRecord>(`/api/programs/${encodeURIComponent(programId)}/systems`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateSystem: (id: string, body: Partial<SystemRecord>) =>
    req<SystemRecord>(`/api/systems/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteSystem: (id: string) =>
    req<void>(`/api/systems/${encodeURIComponent(id)}`, { method: "DELETE" }),

  listGates: (programId: string) =>
    req<LifecycleGate[]>(`/api/programs/${encodeURIComponent(programId)}/gates`),
  decideGate: (
    gateId: string,
    body: { status: string; decision_type?: string; conditions?: string },
  ) =>
    req<LifecycleGate>(`/api/gates/${encodeURIComponent(gateId)}/decide`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getGateDetails: (gateId: string) =>
    req<{
      gate_id: string;
      approvals: Array<{
        id: string;
        rmf_role: string;
        approver: string;
        status: string;
        comment: string;
        decided_at: string;
      }>;
      outcomes: Array<{
        id: string;
        outcome_code: string;
        title: string;
        process_title: string;
        status: string;
        evidence_note: string;
      }>;
    }>(`/api/gates/${encodeURIComponent(gateId)}/details`),
  signGateRole: (
    gateId: string,
    body: {
      rmf_role: string;
      status: string;
      comment?: string;
      decision_type?: string;
      outcome_code?: string;
    },
  ) =>
    req<{ id: string; gate_id: string; status: string; rmf_role: string; approver: string }>(
      `/api/gates/${encodeURIComponent(gateId)}/sign`,
      { method: "POST", body: JSON.stringify(body) },
    ),

  // Controls & Requirements
  listControls: (programId: string) =>
    req<Control[]>(`/api/programs/${encodeURIComponent(programId)}/controls`),
  getSctmWorkbook: (programId: string) =>
    req<SctmWorkbookResp>(`/api/programs/${encodeURIComponent(programId)}/sctm`),
  commitSctmChanges: (programId: string, changes: SctmCellEdit[]) =>
    req<{ applied: number; program_id: string }>(
      `/api/programs/${encodeURIComponent(programId)}/sctm/commit`,
      { method: "POST", body: JSON.stringify({ changes }) },
    ),
  getControlsSummary: (programId: string) =>
    req<ControlsSummary>(`/api/programs/${encodeURIComponent(programId)}/controls/summary`),
  getBaselineLayers: (programId: string) =>
    req<BaselineLayerRow[]>(`/api/programs/${encodeURIComponent(programId)}/baseline/layers`),
  applyBaselineLayers: (
    programId: string,
    body: { profile_ids: string[]; dry_run?: boolean; prune?: boolean },
  ) =>
    req<ApplyLayersResp>(`/api/programs/${encodeURIComponent(programId)}/baseline/layers`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  tailorControl: (
    programId: string,
    body: { code: string; action: "tailor_in" | "tailor_out" | "restore"; rationale?: string },
  ) =>
    req<Control>(`/api/programs/${encodeURIComponent(programId)}/controls/tailor`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  upsertParameterValue: (
    programId: string,
    paramId: string,
    body: { control_code: string; value_text: string },
  ) =>
    req<{ param_id: string; control_code: string; value_text: string; summary: string }>(
      `/api/programs/${encodeURIComponent(programId)}/parameters/${encodeURIComponent(paramId)}`,
      { method: "PUT", body: JSON.stringify(body) },
    ),
  updateControl: (id: string, body: Partial<Control>) =>
    req<Control>(`/api/controls/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  updateControlResponsibility: (
    id: string,
    body: { responsibility: string; provider_id?: string },
  ) =>
    req<Control>(`/api/controls/${encodeURIComponent(id)}/responsibility`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  upsertComponentImplementation: (
    controlId: string,
    body: { system_id: string; status: string; narrative: string; owner?: string },
  ) =>
    req<Record<string, unknown>>(`/api/controls/${encodeURIComponent(controlId)}/components`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  upsertObjectiveDetermination: (
    controlId: string,
    objId: string,
    body: {
      determination: string;
      examine_notes?: string;
      interview_notes?: string;
      test_notes?: string;
      assessment_id?: string;
    },
  ) =>
    req<Record<string, unknown>>(
      `/api/controls/${encodeURIComponent(controlId)}/objectives/${encodeURIComponent(objId)}`,
      { method: "PUT", body: JSON.stringify(body) },
    ),
  getTraceChain: (programId: string, code: string) =>
    req<TraceChain>(
      `/api/programs/${encodeURIComponent(programId)}/controls/${encodeURIComponent(code)}/trace`,
    ),

  listRequirements: (programId: string) =>
    req<Requirement[]>(`/api/programs/${encodeURIComponent(programId)}/requirements`),
  createRequirement: (programId: string, body: Partial<Requirement>) =>
    req<Requirement>(`/api/programs/${encodeURIComponent(programId)}/requirements`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateRequirement: (id: string, body: Partial<Requirement>) =>
    req<Requirement>(`/api/requirements/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteRequirement: (id: string) =>
    req<void>(`/api/requirements/${encodeURIComponent(id)}`, { method: "DELETE" }),
  bulkCreateRequirements: (
    programId: string,
    rows: Array<{
      code?: string;
      title: string;
      statement?: string;
      allocated_to?: string;
      control_codes?: string[];
      owner?: string;
      status?: string;
    }>,
  ) =>
    req<{ imported: number; codes: string[] }>(
      `/api/programs/${encodeURIComponent(programId)}/requirements/bulk`,
      { method: "POST", body: JSON.stringify({ rows }) },
    ),
  setRequirementObjectives: (
    reqId: string,
    mappings: Array<{ control_code: string; objective_id: string }>,
  ) =>
    req<Requirement>(`/api/requirements/${encodeURIComponent(reqId)}/objectives`, {
      method: "PUT",
      body: JSON.stringify({ mappings }),
    }),

  // Evidence & Files
  listEvidence: (programId: string) =>
    req<Evidence[]>(`/api/programs/${encodeURIComponent(programId)}/evidence`),
  createEvidence: (programId: string, body: Partial<Evidence>) =>
    req<Evidence>(`/api/programs/${encodeURIComponent(programId)}/evidence`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateEvidence: (id: string, body: Partial<Evidence>) =>
    req<Evidence>(`/api/evidence/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  reviewEvidence: (id: string, body: { status: string; note?: string }) =>
    req<Evidence>(`/api/evidence/${encodeURIComponent(id)}/review`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listEvidenceVersions: (id: string) =>
    req<
      Array<{
        id: string;
        evidence_id: string;
        version_num: number;
        file_name: string;
        file_path: string;
        file_size: number;
        sha256: string;
        uploaded_by: string;
        notes: string;
        created_at: string;
      }>
    >(`/api/evidence/${encodeURIComponent(id)}/versions`),
  addEvidenceVersion: (
    id: string,
    body: { file_id?: string; file_name: string; file_size?: number; notes?: string },
  ) =>
    req<Record<string, unknown>>(`/api/evidence/${encodeURIComponent(id)}/versions`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listEvidenceCitations: (id: string) =>
    req<
      Array<{
        id: string;
        evidence_id: string;
        control_code: string;
        objective_id: string;
        locator: string;
        excerpt: string;
      }>
    >(`/api/evidence/${encodeURIComponent(id)}/citations`),
  addEvidenceCitation: (
    id: string,
    body: { control_code: string; objective_id?: string; locator: string; excerpt?: string },
  ) =>
    req<Record<string, unknown>>(`/api/evidence/${encodeURIComponent(id)}/citations`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteEvidence: (id: string) =>
    req<void>(`/api/evidence/${encodeURIComponent(id)}`, { method: "DELETE" }),

  uploadFile: async (
    file: File,
    meta?: { kind?: string; entity_type?: string; entity_id?: string },
  ) => {
    const params = new URLSearchParams({
      name: file.name || "attachment.bin",
      kind: meta?.kind || "evidence",
    });
    if (meta?.entity_type) params.set("entity_type", meta.entity_type);
    if (meta?.entity_id) params.set("entity_id", meta.entity_id);
    const res = await fetch(`/api/files?${params.toString()}`, {
      method: "POST",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
        "X-Actor": activeActor,
      },
      body: file,
    });
    if (!res.ok) throw new Error(`Upload failed (${res.status})`);
    return (await res.json()) as FileMeta;
  },
  listFiles: () => req<FileMeta[]>("/api/files"),
  deleteFile: (id: string) => req<void>(`/api/files/${encodeURIComponent(id)}`, { method: "DELETE" }),
  fileUrl: (id: string, download = false) =>
    `/api/files/${encodeURIComponent(id)}${download ? "?download=1" : ""}`,
  exportStigCklUrl: (programId: string) =>
    `/api/programs/${encodeURIComponent(programId)}/stig/export.ckl`,
  exportPoamOscalUrl: (programId: string) =>
    `/api/programs/${encodeURIComponent(programId)}/poam/export/oscal`,
  exportSspUrl: (programId: string, fmt: "md" | "json" | "doc" | "html" = "md") =>
    `/api/programs/${encodeURIComponent(programId)}/ssp/export/${encodeURIComponent(fmt)}`,
  exportProgramCsvUrl: (programId: string, kind: "controls" | "sctm" | "poam" | "risks") =>
    `/api/programs/${encodeURIComponent(programId)}/export/${encodeURIComponent(kind)}`,
  exportWorkspaceUrl: () => "/api/export/workspace",

  // Assessments, Findings, STIG, Risks, POA&M
  listAssessments: (programId: string) =>
    req<Assessment[]>(`/api/programs/${encodeURIComponent(programId)}/assessments`),
  createAssessment: (
    programId: string,
    body: Partial<Assessment> & { system_ids?: string[] },
  ) =>
    req<Assessment>(`/api/programs/${encodeURIComponent(programId)}/assessments`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateAssessment: (
    id: string,
    body: Partial<Assessment> & { system_ids?: string[] },
  ) =>
    req<Assessment>(`/api/assessments/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  getAssessmentWorkspace: (id: string) =>
    req<{
      assessment_id: string;
      program_id: string;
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
    }>(`/api/assessments/${encodeURIComponent(id)}/workspace`),
  addAssessmentPlanControls: (id: string, body: { control_codes: string[]; methods?: string }) =>
    req<{ added: number }>(`/api/assessments/${encodeURIComponent(id)}/plan-controls`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  publishAssessmentSar: (id: string, body: { title?: string; summary?: string }) =>
    req<{ id: string; rev_number: number; title: string; findings_opened: number }>(
      `/api/assessments/${encodeURIComponent(id)}/publish-sar`,
      { method: "POST", body: JSON.stringify(body) },
    ),

  listFindings: (programId: string) =>
    req<Finding[]>(`/api/programs/${encodeURIComponent(programId)}/findings`),
  createFinding: (programId: string, body: Partial<Finding>) =>
    req<Finding>(`/api/programs/${encodeURIComponent(programId)}/findings`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateFinding: (id: string, body: Partial<Finding>) =>
    req<Finding>(`/api/findings/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteFinding: (id: string) =>
    req<void>(`/api/findings/${encodeURIComponent(id)}`, { method: "DELETE" }),
  promoteFinding: (
    id: string,
    body: { owner?: string; due_date?: string; create_risk?: boolean },
  ) =>
    req<{ finding: Finding; poam: PoamItem; risk: Risk | null }>(
      `/api/findings/${encodeURIComponent(id)}/promote`,
      { method: "POST", body: JSON.stringify(body) },
    ),

  listStig: (programId: string) =>
    req<StigRule[]>(`/api/programs/${encodeURIComponent(programId)}/stig`),
  updateStig: (id: string, body: Partial<StigRule>) =>
    req<StigRule>(`/api/stig/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  importStig: (
    programId: string,
    rules: Array<{
      rule_id: string;
      vuln_id?: string;
      severity?: string;
      title?: string;
      control_code?: string;
      status?: string;
      finding_details?: string;
    }>,
  ) =>
    req<StigRule[]>(`/api/programs/${encodeURIComponent(programId)}/stig/import`, {
      method: "POST",
      body: JSON.stringify({ rules }),
    }),
  importStigFile: (
    programId: string,
    body: {
      filename: string;
      content: string;
      system_id?: string;
      asset_code?: string;
      auto_open_findings?: boolean;
    },
  ) =>
    req<{
      checklist_id: string;
      total_rules: number;
      open_count: number;
      naf_count: number;
      findings_created: number;
    }>(`/api/programs/${encodeURIComponent(programId)}/stig/import-file`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  listStigChecklists: (programId: string) =>
    req<StigChecklistSummary[]>(
      `/api/programs/${encodeURIComponent(programId)}/stig/checklists`,
    ),

  listRisks: (programId: string) =>
    req<Risk[]>(`/api/programs/${encodeURIComponent(programId)}/risks`),
  createRisk: (programId: string, body: Partial<Risk>) =>
    req<Risk>(`/api/programs/${encodeURIComponent(programId)}/risks`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateRisk: (id: string, body: Partial<Risk>) =>
    req<Risk>(`/api/risks/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteRisk: (id: string) =>
    req<void>(`/api/risks/${encodeURIComponent(id)}`, { method: "DELETE" }),
  listRiskAcceptances: (riskId: string) =>
    req<
      Array<{
        id: string;
        step_role: string;
        actor: string;
        decision: string;
        rationale: string;
        expires_on: string;
        decided_at: string;
      }>
    >(`/api/risks/${encodeURIComponent(riskId)}/acceptances`),
  submitRiskAcceptance: (
    riskId: string,
    body: { step_role: string; decision: string; rationale?: string; expires_on?: string },
  ) =>
    req<Record<string, unknown>>(`/api/risks/${encodeURIComponent(riskId)}/accept`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  listPoam: (programId: string) =>
    req<PoamItem[]>(`/api/programs/${encodeURIComponent(programId)}/poam`),
  createPoam: (programId: string, body: Partial<PoamItem>) =>
    req<PoamItem>(`/api/programs/${encodeURIComponent(programId)}/poam`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updatePoam: (id: string, body: Partial<PoamItem>) =>
    req<PoamItem>(`/api/poam/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deletePoam: (id: string) =>
    req<void>(`/api/poam/${encodeURIComponent(id)}`, { method: "DELETE" }),
  listPoamMilestones: (poamId: string) =>
    req<{
      milestones: Array<{
        id: string;
        seq: number;
        title: string;
        due_date: string;
        status: string;
        owner: string;
        completed_at: string;
      }>;
      slips: Array<{
        id: string;
        previous_date: string;
        new_date: string;
        reason: string;
        changed_by: string;
        changed_at: string;
      }>;
    }>(`/api/poam/${encodeURIComponent(poamId)}/milestones`),
  addPoamMilestone: (poamId: string, body: { title: string; due_date?: string; owner?: string }) =>
    req<Record<string, unknown>>(`/api/poam/${encodeURIComponent(poamId)}/milestones`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updatePoamMilestone: (mid: string, status: string) =>
    req<void>(`/api/poam/milestones/${encodeURIComponent(mid)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  // SSP
  getSsp: (programId: string) =>
    req<SspBundleResp>(`/api/programs/${encodeURIComponent(programId)}/ssp`),
  updateSspSection: (id: string, body: { content: string; status?: string }) =>
    req<SspSection>(`/api/ssp/sections/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  createSspRevision: (
    programId: string,
    body: { title?: string; status?: string; summary?: string },
  ) =>
    req<SspRevision>(`/api/programs/${encodeURIComponent(programId)}/ssp/revisions`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  signSspRevision: (revId: string, role: "ISSM" | "AO") =>
    req<SspSignoff>(`/api/ssp/revisions/${encodeURIComponent(revId)}/sign`, {
      method: "POST",
      body: JSON.stringify({ role }),
    }),
  getSspRevisionSnapshot: (revId: string) =>
    req<{
      rev_number?: number;
      title?: string;
      sections?: Array<{ section_key: string; title: string; status: string; content: string }>;
      controls?: Array<{
        code: string;
        implementation_status: string;
        assessment_status: string;
        narrative: string;
      }>;
    }>(`/api/ssp/revisions/${encodeURIComponent(revId)}/snapshot`),
  createSspComment: (
    programId: string,
    body: { section_key: string; body: string; author_role?: string },
  ) =>
    req<SspComment>(`/api/programs/${encodeURIComponent(programId)}/ssp/comments`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  toggleSspComment: (commentId: string, resolved: boolean) =>
    req<void>(`/api/ssp/comments/${encodeURIComponent(commentId)}`, {
      method: "PATCH",
      body: JSON.stringify({ resolved }),
    }),
  draftSspNarrative: (programId: string, body: { section_key?: string; control_code?: string }) =>
    req<{ draft: string }>(`/api/programs/${encodeURIComponent(programId)}/ssp/draft-narrative`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  // Tasks, Comments, Users, Audit, Prefs, Reset
  listTasks: (filter?: string | { programId?: string; sourceType?: string; sourceId?: string }) => {
    const sp = new URLSearchParams();
    if (typeof filter === "string") {
      if (filter) sp.set("program_id", filter);
    } else if (filter) {
      if (filter.programId) sp.set("program_id", filter.programId);
      if (filter.sourceType) sp.set("source_type", filter.sourceType);
      if (filter.sourceId) sp.set("source_id", filter.sourceId);
    }
    const qs = sp.toString();
    return req<Task[]>(`/api/tasks${qs ? `?${qs}` : ""}`);
  },
  createTask: (body: Partial<Task>) =>
    req<Task>("/api/tasks", { method: "POST", body: JSON.stringify(body) }),
  updateTask: (id: string, body: Partial<Task>) =>
    req<Task>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteTask: (id: string) =>
    req<void>(`/api/tasks/${encodeURIComponent(id)}`, { method: "DELETE" }),

  listComments: (entityType: string, entityId: string) =>
    req<Comment[]>(
      `/api/comments?entity_type=${encodeURIComponent(entityType)}&entity_id=${encodeURIComponent(entityId)}`,
    ),
  createComment: (body: {
    entity_type: string;
    entity_id: string;
    program_id?: string;
    author_role?: string;
    visibility?: string;
    body: string;
  }) => req<Comment>("/api/comments", { method: "POST", body: JSON.stringify(body) }),
  deleteComment: (id: string) =>
    req<void>(`/api/comments/${encodeURIComponent(id)}`, { method: "DELETE" }),

  listUsers: () => req<User[]>("/api/users"),
  createUser: (body: {
    name: string;
    email: string;
    workspace_role?: string;
    title?: string;
    dod_8140_role?: string;
  }) => req<User>("/api/users", { method: "POST", body: JSON.stringify(body) }),
  updateUser: (id: string, body: Partial<User>) =>
    req<User>(`/api/users/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteUser: (id: string) =>
    req<void>(`/api/users/${encodeURIComponent(id)}`, { method: "DELETE" }),

  listProgramRoles: (programId: string) =>
    req<ProgramRole[]>(`/api/programs/${encodeURIComponent(programId)}/roles`),
  assignProgramRole: (programId: string, body: { user_name: string; rmf_role: string }) =>
    req<ProgramRole>(`/api/programs/${encodeURIComponent(programId)}/roles`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  removeProgramRole: (id: string) =>
    req<void>(`/api/program-roles/${encodeURIComponent(id)}`, { method: "DELETE" }),

  listAudit: (limit = 200) => req<AuditEvent[]>(`/api/audit?limit=${limit}`),
  getPref: <T = unknown>(key: string) =>
    req<{ key: string; value: T | null }>(`/api/prefs/${encodeURIComponent(key)}`),
  setPref: <T = unknown>(key: string, value: T) =>
    req<{ key: string; value: T }>(`/api/prefs/${encodeURIComponent(key)}`, {
      method: "PUT",
      body: JSON.stringify({ value }),
    }),
  resetWorkspace: () => req<void>("/api/reset", { method: "POST" }),

  // Review Queue & Workspace Catalog (Products, Components, Suppliers)
  listReviewQueue: () => req<ReviewQueueItem[]>("/api/review-queue"),

  listProducts: () => req<ProductRecord[]>("/api/products"),
  createProduct: (body: Partial<ProductRecord>) =>
    req<ProductRecord>("/api/products", { method: "POST", body: JSON.stringify(body) }),
  updateProduct: (id: string, body: Partial<ProductRecord>) =>
    req<ProductRecord>(`/api/products/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  listComponents: () => req<ComponentRecord[]>("/api/components"),
  createComponent: (body: Partial<ComponentRecord>) =>
    req<ComponentRecord>("/api/components", { method: "POST", body: JSON.stringify(body) }),
  updateComponent: (
    id: string,
    body: {
      action?: "offer" | "adopt" | "update";
      offered_version?: string;
      version?: string;
      status?: string;
      program_id?: string;
      description?: string;
    },
  ) =>
    req<ComponentRecord>(`/api/components/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  listSuppliers: () => req<SupplierRecord[]>("/api/suppliers"),
  createSupplier: (body: Partial<SupplierRecord>) =>
    req<SupplierRecord>("/api/suppliers", { method: "POST", body: JSON.stringify(body) }),
  updateSupplier: (id: string, body: Partial<SupplierRecord>) =>
    req<SupplierRecord>(`/api/suppliers/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  // Library: Frameworks, Integrations, Data Calls, Reports
  listFrameworks: () => req<FrameworkOverlay[]>("/api/frameworks"),
  createFramework: (body: Partial<FrameworkOverlay>) =>
    req<FrameworkOverlay>("/api/frameworks", { method: "POST", body: JSON.stringify(body) }),
  updateFramework: (id: string, body: Partial<FrameworkOverlay>) =>
    req<FrameworkOverlay>(`/api/frameworks/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  applyFramework: (id: string, programId: string) =>
    req<FrameworkOverlay>(`/api/frameworks/${encodeURIComponent(id)}/apply`, {
      method: "POST",
      body: JSON.stringify({ program_id: programId }),
    }),

  listIntegrations: () => req<IntegrationConnector[]>("/api/integrations"),
  updateIntegration: (id: string, body: Partial<IntegrationConnector>) =>
    req<IntegrationConnector>(`/api/integrations/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  syncIntegration: (id: string) =>
    req<IntegrationConnector>(`/api/integrations/${encodeURIComponent(id)}/sync`, {
      method: "POST",
    }),

  listDataCalls: () => req<DataCallRecord[]>("/api/data-calls"),
  createDataCall: (body: Partial<DataCallRecord>) =>
    req<DataCallRecord>("/api/data-calls", { method: "POST", body: JSON.stringify(body) }),
  updateDataCall: (id: string, body: Partial<DataCallRecord>) =>
    req<DataCallRecord>(`/api/data-calls/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  listReports: () => req<ReportRecord[]>("/api/reports"),
  createReport: (body: Partial<ReportRecord>) =>
    req<ReportRecord>("/api/reports", { method: "POST", body: JSON.stringify(body) }),
  generateReport: (id: string) =>
    req<ReportRecord>(`/api/reports/${encodeURIComponent(id)}/generate`, { method: "POST" }),

  // AI Agents
  getAiOverview: () => req<AiOverviewBundle>("/api/ai/overview"),
  updateAiAgent: (id: string, enabled: boolean) =>
    req<AiAgentRecord>(`/api/ai/agents/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    }),
  runAiAgent: (id: string, body: { program_id?: string; trigger_note?: string }) =>
    req<AiRunRecord>(`/api/ai/agents/${encodeURIComponent(id)}/run`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  decideAiDraft: (id: string, status: "Approved" | "Rejected" | "Pending") =>
    req<AiDraftRecord>(`/api/ai/drafts/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  // Settings: Deadlines, Notifications, Enclaves, Providers
  getDeadlines: () => req<DeadlinesConfig>("/api/settings/deadlines"),
  putDeadlines: (cfg: DeadlinesConfig) =>
    req<DeadlinesConfig>("/api/settings/deadlines", {
      method: "PUT",
      body: JSON.stringify(cfg),
    }),
  getNotifications: () => req<NotificationsConfig>("/api/settings/notifications"),
  putNotifications: (cfg: NotificationsConfig) =>
    req<NotificationsConfig>("/api/settings/notifications", {
      method: "PUT",
      body: JSON.stringify(cfg),
    }),

  listEnclaves: () => req<EnclaveRecord[]>("/api/enclaves"),
  createEnclave: (body: Partial<EnclaveRecord>) =>
    req<EnclaveRecord>("/api/enclaves", { method: "POST", body: JSON.stringify(body) }),
  updateEnclave: (id: string, body: Partial<EnclaveRecord>) =>
    req<EnclaveRecord>(`/api/enclaves/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteEnclave: (id: string) =>
    req<void>(`/api/enclaves/${encodeURIComponent(id)}`, { method: "DELETE" }),

  listProviders: () => req<CommonProviderRecord[]>("/api/providers"),
  createProvider: (body: Partial<CommonProviderRecord>) =>
    req<CommonProviderRecord>("/api/providers", { method: "POST", body: JSON.stringify(body) }),
  updateProvider: (id: string, body: Partial<CommonProviderRecord>) =>
    req<CommonProviderRecord>(`/api/providers/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteProvider: (id: string) =>
    req<void>(`/api/providers/${encodeURIComponent(id)}`, { method: "DELETE" }),

  // Program System Hub (Inventory, Interconnections, PPSM, ITCSC)
  getSystemHub: (programId: string) =>
    req<SystemHubBundle>(`/api/programs/${encodeURIComponent(programId)}/system-hub`),
  createInventoryAsset: (programId: string, body: Partial<InventoryAsset>) =>
    req<InventoryAsset>(`/api/programs/${encodeURIComponent(programId)}/inventory`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateInventoryAsset: (id: string, body: Partial<InventoryAsset>) =>
    req<InventoryAsset>(`/api/inventory/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteInventoryAsset: (id: string) =>
    req<void>(`/api/inventory/${encodeURIComponent(id)}`, { method: "DELETE" }),

  createInterconnection: (programId: string, body: Partial<Interconnection>) =>
    req<Interconnection>(`/api/programs/${encodeURIComponent(programId)}/interconnections`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateInterconnection: (id: string, body: Partial<Interconnection>) =>
    req<Interconnection>(`/api/interconnections/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteInterconnection: (id: string) =>
    req<void>(`/api/interconnections/${encodeURIComponent(id)}`, { method: "DELETE" }),

  createPpsm: (programId: string, body: Partial<PpsmEntry>) =>
    req<PpsmEntry>(`/api/programs/${encodeURIComponent(programId)}/ppsm`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updatePpsm: (id: string, body: Partial<PpsmEntry>) =>
    req<PpsmEntry>(`/api/ppsm/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deletePpsm: (id: string) =>
    req<void>(`/api/ppsm/${encodeURIComponent(id)}`, { method: "DELETE" }),

  updateItcsc: (id: string, body: Partial<ItcscField>) =>
    req<ItcscField>(`/api/itcsc/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  reviewBoundary: (programId: string) =>
    req<{ program_id: string; boundary_status: string; reviewed_by: string }>(
      `/api/programs/${encodeURIComponent(programId)}/boundary/review`,
      { method: "POST" },
    ),
  createSoftwareArtifact: (
    programId: string,
    body: {
      asset_id: string;
      system_id?: string;
      code?: string;
      name: string;
      artifact_kind?: string;
      version?: string;
      target_version?: string;
      supplier?: string;
    },
  ) =>
    req<LruSoftwareArtifact>(`/api/programs/${encodeURIComponent(programId)}/software`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateSoftwareArtifact: (
    id: string,
    body: Partial<{
      code: string;
      name: string;
      artifact_kind: string;
      version: string;
      target_version: string;
      sbom_status: string;
      supplier: string;
    }>,
  ) =>
    req<LruSoftwareArtifact>(`/api/software/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteSoftwareArtifact: (id: string) =>
    req<void>(`/api/software/${encodeURIComponent(id)}`, { method: "DELETE" }),
  addSbomPackage: (
    softwareId: string,
    body: {
      package_name: string;
      version: string;
      fixed_version?: string;
      purl?: string;
      license?: string;
      cve_id?: string;
      cve_severity?: string;
      cvss_score?: string;
      status?: string;
    },
  ) =>
    req<LruSoftwareArtifact>(`/api/software/${encodeURIComponent(softwareId)}/packages`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteSbomPackage: (id: string) =>
    req<void>(`/api/sbom-packages/${encodeURIComponent(id)}`, { method: "DELETE" }),
  generateSoftwareSbom: (softwareId: string) =>
    req<LruSoftwareArtifact>(`/api/software/${encodeURIComponent(softwareId)}/generate-sbom`, {
      method: "POST",
    }),
  promoteCveToFinding: (packageId: string) =>
    req<Finding>(`/api/sbom-packages/${encodeURIComponent(packageId)}/promote-finding`, {
      method: "POST",
    }),
  softwareSbomDownloadUrl: (softwareId: string) =>
    `/api/software/${encodeURIComponent(softwareId)}/sbom.cdx.json`,
  systemSbomDownloadUrl: (systemId: string) =>
    `/api/systems/${encodeURIComponent(systemId)}/sbom.cdx.json`,
  offerUpstream: (
    programId: string,
    body: { control_code: string; title: string; narrative: string },
  ) =>
    req<{ id: string; status: string }>(
      `/api/programs/${encodeURIComponent(programId)}/offer-upstream`,
      { method: "POST", body: JSON.stringify(body) },
    ),

  // Documents (Plans & Policies)
  getDocuments: (programId: string) =>
    req<DocumentsBundle>(`/api/programs/${encodeURIComponent(programId)}/documents`),
  createPlan: (programId: string, body: Partial<SecurityPlanRecord>) =>
    req<SecurityPlanRecord>(`/api/programs/${encodeURIComponent(programId)}/plans`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updatePlan: (id: string, body: Partial<SecurityPlanRecord>) =>
    req<SecurityPlanRecord>(`/api/plans/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deletePlan: (id: string) =>
    req<void>(`/api/plans/${encodeURIComponent(id)}`, { method: "DELETE" }),
  createPolicy: (programId: string, body: Partial<PolicyRecord>) =>
    req<PolicyRecord>(`/api/programs/${encodeURIComponent(programId)}/policies`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updatePolicy: (id: string, body: Partial<PolicyRecord>) =>
    req<PolicyRecord>(`/api/policies/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deletePolicy: (id: string) =>
    req<void>(`/api/policies/${encodeURIComponent(id)}`, { method: "DELETE" }),

  // ConMon, Cyber T&E, Threats, Authorization & SIA
  listConMon: (programId: string) =>
    req<ConMonCheck[]>(`/api/programs/${encodeURIComponent(programId)}/conmon`),
  createConMon: (programId: string, body: Partial<ConMonCheck>) =>
    req<ConMonCheck>(`/api/programs/${encodeURIComponent(programId)}/conmon`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateConMon: (id: string, body: { result?: string; record_run?: boolean }) =>
    req<ConMonCheck>(`/api/conmon/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  listConMonRuns: (programId: string) =>
    req<
      Array<{
        id: string;
        check_id: string;
        check_code: string;
        check_title: string;
        run_date: string;
        result: string;
        summary: string;
        recorded_by: string;
      }>
    >(`/api/programs/${encodeURIComponent(programId)}/conmon/runs`),

  listCyberTe: (programId: string) =>
    req<CyberTeCampaign[]>(`/api/programs/${encodeURIComponent(programId)}/cyber-te`),
  createCyberTe: (programId: string, body: Partial<CyberTeCampaign>) =>
    req<CyberTeCampaign>(`/api/programs/${encodeURIComponent(programId)}/cyber-te`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateCyberTe: (id: string, body: Partial<CyberTeCampaign>) =>
    req<CyberTeCampaign>(`/api/cyber-te/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  listThreats: (programId: string) =>
    req<ThreatTechnique[]>(`/api/programs/${encodeURIComponent(programId)}/threats`),
  createThreat: (programId: string, body: Partial<ThreatTechnique>) =>
    req<ThreatTechnique>(`/api/programs/${encodeURIComponent(programId)}/threats`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateThreat: (id: string, body: Partial<ThreatTechnique>) =>
    req<ThreatTechnique>(`/api/threats/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  getAuthorization: (programId: string) =>
    req<AuthorizationBundle>(`/api/programs/${encodeURIComponent(programId)}/authorization`),
  getAuthLedger: (programId: string) =>
    req<{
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
    }>(`/api/programs/${encodeURIComponent(programId)}/authorization/ledger`),
  createAuthCondition: (
    programId: string,
    body: { code?: string; description: string; poam_code?: string; due_date?: string },
  ) =>
    req<Record<string, unknown>>(
      `/api/programs/${encodeURIComponent(programId)}/authorization/conditions`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  updateAuthCondition: (id: string, status: string) =>
    req<void>(`/api/authorization/conditions/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  updateAuthorization: (programId: string, body: Partial<AuthorizationPackage>) =>
    req<AuthorizationPackage>(`/api/programs/${encodeURIComponent(programId)}/authorization`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  createShare: (programId: string, body: Partial<PackageShare>) =>
    req<PackageShare>(`/api/programs/${encodeURIComponent(programId)}/package-shares`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  deleteShare: (id: string) =>
    req<void>(`/api/package-shares/${encodeURIComponent(id)}`, { method: "DELETE" }),
  createChange: (programId: string, body: Partial<ChangeImpact>) =>
    req<ChangeImpact>(`/api/programs/${encodeURIComponent(programId)}/changes`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateChange: (id: string, body: Partial<ChangeImpact>) =>
    req<ChangeImpact>(`/api/changes/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  getRecordDetail: <T = Record<string, unknown>>(kind: string, id: string, programId?: string) => {
    const qs = programId ? `?program_id=${encodeURIComponent(programId)}` : "";
    return req<RecordDetailBundle<T>>(
      `/api/records/${encodeURIComponent(kind)}/${encodeURIComponent(id)}${qs}`,
    );
  },

  listReferenceControls: (params?: { family?: string; q?: string; baseline?: string }) => {
    const sp = new URLSearchParams();
    if (params?.family) sp.set("family", params.family);
    if (params?.q) sp.set("q", params.q);
    if (params?.baseline) sp.set("baseline", params.baseline);
    const qs = sp.toString();
    return req<RefControlSummary[]>(`/api/reference/controls${qs ? `?${qs}` : ""}`);
  },
  getReferenceControl: (code: string) =>
    req<RefControlDetail>(`/api/reference/controls/${encodeURIComponent(code)}`),
  listReferenceProfiles: () => req<RefProfile[]>("/api/reference/profiles"),
  listReferenceResiliency: () => req<RefResiliencyTechnique[]>("/api/reference/resiliency"),
  listReferenceSseOutcomes: () => req<RefSseOutcome[]>("/api/reference/sse-outcomes"),
  listReferenceCcis: (controlCode?: string) =>
    req<RefCci[]>(
      controlCode
        ? `/api/reference/ccis?control_code=${encodeURIComponent(controlCode)}`
        : "/api/reference/ccis",
    ),
  listReferenceAttackTechniques: (params?: { tactic?: string; controlCode?: string }) => {
    const sp = new URLSearchParams();
    if (params?.tactic) sp.set("tactic", params.tactic);
    if (params?.controlCode) sp.set("control_code", params.controlCode);
    const qs = sp.toString();
    return req<RefAttackTechnique[]>(`/api/reference/attack-techniques${qs ? `?${qs}` : ""}`);
  },

  searchFederatedEvidence: (params?: {
    q?: string;
    source?: string;
    artifactType?: string;
    controlCode?: string;
    programId?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params?.q) sp.set("q", params.q);
    if (params?.source) sp.set("source", params.source);
    if (params?.artifactType) sp.set("artifact_type", params.artifactType);
    if (params?.controlCode) sp.set("control_code", params.controlCode);
    if (params?.programId) sp.set("program_id", params.programId);
    const qs = sp.toString();
    return req<FederatedSearchResponse>(`/api/federated-evidence/search${qs ? `?${qs}` : ""}`);
  },
  getFederatedArtifact: (id: string) =>
    req<FederatedArtifact>(`/api/federated-evidence/${encodeURIComponent(id)}`),
  pullFederatedEvidence: (
    programId: string,
    items: Array<{
      federated_id: string;
      control_codes: string[];
      objective_ids?: string[];
      requirement_code?: string;
      also_create_requirement?: boolean;
      citation_locator?: string;
      citation_excerpt?: string;
    }>,
  ) =>
    req<{ pulled_count: number; evidence_ids: string[]; requirement_ids: string[] }>(
      `/api/programs/${encodeURIComponent(programId)}/federated-evidence/pull`,
      { method: "POST", body: JSON.stringify({ items }) },
    ),

  // Product Library, Component Extraction, Program Adoptions & Setup Wizard
  listProductCatalog: () => req<ProductCatalogEntry[]>("/api/products/catalog"),
  getProductWorkbench: (id: string) =>
    req<ProductWorkbenchResp>(`/api/products/${encodeURIComponent(id)}/workbench`),
  createProductElement: (
    productId: string,
    body: {
      code: string;
      name: string;
      kind?: string;
      claimed_controls?: string[];
      description?: string;
    },
  ) =>
    req<ProductElementRecord>(`/api/products/${encodeURIComponent(productId)}/elements`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  extractProductElement: (
    productId: string,
    elementId: string,
    body?: { version?: string; code?: string },
  ) =>
    req<ComponentRecord>(
      `/api/products/${encodeURIComponent(productId)}/elements/${encodeURIComponent(elementId)}/extract`,
      { method: "POST", body: JSON.stringify(body || {}) },
    ),
  upsertProductAssessment: (
    productId: string,
    body: {
      control_code: string;
      element_id?: string;
      determination: string;
      rationale?: string;
      evidence_summary?: string;
    },
  ) =>
    req<ProductWorkbenchResp>(`/api/products/${encodeURIComponent(productId)}/assessments`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  publishProductAssessment: (productId: string) =>
    req<ProductWorkbenchResp>(
      `/api/products/${encodeURIComponent(productId)}/assessments/publish`,
      { method: "POST" },
    ),
  getComponentWorkbench: (id: string) =>
    req<ComponentWorkbenchResp>(`/api/components/${encodeURIComponent(id)}/workbench`),
  getProgramAdoptions: (programId: string) =>
    req<ProgramAdoptionsResp>(`/api/programs/${encodeURIComponent(programId)}/adoptions`),
  adoptIntoProgram: (
    programId: string,
    body: {
      source_kind: "product" | "component";
      source_id: string;
      delta_status?: string;
      modified_note?: string;
    },
  ) =>
    req<ProgramAdoptionsResp>(`/api/programs/${encodeURIComponent(programId)}/adopt`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  updateProgramAdoption: (
    programId: string,
    adoptionId: string,
    body: { delta_status: string; modified_note?: string },
  ) =>
    req<ProgramAdoptionsResp>(
      `/api/programs/${encodeURIComponent(programId)}/adoptions/${encodeURIComponent(adoptionId)}`,
      { method: "PATCH", body: JSON.stringify(body) },
    ),
  createProgramWizard: (body: {
    code: string;
    name: string;
    host?: string;
    acq_phase?: string;
    business_line?: string;
    sponsor?: string;
    start_date?: string;
    target_date?: string;
    confidentiality?: string;
    integrity?: string;
    availability?: string;
    owner?: string;
    description?: string;
    profile_ids: string[];
    tailoring?: Array<{
      code: string;
      act: "add" | "remove";
      why?: string;
    }>;
    systems?: Array<{
      code: string;
      name: string;
      kind?: string;
      owner?: string;
      rationale?: string;
      elements?: Array<{
        code: string;
        name: string;
        kind?: string;
        from?: string;
        state?: "kept" | "modified" | "removed";
        modified_kinds?: string[];
        why?: string;
        claimed_controls?: string[];
      }>;
    }>;
    roles?: {
      ao?: string;
      issm?: string;
      isso?: string;
      owner?: string;
      lead?: string;
      assessors?: string[];
    };
    adoptions?: Array<{
      source_kind: "product" | "component";
      source_id: string;
      delta_status?: string;
      modified_note?: string;
    }>;
    customer_requirements?: Array<{
      title: string;
      statement?: string;
      allocated_to?: string;
      control_codes?: string[];
    }>;
  }) =>
    req<ProgramWizardResp>("/api/programs/wizard", {
      method: "POST",
      body: JSON.stringify(body),
    }),
};
