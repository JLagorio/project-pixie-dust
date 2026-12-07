export interface User {
  id: string;
  name: string;
  email: string;
  workspace_role: string;
  title: string;
  dod_8140_role: string;
  qualified: boolean;
  created_at: string;
}

export interface Program {
  id: string;
  code: string;
  name: string;
  host: string;
  acq_phase: string;
  rmf_step: string;
  confidentiality: string;
  integrity: string;
  availability: string;
  owner: string;
  status: string;
  description: string;
  archived: boolean;
  created_at: string;
  updated_at: string;
  business_line?: string;
  sponsor?: string;
  start_date?: string;
  target_date?: string;
}

export interface ProgramRole {
  id: string;
  program_id: string;
  user_name: string;
  rmf_role: string;
  assigned_at: string;
}

export interface SystemRecord {
  id: string;
  program_id: string;
  code: string;
  name: string;
  kind: string;
  baseline_name: string;
  owner: string;
  status: string;
  description: string;
  created_at: string;
  boundary_status?: string;
  parent_system_id?: string;
  product_id?: string;
  assessment_status?: string;
}

export interface SbomPackage {
  id: string;
  software_id: string;
  program_id: string;
  purl: string;
  package_name: string;
  version: string;
  fixed_version: string;
  license: string;
  cve_id: string;
  cve_severity: string;
  cvss_score: string;
  finding_id: string;
  status: string;
}

export interface LruSoftwareArtifact {
  id: string;
  program_id: string;
  system_id: string;
  asset_id: string;
  code: string;
  name: string;
  artifact_kind: string;
  version: string;
  target_version: string;
  component_id: string;
  sha256: string;
  sbom_format: string;
  sbom_status: string;
  sbom_generated_at: string;
  supplier: string;
  updated_at: string;
  packages: SbomPackage[];
}

export interface AssessmentSystemScope {
  system_id: string;
  system_code: string;
  system_name: string;
  status: string;
  controls_assessed: number;
  controls_satisfied: number;
  open_findings: number;
}

export interface SystemBoundaryRollup {
  system_id: string;
  code: string;
  name: string;
  kind: string;
  owner: string;
  status: string;
  boundary_status: string;
  assessment_status: string;
  product_id: string;
  product_code: string;
  product_name: string;
  subsystem_count: number;
  lru_count: number;
  software_count: number;
  sbom_verified_count: number;
  cve_open_count: number;
  open_findings_count: number;
  stig_open_count: number;
  controls_total: number;
  controls_satisfied: number;
  active_assessments: string[];
}

export interface Control {
  id: string;
  program_id: string;
  code: string;
  title: string;
  family: string;
  baseline_status: string;
  implementation_status: string;
  assessment_status: string;
  responsibility: string;
  owner: string;
  narrative: string;
  parameter_values: string;
  updated_at: string;
}

export interface Requirement {
  id: string;
  program_id: string;
  code: string;
  title: string;
  statement: string;
  allocated_to: string;
  control_codes: string[];
  owner: string;
  status: string;
  created_at: string;
  origin?: string;
}

export interface Evidence {
  id: string;
  program_id: string;
  code: string;
  title: string;
  kind: string;
  requirement_code: string;
  control_code: string;
  owner: string;
  status: string;
  file_id: string | null;
  file_name: string;
  collected_at: string;
  renew_by: string;
  review_note: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  source_system?: string;
  external_id?: string;
  external_url?: string;
  content_preview?: string;
  diagram_spec_json?: string;
}

export interface FileMeta {
  id: string;
  name: string;
  mime: string;
  size: number;
  kind: string;
  entity_type: string | null;
  entity_id: string | null;
  uploaded_by: string;
  uploaded_at: string;
  url: string;
}

export interface Assessment {
  id: string;
  program_id: string;
  title: string;
  kind: string;
  lead_assessor: string;
  status: string;
  window_start: string;
  window_end: string;
  summary: string;
  created_at: string;
  target_systems?: AssessmentSystemScope[];
}

