use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct User {
    pub id: String,
    pub name: String,
    pub email: String,
    pub workspace_role: String,
    pub title: String,
    pub dod_8140_role: String,
    pub qualified: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Program {
    pub id: String,
    pub code: String,
    pub name: String,
    pub host: String,
    pub acq_phase: String,
    pub rmf_step: String,
    pub confidentiality: String,
    pub integrity: String,
    pub availability: String,
    pub owner: String,
    pub status: String,
    pub description: String,
    pub archived: bool,
    pub created_at: String,
    pub updated_at: String,
    #[serde(default)]
    pub business_line: String,
    #[serde(default)]
    pub sponsor: String,
    #[serde(default)]
    pub start_date: String,
    #[serde(default)]
    pub target_date: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProgramRole {
    pub id: String,
    pub program_id: String,
    pub user_name: String,
    pub rmf_role: String,
    pub assigned_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemRecord {
    pub id: String,
    pub program_id: String,
    pub code: String,
    pub name: String,
    pub kind: String,
    pub baseline_name: String,
    pub owner: String,
    pub status: String,
    pub description: String,
    pub created_at: String,
    #[serde(default)]
    pub boundary_status: String,
    #[serde(default)]
    pub parent_system_id: String,
    #[serde(default)]
    pub product_id: String,
    #[serde(default)]
    pub assessment_status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Control {
    pub id: String,
    pub program_id: String,
    pub code: String,
    pub title: String,
    pub family: String,
    pub baseline_status: String,
    pub implementation_status: String,
    pub assessment_status: String,
    pub responsibility: String,
    pub owner: String,
    pub narrative: String,
    pub parameter_values: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Requirement {
    pub id: String,
    pub program_id: String,
    pub code: String,
    pub title: String,
    pub statement: String,
    pub allocated_to: String,
    pub control_codes: Vec<String>,
    pub owner: String,
    pub status: String,
    pub created_at: String,
    #[serde(default)]
    pub origin: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Evidence {
    pub id: String,
    pub program_id: String,
    pub code: String,
    pub title: String,
    pub kind: String,
    pub requirement_code: String,
    pub control_code: String,
    pub owner: String,
    pub status: String,
    pub file_id: Option<String>,
    pub file_name: String,
    pub collected_at: String,
    pub renew_by: String,
    pub review_note: String,
    pub reviewed_by: Option<String>,
    pub reviewed_at: Option<String>,
    #[serde(default)]
    pub source_system: String,
    #[serde(default)]
    pub external_id: String,
    #[serde(default)]
    pub external_url: String,
    #[serde(default)]
    pub content_preview: String,
    #[serde(default)]
    pub diagram_spec_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileMeta {
    pub id: String,
    pub name: String,
    pub mime: String,
    pub size: i64,
    pub kind: String,
    pub entity_type: Option<String>,
    pub entity_id: Option<String>,
    pub uploaded_by: String,
    pub uploaded_at: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AssessmentSystemScope {
    pub system_id: String,
    pub system_code: String,
    pub system_name: String,
    pub status: String,
    pub controls_assessed: i64,
    pub controls_satisfied: i64,
    pub open_findings: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Assessment {
    pub id: String,
    pub program_id: String,
    pub title: String,
    pub kind: String,
    pub lead_assessor: String,
    pub status: String,
    pub window_start: String,
    pub window_end: String,
    pub summary: String,
    pub created_at: String,
    #[serde(default)]
    pub target_systems: Vec<AssessmentSystemScope>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Finding {
    pub id: String,
    pub program_id: String,
    pub assessment_id: Option<String>,
    pub title: String,
    pub kind: String,
    pub severity: String,
    pub control_code: String,
    pub asset: String,
    pub status: String,
    pub owner: String,
    pub due_date: String,
    pub description: String,
    pub created_at: String,
    #[serde(default)]
    pub deactivated_reason: String,
    #[serde(default)]
    pub reactivate_on: String,
    #[serde(default)]
    pub system_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StigRule {
    pub id: String,
    pub program_id: String,
    pub system_id: String,
    pub rule_id: String,
    pub vuln_id: String,
    pub severity: String,
    pub title: String,
    pub control_code: String,
    pub status: String,
    pub finding_details: String,
    pub comments: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Risk {
    pub id: String,
    pub program_id: String,
    pub title: String,
    pub severity: String,
    pub likelihood: String,
    pub impact: String,
    pub status: String,
    pub owner: String,
    pub control_code: String,
    pub finding_id: Option<String>,
    pub poam_id: Option<String>,
    pub due_date: String,
    pub ao_decision: Option<String>,
    pub rationale: String,
    pub created_at: String,
    #[serde(default)]
    pub response: String,
    #[serde(default)]
    pub accepted_until: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PoamItem {
    pub id: String,
    pub program_id: String,
    pub code: String,
    pub title: String,
    pub control_code: String,
    pub finding_id: Option<String>,
    pub severity: String,
    pub status: String,
    pub owner: String,
    pub due_date: String,
    pub milestones: String,
    pub resources: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LifecycleGate {
    pub id: String,
    pub program_id: String,
    pub seq: i64,
    pub code: String,
    pub name: String,
    pub phase: String,
    pub status: String,
    pub owner: String,
    pub due_date: String,
    pub decided_by: Option<String>,
    pub decided_at: Option<String>,
    pub decision_type: Option<String>,
    pub conditions: String,
    pub criteria_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SspSection {
    pub id: String,
    pub program_id: String,
    pub section_key: String,
    pub title: String,
    pub content: String,
    pub status: String,
    pub updated_by: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SspRevision {
    pub id: String,
    pub program_id: String,
    pub rev_number: i64,
    pub title: String,
    pub status: String,
    pub created_by: String,
    pub summary: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub program_id: String,
    pub title: String,
    pub kind: String,
    pub status: String,
    pub priority: String,
    pub owner: String,
    pub due_date: String,
    pub source_type: Option<String>,
    pub source_id: Option<String>,
    pub notes: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Comment {
    pub id: String,
    pub entity_type: String,
    pub entity_id: String,
    pub author: String,
    pub author_role: String,
    pub visibility: String,
    pub body: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditEvent {
    pub id: i64,
    pub actor: String,
    pub action: String,
    pub entity_type: String,
    pub entity_id: String,
    pub program_id: Option<String>,
    pub summary: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ControlPosture {
    pub total: i64,
    pub satisfied: i64,
    pub partial: i64,
    pub other_than_satisfied: i64,
    pub not_assessed: i64,
    pub no_evidence: i64,
    pub no_requirement: i64,
    pub implemented: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProgramOverview {
    pub program: Program,
    pub posture: ControlPosture,
    pub systems: Vec<SystemRecord>,
    #[serde(default)]
    pub system_rollups: Vec<SystemBoundaryRollup>,
    pub next_gate: Option<LifecycleGate>,
    pub open_findings: i64,
    pub open_poam: i64,
    pub open_risks: i64,
    pub pending_evidence: i64,
    pub requirements_count: i64,
    pub stig_open: i64,
    pub recent_activity: Vec<AuditEvent>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProgramAdoptedProduct {
    pub code: String,
    pub name: String,
    pub business_line: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProgramSummaryRow {
    pub program: Program,
    pub posture: ControlPosture,
    pub open_findings: i64,
    pub open_poam: i64,
    pub open_risks: i64,
    pub systems_count: i64,
    pub next_gate: Option<LifecycleGate>,
    #[serde(default)]
    pub adopted_products: Vec<ProgramAdoptedProduct>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardData {
    pub programs: Vec<ProgramSummaryRow>,
    pub my_tasks: Vec<Task>,
    pub pending_evidence: Vec<Evidence>,
    pub critical_findings: Vec<Finding>,
    pub upcoming_gates: Vec<LifecycleGate>,
    pub recent_activity: Vec<AuditEvent>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TraceChain {
    pub control: Control,
    pub requirements: Vec<Requirement>,
    pub evidence: Vec<Evidence>,
    pub findings: Vec<Finding>,
    pub poam_items: Vec<PoamItem>,
    pub risks: Vec<Risk>,
    pub stig_rules: Vec<StigRule>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchResult {
    pub kind: String,
    pub id: String,
    pub title: String,
    pub subtitle: String,
    pub route: String,
    pub status: Option<String>,
    pub program_id: Option<String>,
    pub program_code: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspaceHealth {
    pub ok: bool,
    pub db: String,
    pub programs_count: i64,
    pub controls_count: i64,
    pub evidence_count: i64,
    pub files_count: i64,
    pub audit_count: i64,
}

// ---------- Request DTOs ----------

#[derive(Debug, Deserialize)]
pub struct CreateProgramReq {
    pub code: String,
    pub name: String,
    pub host: Option<String>,
    pub acq_phase: Option<String>,
    pub rmf_step: Option<String>,
    pub confidentiality: Option<String>,
    pub integrity: Option<String>,
    pub availability: Option<String>,
    pub owner: Option<String>,
    pub description: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateProgramReq {
    pub code: Option<String>,
    pub name: Option<String>,
    pub host: Option<String>,
    pub acq_phase: Option<String>,
    pub rmf_step: Option<String>,
    pub confidentiality: Option<String>,
    pub integrity: Option<String>,
    pub availability: Option<String>,
    pub owner: Option<String>,
    pub status: Option<String>,
    pub description: Option<String>,
    pub archived: Option<bool>,
    pub business_line: Option<String>,
    pub sponsor: Option<String>,
    pub start_date: Option<String>,
    pub target_date: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
pub struct CreateSystemReq {
    pub code: Option<String>,
    pub name: String,
    pub kind: Option<String>,
    pub baseline_name: Option<String>,
    pub owner: Option<String>,
    pub status: Option<String>,
    pub description: Option<String>,
    pub parent_system_id: Option<String>,
    pub product_id: Option<String>,
    pub boundary_status: Option<String>,
    pub assessment_status: Option<String>,
    pub seed_from_product: Option<bool>,
}

#[derive(Debug, Default, Deserialize)]
pub struct UpdateSystemReq {
    pub code: Option<String>,
    pub name: Option<String>,
    pub kind: Option<String>,
    pub baseline_name: Option<String>,
    pub owner: Option<String>,
    pub status: Option<String>,
    pub description: Option<String>,
    pub parent_system_id: Option<String>,
    pub product_id: Option<String>,
    pub boundary_status: Option<String>,
    pub assessment_status: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateControlReq {
    pub baseline_status: Option<String>,
    pub implementation_status: Option<String>,
    pub assessment_status: Option<String>,
    pub responsibility: Option<String>,
    pub owner: Option<String>,
    pub narrative: Option<String>,
    pub parameter_values: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateRequirementReq {
    pub code: Option<String>,
    pub title: String,
    pub statement: Option<String>,
    pub allocated_to: Option<String>,
    pub control_codes: Option<Vec<String>>,
    pub owner: Option<String>,
    pub status: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateRequirementReq {
    pub title: Option<String>,
    pub statement: Option<String>,
    pub allocated_to: Option<String>,
    pub control_codes: Option<Vec<String>>,
    pub owner: Option<String>,
    pub status: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateEvidenceReq {
    pub title: String,
    pub kind: Option<String>,
    pub requirement_code: Option<String>,
    pub control_code: Option<String>,
    pub owner: Option<String>,
    pub file_id: Option<String>,
    pub file_name: Option<String>,
    pub collected_at: Option<String>,
    pub renew_by: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ReviewEvidenceReq {
    pub status: String,
    pub note: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateEvidenceReq {
    pub title: Option<String>,
    pub kind: Option<String>,
    pub requirement_code: Option<String>,
    pub control_code: Option<String>,
    pub owner: Option<String>,
    pub status: Option<String>,
    pub file_id: Option<String>,
    pub file_name: Option<String>,
    pub collected_at: Option<String>,
    pub renew_by: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
pub struct CreateAssessmentReq {
    pub title: String,
    pub kind: Option<String>,
    pub lead_assessor: Option<String>,
    pub status: Option<String>,
    pub window_start: Option<String>,
    pub window_end: Option<String>,
    pub summary: Option<String>,
    pub system_ids: Option<Vec<String>>,
}

#[derive(Debug, Default, Deserialize)]
pub struct UpdateAssessmentReq {
    pub title: Option<String>,
    pub kind: Option<String>,
    pub lead_assessor: Option<String>,
    pub status: Option<String>,
    pub window_start: Option<String>,
    pub window_end: Option<String>,
    pub summary: Option<String>,
    pub system_ids: Option<Vec<String>>,
}

#[derive(Debug, Default, Deserialize)]
pub struct CreateFindingReq {
    pub assessment_id: Option<String>,
    pub title: String,
    pub kind: Option<String>,
    pub severity: Option<String>,
    pub control_code: Option<String>,
    pub asset: Option<String>,
    pub owner: Option<String>,
    pub due_date: Option<String>,
    pub description: Option<String>,
    pub system_id: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
pub struct UpdateFindingReq {
    pub title: Option<String>,
    pub kind: Option<String>,
    pub status: Option<String>,
    pub severity: Option<String>,
    pub control_code: Option<String>,
    pub asset: Option<String>,
    pub assessment_id: Option<String>,
    pub owner: Option<String>,
    pub due_date: Option<String>,
    pub description: Option<String>,
    pub deactivated_reason: Option<String>,
    pub reactivate_on: Option<String>,
    pub system_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct PromoteFindingReq {
    pub owner: Option<String>,
    pub due_date: Option<String>,
    pub create_risk: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateStigReq {
    pub status: Option<String>,
    pub finding_details: Option<String>,
    pub comments: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ImportStigReq {
    pub rules: Vec<ImportStigItem>,
}

#[derive(Debug, Deserialize)]
pub struct ImportStigItem {
    pub rule_id: String,
    pub vuln_id: Option<String>,
    pub severity: Option<String>,
    pub title: Option<String>,
    pub control_code: Option<String>,
    pub status: Option<String>,
    pub finding_details: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateRiskReq {
    pub title: String,
    pub severity: Option<String>,
    pub likelihood: Option<String>,
    pub impact: Option<String>,
    pub owner: Option<String>,
    pub control_code: Option<String>,
    pub finding_id: Option<String>,
    pub poam_id: Option<String>,
    pub due_date: Option<String>,
    pub rationale: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateRiskReq {
    pub title: Option<String>,
    pub severity: Option<String>,
    pub likelihood: Option<String>,
    pub impact: Option<String>,
    pub status: Option<String>,
    pub ao_decision: Option<String>,
    pub owner: Option<String>,
    pub control_code: Option<String>,
    pub finding_id: Option<String>,
    pub poam_id: Option<String>,
    pub rationale: Option<String>,
    pub due_date: Option<String>,
    pub response: Option<String>,
    pub accepted_until: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreatePoamReq {
    pub title: String,
    pub control_code: Option<String>,
    pub finding_id: Option<String>,
    pub severity: Option<String>,
    pub owner: Option<String>,
    pub due_date: Option<String>,
    pub milestones: Option<String>,
    pub resources: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdatePoamReq {
    pub title: Option<String>,
    pub severity: Option<String>,
    pub control_code: Option<String>,
    pub finding_id: Option<String>,
    pub status: Option<String>,
    pub owner: Option<String>,
    pub due_date: Option<String>,
    pub milestones: Option<String>,
    pub resources: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct DecideGateReq {
    pub status: String,
    pub decision_type: Option<String>,
    pub conditions: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateSspSectionReq {
    pub content: String,
    pub status: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateSspRevisionReq {
    pub title: Option<String>,
    pub status: Option<String>,
    pub summary: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateTaskReq {
    pub program_id: Option<String>,
    pub title: String,
    pub kind: Option<String>,
    pub priority: Option<String>,
    pub owner: Option<String>,
    pub due_date: Option<String>,
    #[serde(default)]
    pub source_type: Option<String>,
    #[serde(default)]
    pub source_id: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateTaskReq {
    pub title: Option<String>,
    pub status: Option<String>,
    pub priority: Option<String>,
    pub owner: Option<String>,
    pub due_date: Option<String>,
    pub notes: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateCommentReq {
    pub entity_type: String,
    pub entity_id: String,
    #[serde(default)]
    pub program_id: Option<String>,
    pub author_role: Option<String>,
    pub visibility: Option<String>,
    pub body: String,
}

#[derive(Debug, Deserialize)]
pub struct CreateUserReq {
    pub name: String,
    pub email: String,
    pub workspace_role: Option<String>,
    pub title: Option<String>,
    pub dod_8140_role: Option<String>,
    pub qualified: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateUserReq {
    pub email: Option<String>,
    pub workspace_role: Option<String>,
    pub title: Option<String>,
    pub dod_8140_role: Option<String>,
    pub qualified: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub struct AssignProgramRoleReq {
    pub user_name: String,
    pub rmf_role: String,
}

#[derive(Debug, Deserialize)]
pub struct SetPrefReq {
    pub value: Value,
}

// ---------- Extended Workspace Models ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProductRecord {
    pub id: String,
    pub code: String,
    pub name: String,
    pub business_line: String,
    pub owner: String,
    pub status: String,
    pub compliance_pct: i64,
    pub description: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComponentRecord {
    pub id: String,
    pub code: String,
    pub name: String,
    pub kind: String,
    pub version: String,
    pub offered_version: String,
    pub owner: String,
    pub status: String,
    pub adopted_programs: Vec<String>,
    pub description: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SupplierRecord {
    pub id: String,
    pub code: String,
    pub name: String,
    pub cmmc_level: String,
    pub nist_171_score: i64,
    pub scrm_status: String,
    pub risk_level: String,
    pub contact: String,
    pub notes: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FrameworkOverlay {
    pub id: String,
    pub code: String,
    pub name: String,
    pub kind: String,
    pub control_count: i64,
    pub status: String,
    pub applied_programs: Vec<String>,
    pub description: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IntegrationConnector {
    pub id: String,
    pub code: String,
    pub name: String,
    pub category: String,
    pub status: String,
    pub endpoint: String,
    pub last_sync: String,
    pub synced_items: i64,
    pub config_note: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DataCallRecord {
    pub id: String,
    pub code: String,
    pub requester: String,
    pub title: String,
    pub due_date: String,
    pub status: String,
    pub owner: String,
    pub questions_json: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReportRecord {
    pub id: String,
    pub code: String,
    pub title: String,
    pub kind: String,
    pub format: String,
    pub schedule: String,
    pub last_generated: String,
    pub generated_by: String,
    pub program_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiAgentRecord {
    pub id: String,
    pub code: String,
    pub name: String,
    pub capability: String,
    pub enabled: bool,
    pub model_name: String,
    pub last_run_at: String,
    pub runs_count: i64,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiRunRecord {
    pub id: String,
    pub agent_id: String,
    pub program_id: String,
    pub trigger_note: String,
    pub status: String,
    pub items_drafted: i64,
    pub started_at: String,
    pub finished_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiDraftRecord {
    pub id: String,
    pub agent_id: String,
    pub program_id: String,
    pub target_type: String,
    pub target_code: String,
    pub title: String,
    pub proposed_text: String,
    pub previous_text: String,
    pub rationale: String,
    pub status: String,
    pub decided_by: Option<String>,
    pub decided_at: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiOverviewBundle {
    pub agents: Vec<AiAgentRecord>,
    pub runs: Vec<AiRunRecord>,
    pub drafts: Vec<AiDraftRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EnclaveRecord {
    pub id: String,
    pub code: String,
    pub name: String,
    pub classification: String,
    pub marking_banner: String,
    pub impact_level: String,
    pub host_env: String,
    pub status: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommonProviderRecord {
    pub id: String,
    pub code: String,
    pub name: String,
    pub provider_type: String,
    pub inherited_controls: Vec<String>,
    pub status: String,
    pub ato_expires: String,
    pub owner: String,
    pub notes: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeadlinesConfig {
    pub critical_days: i64,
    pub high_days: i64,
    pub moderate_days: i64,
    pub low_days: i64,
    pub evidence_renewal_days: i64,
    pub ato_lead_days: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationsConfig {
    pub digest_frequency: String,
    pub review_alerts: bool,
    pub sla_warnings: bool,
    pub sia_alerts: bool,
    pub ai_approval_alerts: bool,
    pub channel_email: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReviewQueueItem {
    pub id: String,
    pub kind: String, // Evidence | AI Draft | Component Offer | SIA Change | Lifecycle Gate
    pub program_id: String,
    pub program_code: String,
    pub title: String,
    pub subtitle: String,
    pub owner: String,
    pub status: String,
    pub due_date: String,
    pub target_route: String,
    pub source_id: String,
}

// ---------- Extended Program Models ----------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InventoryAsset {
    pub id: String,
    pub program_id: String,
    pub code: String,
    pub name: String,
    pub asset_type: String,
    pub vendor: String,
    pub version: String,
    pub enclave: String,
    pub sbom_status: String,
    pub owner: String,
    pub status: String,
    pub updated_at: String,
    #[serde(default)]
    pub system_id: String,
    #[serde(default)]
    pub sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Interconnection {
    pub id: String,
    pub program_id: String,
    pub code: String,
    pub partner_system: String,
    pub agreement_type: String,
    pub direction: String,
    pub classification: String,
    pub status: String,
    pub expires_on: String,
    pub owner: String,
    pub notes: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PpsmEntry {
    pub id: String,
    pub program_id: String,
    pub port: String,
    pub protocol: String,
    pub service_name: String,
    pub direction: String,
    pub source_zone: String,
    pub dest_zone: String,
    pub justification: String,
    pub status: String,
    pub updated_at: String,
    #[serde(default)]
    pub cal_level: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ItcscField {
    pub id: String,
    pub program_id: String,
    pub section_key: String,
    pub label: String,
    pub value: String,
    pub status: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SbomPackage {
    pub id: String,
    pub software_id: String,
    pub program_id: String,
    pub purl: String,
    pub package_name: String,
    pub version: String,
    pub fixed_version: String,
    pub license: String,
    pub cve_id: String,
    pub cve_severity: String,
    pub cvss_score: String,
    pub finding_id: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LruSoftwareArtifact {
    pub id: String,
    pub program_id: String,
    pub system_id: String,
    pub asset_id: String,
    pub code: String,
    pub name: String,
    pub artifact_kind: String,
    pub version: String,
    pub target_version: String,
    pub component_id: String,
    pub sha256: String,
    pub sbom_format: String,
    pub sbom_status: String,
    pub sbom_generated_at: String,
    pub supplier: String,
    pub updated_at: String,
    #[serde(default)]
    pub packages: Vec<SbomPackage>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemBoundaryRollup {
    pub system_id: String,
    pub code: String,
    pub name: String,
    pub kind: String,
    pub owner: String,
    pub status: String,
    pub boundary_status: String,
    pub assessment_status: String,
    pub product_id: String,
    pub product_code: String,
    pub product_name: String,
    pub subsystem_count: i64,
    pub lru_count: i64,
    pub software_count: i64,
    pub sbom_verified_count: i64,
    pub cve_open_count: i64,
    pub open_findings_count: i64,
    pub stig_open_count: i64,
    pub controls_total: i64,
    pub controls_satisfied: i64,
    #[serde(default)]
    pub active_assessments: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SystemHubBundle {
    pub systems: Vec<SystemRecord>,
    pub assets: Vec<InventoryAsset>,
    pub interconnections: Vec<Interconnection>,
    pub ppsm: Vec<PpsmEntry>,
    pub itcsc: Vec<ItcscField>,
    pub providers: Vec<CommonProviderRecord>,
    #[serde(default)]
    pub software_artifacts: Vec<LruSoftwareArtifact>,
    #[serde(default)]
    pub system_rollups: Vec<SystemBoundaryRollup>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SecurityPlanRecord {
    pub id: String,
    pub program_id: String,
    pub code: String,
    pub title: String,
    pub plan_type: String,
    pub version: String,
    pub status: String,
    pub owner: String,
    pub review_due: String,
    pub content: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolicyRecord {
    pub id: String,
    pub program_id: String,
    pub code: String,
    pub title: String,
    pub category: String,
    pub mapped_controls: Vec<String>,
    pub status: String,
    pub owner: String,
    pub next_review: String,
    pub summary: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocumentsBundle {
    pub plans: Vec<SecurityPlanRecord>,
    pub policies: Vec<PolicyRecord>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConMonCheck {
    pub id: String,
    pub program_id: String,
    pub code: String,
    pub title: String,
    pub frequency: String,
    pub control_code: String,
    pub automation_source: String,
    pub last_run: String,
    pub next_due: String,
    pub result: String,
    pub owner: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CyberTeCampaign {
    pub id: String,
    pub program_id: String,
    pub code: String,
    pub phase: String,
    pub title: String,
    pub event_type: String,
    pub status: String,
    pub lead: String,
    pub window: String,
    pub findings_count: i64,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThreatTechnique {
    pub id: String,
    pub program_id: String,
    pub mitre_id: String,
    pub tactic: String,
    pub name: String,
    pub likelihood: String,
    pub impact: String,
    pub mapped_controls: Vec<String>,
    pub mitigation_status: String,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthorizationPackage {
    pub id: String,
    pub program_id: String,
    pub decision_type: String,
    pub decision_status: String,
    pub ao_name: String,
    pub sca_recommendation: String,
    pub issued_on: String,
    pub expires_on: String,
    pub conditions: String,
    pub readiness_pct: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PackageShare {
    pub id: String,
    pub program_id: String,
    pub recipient_org: String,
    pub recipient_email: String,
    pub access_scope: String,
    pub expires_on: String,
    pub status: String,
    pub created_by: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChangeImpact {
    pub id: String,
    pub program_id: String,
    pub code: String,
    pub title: String,
    pub change_type: String,
    pub impact_level: String,
    pub affected_controls: Vec<String>,
    pub sia_status: String,
    pub analyst: String,
    pub decision_note: String,
    pub reported_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthorizationChecklistItem {
    pub key: String,
    pub label: String,
    pub ready: bool,
    pub detail: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthorizationBundle {
    pub package: AuthorizationPackage,
    pub shares: Vec<PackageShare>,
    pub changes: Vec<ChangeImpact>,
    pub checklist: Vec<AuthorizationChecklistItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecordDetailBundle {
    pub kind: String,
    pub program_id: Option<String>,
    pub program_code: Option<String>,
    pub record: serde_json::Value,
    pub controls: Vec<Control>,
    pub requirements: Vec<Requirement>,
    pub evidence: Vec<Evidence>,
    pub findings: Vec<Finding>,
    pub poam_items: Vec<PoamItem>,
    pub risks: Vec<Risk>,
    pub stig_rules: Vec<StigRule>,
    pub assessments: Vec<Assessment>,
    pub threats: Vec<ThreatTechnique>,
    pub systems: Vec<SystemRecord>,
    pub inventory_assets: Vec<InventoryAsset>,
    pub audit_events: Vec<AuditEvent>,
    #[serde(default)]
    pub tasks: Vec<Task>,
    #[serde(default)]
    pub comments: Vec<Comment>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub control_extras: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub program_extras: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub system_extras: Option<serde_json::Value>,
}