export interface Finding {
  id: string;
  program_id: string;
  assessment_id: string | null;
  system_id?: string | null;
  title: string;
  kind: string;
  severity: string;
  control_code: string;
  asset: string;
  status: string;
  owner: string;
  due_date: string;
  description: string;
  created_at: string;
  deactivated_reason?: string;
  reactivate_on?: string;
}

export interface StigChecklistSummary {
  id: string;
  asset_code: string;
  title: string;
  version: string;
  imported_by: string;
  imported_at: string;
  total_rules: number;
  open_count: number;
  naf_count: number;
}

export interface StigRule {
  id: string;
  program_id: string;
  system_id: string;
  rule_id: string;
  vuln_id: string;
  severity: string;
  title: string;
  control_code: string;
  status: string;
  finding_details: string;
  comments: string;
  updated_at: string;
}

export interface Risk {
  id: string;
  program_id: string;
  title: string;
  severity: string;
  likelihood: string;
  impact: string;
  status: string;
  owner: string;
  control_code: string;
  finding_id: string | null;
  poam_id: string | null;
  due_date: string;
  ao_decision: string | null;
  rationale: string;
  created_at: string;
  response?: string;
  accepted_until?: string;
}

export interface PoamItem {
  id: string;
  program_id: string;
  code: string;
  title: string;
  control_code: string;
  finding_id: string | null;
  severity: string;
  status: string;
  owner: string;
  due_date: string;
  milestones: string;
  resources: string;
  created_at: string;
}

export interface LifecycleGate {
  id: string;
  program_id: string;
  seq: number;
  code: string;
  name: string;
  phase: string;
  status: string;
  owner: string;
  due_date: string;
  decided_by: string | null;
  decided_at: string | null;
  decision_type: string | null;
  conditions: string;
  criteria_json: string;
}

export interface SspSection {
  id: string;
  program_id: string;
  section_key: string;
  title: string;
  content: string;
  status: string;
  updated_by: string;
  updated_at: string;
}

export interface SspRevision {
  id: string;
  program_id: string;
  rev_number: number;
  title: string;
  status: string;
  created_by: string;
  summary: string;
  created_at: string;
}

export interface Task {
  id: string;
  program_id: string;
  title: string;
  kind: string;
  status: string;
  priority: string;
  owner: string;
  due_date: string;
  source_type: string | null;
  source_id: string | null;
  notes: string;
  created_at: string;
}

export interface Comment {
  id: string;
  entity_type: string;
  entity_id: string;
  author: string;
  author_role: string;
  visibility: string;
  body: string;
  created_at: string;
}

export interface AuditEvent {
  id: number;
  actor: string;
  action: string;
  entity_type: string;
  entity_id: string;
  program_id: string | null;
  summary: string;
  created_at: string;
}

export interface ControlPosture {
  total: number;
  satisfied: number;
  partial: number;
  other_than_satisfied: number;
  not_assessed: number;
  no_evidence: number;
  no_requirement: number;
  implemented: number;
}

export interface ProgramAdoptedProduct {
  code: string;
  name: string;
  business_line: string;
}

export interface ProgramSummaryRow {
  program: Program;
  posture: ControlPosture;
  open_findings: number;
  open_poam: number;
  open_risks: number;
  systems_count: number;
  next_gate: LifecycleGate | null;
  adopted_products?: ProgramAdoptedProduct[];
}

export interface ProgramOverview {
  program: Program;
  posture: ControlPosture;
  systems: SystemRecord[];
  system_rollups?: SystemBoundaryRollup[];
  next_gate: LifecycleGate | null;
  open_findings: number;
  open_poam: number;
  open_risks: number;
  pending_evidence: number;
  requirements_count: number;
  stig_open: number;
  recent_activity: AuditEvent[];
}

export interface DashboardData {
  programs: ProgramSummaryRow[];
  my_tasks: Task[];
  pending_evidence: Evidence[];
  critical_findings: Finding[];
  upcoming_gates: LifecycleGate[];
  recent_activity: AuditEvent[];
}

export interface TraceChain {
  control: Control;
  requirements: Requirement[];
  evidence: Evidence[];
  findings: Finding[];
  poam_items: PoamItem[];
  risks: Risk[];
  stig_rules: StigRule[];
}

export interface SearchResult {
  kind: string;
  id: string;
  title: string;
  subtitle: string;
  route: string;
  status: string | null;
  program_id?: string | null;
  program_code?: string | null;
}

export interface WorkspaceHealth {
  ok: boolean;
  db: string;
  programs_count: number;
  controls_count: number;
  evidence_count: number;
  files_count: number;
  audit_count: number;
}

// ---------- Extended Workspace Types ----------

export interface ProductRecord {
  id: string;
  code: string;
  name: string;
  business_line: string;
  owner: string;
  status: string;
  compliance_pct: number;
  description: string;
  updated_at: string;
}

export interface ComponentRecord {
  id: string;
  code: string;
  name: string;
  kind: string;
  version: string;
  offered_version: string;
  owner: string;
  status: string;
  adopted_programs: string[];
  description: string;
  updated_at: string;
}

export interface SupplierRecord {
  id: string;
  code: string;
  name: string;
  cmmc_level: string;
  nist_171_score: number;
  scrm_status: string;
  risk_level: string;
  contact: string;
  notes: string;
  updated_at: string;
}

export interface FrameworkOverlay {
  id: string;
  code: string;
  name: string;
  kind: string;
  control_count: number;
  status: string;
  applied_programs: string[];
  description: string;
  updated_at: string;
}

export interface IntegrationConnector {
  id: string;
  code: string;
  name: string;
  category: string;
  status: string;
  endpoint: string;
  last_sync: string;
  synced_items: number;
  config_note: string;
  updated_at: string;
}

export interface DataCallQuestion {
  id: string;
  question: string;
  answer: string;
  status: string;
}

export interface DataCallRecord {
  id: string;
  code: string;
  requester: string;
  title: string;
  due_date: string;
  status: string;
  owner: string;
  questions_json: string;
  updated_at: string;
}

export interface ReportRecord {
  id: string;
  code: string;
  title: string;
  kind: string;
  format: string;
  schedule: string;
  last_generated: string;
  generated_by: string;
  program_id: string;
}

export interface AiAgentRecord {
  id: string;
  code: string;
  name: string;
  capability: string;
  enabled: boolean;
  model_name: string;
  last_run_at: string;
  runs_count: number;
  description: string;
}

export interface AiRunRecord {
  id: string;
  agent_id: string;
  program_id: string;
  trigger_note: string;
  status: string;
  items_drafted: number;
  started_at: string;
  finished_at: string;
}

export interface AiDraftRecord {
  id: string;
  agent_id: string;
  program_id: string;
  target_type: string;
  target_code: string;
  title: string;
  proposed_text: string;
  previous_text?: string;
  rationale: string;
  status: string;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
}

export interface AiOverviewBundle {
  agents: AiAgentRecord[];
  runs: AiRunRecord[];
  drafts: AiDraftRecord[];
}

export interface EnclaveRecord {
  id: string;
  code: string;
  name: string;
  classification: string;
  marking_banner: string;
  impact_level: string;
  host_env: string;
  status: string;
  updated_at: string;
}

export interface CommonProviderRecord {
  id: string;
  code: string;
  name: string;
  provider_type: string;
  inherited_controls: string[];
  status: string;
  ato_expires: string;
  owner: string;
  notes: string;
  updated_at: string;
}

export interface DeadlinesConfig {
  critical_days: number;
  high_days: number;
  moderate_days: number;
  low_days: number;
  evidence_renewal_days: number;
  ato_lead_days: number;
}

export interface NotificationsConfig {
  digest_frequency: string;
  review_alerts: boolean;
  sla_warnings: boolean;
  sia_alerts: boolean;
  ai_approval_alerts: boolean;
  channel_email: string;
}

export interface ReviewQueueItem {
  id: string;
  kind: string;
  program_id: string;
  program_code: string;
  title: string;
  subtitle: string;
  owner: string;
  status: string;
  due_date: string;
  target_route: string;
  source_id: string;
}

// ---------- Extended Program Types ----------

export interface InventoryAsset {
  id: string;
  program_id: string;
  code: string;
  name: string;
  asset_type: string;
  vendor: string;
  version: string;
  enclave: string;
  sbom_status: string;
  owner: string;
  status: string;
  updated_at: string;
  system_id?: string;
  sha256?: string;
}

export interface Interconnection {
  id: string;
  program_id: string;
  code: string;
  partner_system: string;
  agreement_type: string;
  direction: string;
  classification: string;
  status: string;
  expires_on: string;
  owner: string;
  notes: string;
  updated_at: string;
}

export interface PpsmEntry {
  id: string;
  program_id: string;
  port: string;
  protocol: string;
  service_name: string;
  direction: string;
  source_zone: string;
  dest_zone: string;
  justification: string;
  status: string;
  updated_at: string;
  cal_level?: string;
}

export interface ItcscField {
  id: string;
  program_id: string;
  section_key: string;
  label: string;
  value: string;
  status: string;
  updated_at: string;
}

export interface SystemHubBundle {
  systems: SystemRecord[];
  assets: InventoryAsset[];
  interconnections: Interconnection[];
  ppsm: PpsmEntry[];
  itcsc: ItcscField[];
  providers: CommonProviderRecord[];
  software_artifacts?: LruSoftwareArtifact[];
  system_rollups?: SystemBoundaryRollup[];
}

export interface SecurityPlanRecord {
  id: string;
  program_id: string;
  code: string;
  title: string;
  plan_type: string;
  version: string;
  status: string;
  owner: string;
  review_due: string;
  content: string;
  updated_at: string;
}

export interface PolicyRecord {
  id: string;
  program_id: string;
  code: string;
  title: string;
  category: string;
  mapped_controls: string[];
  status: string;
  owner: string;
  next_review: string;
  summary: string;
  updated_at: string;
}

export interface DocumentsBundle {
  plans: SecurityPlanRecord[];
  policies: PolicyRecord[];
}

export interface ConMonCheck {
  id: string;
  program_id: string;
  code: string;
  title: string;
  frequency: string;
  control_code: string;
  automation_source: string;
  last_run: string;
  next_due: string;
  result: string;
  owner: string;
}

export interface CyberTeCampaign {
  id: string;
  program_id: string;
  code: string;
  phase: string;
  title: string;
  event_type: string;
  status: string;
  lead: string;
  window: string;
  findings_count: number;
  summary: string;
}

export interface ThreatTechnique {
  id: string;
  program_id: string;
  mitre_id: string;
  tactic: string;
  name: string;
  likelihood: string;
  impact: string;
  mapped_controls: string[];
  mitigation_status: string;
  notes: string;
}

export interface AuthorizationPackage {
  id: string;
  program_id: string;
  decision_type: string;
  decision_status: string;
  ao_name: string;
  sca_recommendation: string;
  issued_on: string;
  expires_on: string;
  conditions: string;
  readiness_pct: number;
  updated_at: string;
}

export interface PackageShare {
  id: string;
  program_id: string;
  recipient_org: string;
  recipient_email: string;
  access_scope: string;
  expires_on: string;
  status: string;
  created_by: string;
  created_at: string;
}

export interface ChangeImpact {
  id: string;
  program_id: string;
  code: string;
  title: string;
  change_type: string;
  impact_level: string;
  affected_controls: string[];
  sia_status: string;
  analyst: string;
  decision_note: string;
  reported_at: string;
  updated_at: string;
}

export interface AuthorizationChecklistItem {
  key: string;
  label: string;
  ready: boolean;
  detail: string;
}

export interface AuthorizationBundle {
  package: AuthorizationPackage;
  shares: PackageShare[];
  changes: ChangeImpact[];
  checklist: AuthorizationChecklistItem[];
}

export interface ControlRefDetails {
  code: string;
  family: string;
  title: string;
  is_enhancement: boolean;
  parent_code: string;
  statement: string;
  guidance: string;
  implementation_level: string;
  withdrawn: boolean;
  examine_objects: string;
  interview_objects: string;
  test_objects: string;
}

export interface ControlParamItem {
  param_id: string;
  label: string;
  guidelines: string;
  select_choices: string[];
  select_how_many: string;
  value_text: string;
  updated_by: string;
}

export interface ControlObjectiveItem {
  part_id: string;
  label: string;
  prose: string;
  methods: string;
  determination: string;
  examine_notes: string;
  interview_notes: string;
  test_notes: string;
  assessed_by: string;
  assessed_at: string;
}

export interface ComponentImplItem {
  id: string;
  system_id: string;
  system_code: string;
  system_name: string;
  status: string;
  narrative: string;
  owner: string;
  updated_at: string;
}

export interface ControlProviderInfo {
  id: string;
  code: string;
  name: string;
  provider_type: string;
  status: string;
  ato_expires: string;
  owner: string;
}

export interface ControlExtras {
  ref_control: ControlRefDetails | null;
  parameters: ControlParamItem[];
  objectives: ControlObjectiveItem[];
  component_implementations: ComponentImplItem[];
  ccis: Array<{ cci_id: string; definition: string; cci_type: string }>;
  resiliency_links: Array<{
    technique_code: string;
    technique_title: string;
    approach_code: string;
    approach_title: string;
    relation: string;
  }>;
  provider_id: string;
  provider: ControlProviderInfo | null;
  tailoring_rationale: string;
}

export interface ControlsSummary {
  program_id: string;
  total: number;
  in_baseline: number;
  tailored_in: number;
  tailored_out: number;
  implemented: number;
  partially_implemented: number;
  planned: number;
  not_applicable: number;
  satisfied: number;
  partially_satisfied: number;
  other_than_satisfied: number;
  not_assessed: number;
  families: Array<{ family: string; total: number; implemented: number; satisfied: number }>;
  baseline_layers: BaselineLayerRow[];
  component_coverage: Array<{
    system_id: string;
    system_code: string;
    system_name: string;
    family: string;
    count: number;
    implemented: number;
  }>;
}

export interface BaselineLayerRow {
  id: string;
  profile_id: string;
  name: string;
  kind: string;
  description: string;
  layer_order: number;
  control_count: number;
  applied_by: string;
  applied_at: string;
}

export interface ApplyLayersResp {
  dry_run: boolean;
  added: string[];
  removed: string[];
  unchanged_count: number;
  total_target: number;
  layers: BaselineLayerRow[];
}

export interface SspSignoff {
  revision_id: string;
  issm_signed_by: string;
  issm_signed_at: string;
  ao_signed_by: string;
  ao_signed_at: string;
}

export interface SspComment {
  id: string;
  program_id: string;
  section_key: string;
  author: string;
  author_role: string;
  body: string;
  resolved: boolean;
  created_at: string;
}

export interface SspBundleResp {
  sections: SspSection[];
  revisions: SspRevision[];
  signoffs: SspSignoff[];
  comments: SspComment[];
  live_data: {
    program: Program;
    posture: ControlPosture;
    roles: Array<{ user_name: string; rmf_role: string }>;
    systems: Array<{
      id: string;
      code: string;
      name: string;
      kind: string;
      status: string;
      owner: string;
    }>;
    interconnections: Array<{
      code: string;
      partner_system: string;
      agreement_type: string;
      direction: string;
      classification: string;
      status: string;
    }>;
    ppsm: Array<{
      port: string;
      protocol: string;
      service: string;
      boundary: string;
      approval_status: string;
      cal_level: string;
    }>;
    conmon: Array<{
      code: string;
      title: string;
      frequency: string;
      control_code: string;
      result: string;
      next_due: string;
    }>;
    policies: Array<{
      code: string;
      title: string;
      category: string;
      status: string;
      next_review: string;
    }>;
    controls: Control[];
  };
  readiness: {
    overall_pct: number;
    sections_ready: number;
    sections_total: number;
    narratives_complete: number;
    controls_total: number;
    unresolved_comments: number;
  };
}

export interface SctmControlRow extends Control {
  req_count: number;
  ev_count: number;
  finding_count: number;
  poam_count: number;
  stig_open_count: number;
  systems: string;
  req_codes: string;
  ev_codes: string;
}

export interface SctmWorkbookResp {
  program_id: string;
  program_code: string;
  program_name: string;
  controls: SctmControlRow[];
  requirements: Requirement[];
  evidence: Evidence[];
  findings: Finding[];
  risks: Risk[];
}

export interface SctmCellEdit {
  sheet: string;
  row_id: string;
  column: string;
  old_value: string;
  new_value: string;
}

export interface RecordDetailBundle<T = Record<string, unknown>> {
  kind: string;
  program_id?: string | null;
  program_code?: string | null;
  record: T;
  controls: Control[];
  requirements: Requirement[];
  evidence: Evidence[];
  findings: Finding[];
  poam_items: PoamItem[];
  risks: Risk[];
  stig_rules: StigRule[];
  assessments: Assessment[];
  threats: ThreatTechnique[];
  systems: SystemRecord[];
  inventory_assets: InventoryAsset[];
  audit_events: AuditEvent[];
  tasks?: Task[];
  comments?: Comment[];
  control_extras?: ControlExtras;
  program_extras?: {
    adoptions?: Array<{
      id: string;
      source_kind: string;
      source_id: string;
      source_code: string;
      source_name: string;
      delta_status: string;
    }>;
  };
  system_extras?: {
    software_artifacts?: LruSoftwareArtifact[];
    parent_system?: SystemRecord | null;
    product?: ProductRecord | null;
  };
}

export interface RefControlSummary {
  code: string;
  family: string;
  title: string;
  is_enhancement: boolean;
  parent_code: string;
  implementation_level: string;
  withdrawn: boolean;
}

export interface RefParameter {
  param_id: string;
  control_code: string;
  label: string;
  guidelines: string;
  select_choices: string[];
  select_how_many: string;
}

export interface RefObjective {
  part_id: string;
  control_code: string;
  label: string;
  prose: string;
  methods: string;
}

export interface RefCci {
  cci_id: string;
  definition: string;
  cci_type: string;
  control_code: string;
}

export interface RefResiliencyLink {
  control_code: string;
  technique_code: string;
  approach_code: string;
  approach_title: string;
  relation: string;
}

export interface RefControlDetail extends RefControlSummary {
  statement: string;
  guidance: string;
  examine_objects: string;
  interview_objects: string;
  test_objects: string;
  parameters: RefParameter[];
  objectives: RefObjective[];
  ccis: RefCci[];
  resiliency_links: RefResiliencyLink[];
}

export interface RefProfile {
  id: string;
  name: string;
  kind: string;
  description: string;
  control_count: number;
  control_codes: string[];
}

export interface RefResiliencyTechnique {
  code: string;
  title: string;
  prose: string;
  ordinal: number;
  links: RefResiliencyLink[];
}

export interface RefSseOutcome {
  code: string;
  process_code: string;
  process_title: string;
  process_group: string;
  title: string;
  ordinal: number;
}

export interface RefAttackTechnique {
  technique_id: string;
  name: string;
  tactic: string;
  description: string;
  mapped_controls: string[];
}

export interface FederatedAiHighlight {
  locator: string;
  excerpt: string;
}

export interface FederatedArtifact {
  id: string;
  source_system: string;
  external_id: string;
  title: string;
  artifact_type: string;
  project_space: string;
  author: string;
  external_url: string;
  last_modified: string;
  classification: string;
  version_label: string;
  sha256: string;
  summary: string;
  content_markdown: string;
  diagram_spec_json: string;
  suggested_controls: string[];
  suggested_objectives: string[];
  ai_highlights: FederatedAiHighlight[];
  ai_score: number;
  pulled_evidence_id: string | null;
  pulled_code: string | null;
}

export interface FederatedAiSynthesis {
  headline: string;
  summary: string;
  recommended_ids: string[];
  covered_controls: string[];
  suggested_objectives: string[];
}

export interface FederatedSearchResponse {
  total_indexed: number;
  matched: number;
  source_counts: Record<string, number>;
  ai_synthesis: FederatedAiSynthesis;
  items: FederatedArtifact[];
}

export interface PullFederatedItem {
  federated_id: string;
  control_codes: string[];
  objective_ids?: string[];
  requirement_code?: string;
  also_create_requirement?: boolean;
  citation_locator?: string;
  citation_excerpt?: string;
}

export interface ProductElementRecord {
  id: string;
  product_id: string;
  code: string;
  name: string;
  kind: string;
  parent_code: string;
  configs: string[];
  library_pin: string;
  library_pin_version: number;
  claimed_controls: string[];
  extracted_component_id: string;
  description: string;
  created_at: string;
  boundary_status?: string;
}

export interface ProductAssessmentRecord {
  id: string;
  product_id: string;
  element_id: string;
  control_code: string;
  control_title: string;
  determination: string;
  rationale: string;
  evidence_summary: string;
  assessed_by: string;
  assessed_at: string;
  published: boolean;
}

export interface AdoptingProgramSummary {
  program_id: string;
  program_code: string;
  program_name: string;
  delta_status: string;
  claimed_count: number;
  adopted_at: string;
}

export interface ProductCatalogEntry {
  product: ProductRecord;
  version: number;
  published_on: string;
  configs: [string, string][];
  used_configs: Record<string, [string, string]>;
  elements: ProductElementRecord[];
  assessed_count: number;
  satisfied_count: number;
  published: boolean;
  claimed_controls: string[];
  adopting_program_count: number;
}

export interface ProductWorkbenchResp {
  product: ProductRecord;
  version: number;
  published_on: string;
  configs: [string, string][];
  elements: ProductElementRecord[];
  assessments: ProductAssessmentRecord[];
  extracted_components: ComponentRecord[];
  adopting_programs: AdoptingProgramSummary[];
  published: boolean;
}

export interface ComponentClaimDetail {
  control_code: string;
  control_title: string;
  determination: string;
  rationale: string;
}

export interface ComponentWorkbenchResp {
  component: ComponentRecord;
  source_product: ProductRecord | null;
  claims: ComponentClaimDetail[];
  adopting_programs: AdoptingProgramSummary[];
}

export interface ProgramAdoptionRecord {
  id: string;
  program_id: string;
  source_kind: string;
  source_id: string;
  source_code: string;
  source_name: string;
  version: string;
  delta_status: string;
  modified_note: string;
  claimed_controls: string[];
  adopted_at: string;
}

export interface ProgramReuseSummary {
  total_controls: number;
  inherited_count: number;
  modified_count: number;
  program_only_count: number;
  reuse_pct: number;
  inherited_controls: string[];
  modified_controls: string[];
}

export interface ProgramAdoptionsResp {
  adoptions: ProgramAdoptionRecord[];
  summary: ProgramReuseSummary;
}

export interface ProgramWizardResp {
  program: Program;
  controls_total: number;
  controls_inherited: number;
  controls_delta: number;
  requirements_created: number;
}
