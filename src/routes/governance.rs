use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    routing::{delete, get, patch, post},
    Json, Router,
};
use rusqlite::params;
use serde::Deserialize;
use serde_json::json;

use crate::error::{AppError, AppResult};
use crate::models::{
    AuthorizationBundle, AuthorizationChecklistItem, AuthorizationPackage, ChangeImpact,
    CommonProviderRecord, ConMonCheck, CyberTeCampaign, DeadlinesConfig, DocumentsBundle,
    EnclaveRecord, NotificationsConfig, PackageShare, PolicyRecord, ReviewQueueItem,
    SecurityPlanRecord, ThreatTechnique,
};
use crate::routes::system::map_provider;
use crate::services::assurance::compute_posture;
use crate::state::{actor_from_headers, now_iso, record_audit, AppState};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/review-queue", get(list_review_queue))
        .route("/api/enclaves", get(list_enclaves).post(create_enclave))
        .route("/api/enclaves/{id}", patch(update_enclave).delete(delete_enclave))
        .route("/api/providers", get(list_providers).post(create_provider))
        .route("/api/providers/{id}", patch(update_provider).delete(delete_provider))
        .route("/api/settings/deadlines", get(get_deadlines).put(put_deadlines))
        .route("/api/settings/notifications", get(get_notifications).put(put_notifications))
        .route("/api/programs/{id}/documents", get(get_documents))
        .route("/api/programs/{id}/plans", post(create_plan))
        .route("/api/plans/{id}", patch(update_plan).delete(delete_plan))
        .route("/api/programs/{id}/policies", post(create_policy))
        .route("/api/policies/{id}", patch(update_policy).delete(delete_policy))
        .route("/api/programs/{id}/conmon", get(list_conmon).post(create_conmon))
        .route("/api/programs/{id}/conmon/runs", get(list_conmon_runs))
        .route("/api/conmon/{id}", patch(update_conmon))
        .route("/api/programs/{id}/cyber-te", get(list_cyber_te).post(create_cyber_te))
        .route("/api/cyber-te/{id}", patch(update_cyber_te))
        .route("/api/programs/{id}/threats", get(list_threats).post(create_threat))
        .route("/api/threats/{id}", patch(update_threat))
        .route(
            "/api/programs/{id}/authorization",
            get(get_authorization).patch(update_authorization),
        )
        .route("/api/programs/{id}/authorization/ledger", get(get_auth_ledger))
        .route("/api/programs/{id}/authorization/conditions", post(create_auth_condition))
        .route("/api/authorization/conditions/{id}", patch(update_auth_condition))
        .route("/api/programs/{id}/package-shares", post(create_share))
        .route("/api/package-shares/{id}", delete(delete_share))
        .route("/api/programs/{id}/changes", post(create_change))
        .route("/api/changes/{id}", patch(update_change))
}

// ---------- Review Queue ----------

pub(crate) async fn list_review_queue(State(state): State<AppState>) -> AppResult<Json<Vec<ReviewQueueItem>>> {
    let db = state.db();
    let mut items = Vec::new();

    let mut ev_stmt = db.prepare(
        "SELECT e.id, e.program_id, p.code, e.code, e.title, e.kind, e.owner, e.status, e.renew_by
         FROM evidence e JOIN programs p ON p.id = e.program_id
         WHERE e.status IN ('Pending review', 'Needs revision')",
    )?;
    for row in ev_stmt.query_map([], |r| {
        Ok(ReviewQueueItem {
            id: format!("rq-ev-{}", r.get::<_, String>(0)?),
            kind: "Evidence".into(),
            program_id: r.get(1)?,
            program_code: r.get(2)?,
            title: r.get(4)?,
            subtitle: r.get(5)?,
            owner: r.get(6)?,
            status: r.get(7)?,
            due_date: r.get(8)?,
            target_route: format!("/evidence/{}", r.get::<_, String>(0)?),
            source_id: r.get(0)?,
        })
    })? {
        items.push(row?);
    }

    let mut ai_stmt = db.prepare(
        "SELECT d.id, d.program_id, COALESCE(p.code, d.program_id), d.target_code, d.title, d.rationale, d.status
         FROM ai_drafts d LEFT JOIN programs p ON p.id = d.program_id
         WHERE d.status = 'Pending'",
    )?;
    for row in ai_stmt.query_map([], |r| {
        Ok(ReviewQueueItem {
            id: format!("rq-ai-{}", r.get::<_, String>(0)?),
            kind: "AI Draft".into(),
            program_id: r.get(1)?,
            program_code: r.get(2)?,
            title: r.get(4)?,
            subtitle: r.get(5)?,
            owner: "AI Agent".into(),
            status: r.get(6)?,
            due_date: String::new(),
            target_route: "/ai-agents".into(),
            source_id: r.get(0)?,
        })
    })? {
        items.push(row?);
    }

    let mut cmp_stmt = db.prepare(
        "SELECT id, code, name, version, offered_version, owner, status
         FROM components WHERE status = 'Offer pending'",
    )?;
    for row in cmp_stmt.query_map([], |r| {
        Ok(ReviewQueueItem {
            id: format!("rq-cmp-{}", r.get::<_, String>(0)?),
            kind: "Component Offer".into(),
            program_id: "PRG-1090".into(),
            program_code: "SHARED".into(),
            title: format!("{} ({} -> {})", r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?),
            subtitle: "Shared component baseline version offer".into(),
            owner: r.get(5)?,
            status: r.get(6)?,
            due_date: String::new(),
            target_route: format!("/components/{}", r.get::<_, String>(0)?),
            source_id: r.get(0)?,
        })
    })? {
        items.push(row?);
    }

    let mut chg_stmt = db.prepare(
        "SELECT c.id, c.program_id, p.code, c.code, c.title, c.change_type, c.analyst, c.sia_status, c.reported_at
         FROM change_impacts c JOIN programs p ON p.id = c.program_id
         WHERE c.sia_status = 'Pending SIA'",
    )?;
    for row in chg_stmt.query_map([], |r| {
        Ok(ReviewQueueItem {
            id: format!("rq-chg-{}", r.get::<_, String>(0)?),
            kind: "SIA Change".into(),
            program_id: r.get(1)?,
            program_code: r.get(2)?,
            title: r.get(4)?,
            subtitle: r.get(5)?,
            owner: r.get(6)?,
            status: r.get(7)?,
            due_date: r.get(8)?,
            target_route: "/sia".into(),
            source_id: r.get(0)?,
        })
    })? {
        items.push(row?);
    }

    let mut gt_stmt = db.prepare(
        "SELECT g.id, g.program_id, p.code, g.code, g.name, g.phase, g.owner, g.status, g.due_date
         FROM lifecycle_gates g JOIN programs p ON p.id = g.program_id
         WHERE g.status = 'In review'",
    )?;
    for row in gt_stmt.query_map([], |r| {
        Ok(ReviewQueueItem {
            id: format!("rq-gt-{}", r.get::<_, String>(0)?),
            kind: "Lifecycle Gate".into(),
            program_id: r.get(1)?,
            program_code: r.get(2)?,
            title: r.get(4)?,
            subtitle: r.get(5)?,
            owner: r.get(6)?,
            status: r.get(7)?,
            due_date: r.get(8)?,
            target_route: "/lifecycle".into(),
            source_id: r.get(0)?,
        })
    })? {
        items.push(row?);
    }

    Ok(Json(items))
}

// ---------- Enclaves ----------

fn map_enclave(r: &rusqlite::Row<'_>) -> rusqlite::Result<EnclaveRecord> {
    Ok(EnclaveRecord {
        id: r.get(0)?,
        code: r.get(1)?,
        name: r.get(2)?,
        classification: r.get(3)?,
        marking_banner: r.get(4)?,
        impact_level: r.get(5)?,
        host_env: r.get(6)?,
        status: r.get(7)?,
        updated_at: r.get(8)?,
    })
}

#[derive(Deserialize)]
pub struct CreateEnclaveReq {
    pub code: String,
    pub name: String,
    pub classification: Option<String>,
    pub marking_banner: Option<String>,
    pub impact_level: Option<String>,
    pub host_env: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateEnclaveReq {
    pub name: Option<String>,
    pub classification: Option<String>,
    pub marking_banner: Option<String>,
    pub impact_level: Option<String>,
    pub host_env: Option<String>,
    pub status: Option<String>,
}

async fn list_enclaves(State(state): State<AppState>) -> AppResult<Json<Vec<EnclaveRecord>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, code, name, classification, marking_banner, impact_level, host_env, status, updated_at FROM enclaves ORDER BY code ASC",
    )?;
    let rows = stmt.query_map([], map_enclave)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn create_enclave(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateEnclaveReq>,
) -> AppResult<(StatusCode, Json<EnclaveRecord>)> {
    let code = req.code.trim().to_uppercase();
    let name = req.name.trim().to_string();
    if code.is_empty() || name.is_empty() {
        return Err(AppError::BadRequest("Enclave code and name are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("enc");
    let cls = req.classification.unwrap_or_else(|| "CUI".into());
    let banner = req.marking_banner.unwrap_or_else(|| "CUI // SP-CTI".into());
    let il = req.impact_level.unwrap_or_else(|| "IL5".into());
    let host = req.host_env.unwrap_or_else(|| "Mission Compute".into());

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO enclaves (id, code, name, classification, marking_banner, impact_level, host_env, status, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'Active', ?8)",
        params![id, code, name, cls, banner, il, host, ts],
    )?;
    record_audit(&tx, &actor, "enclave.create", "enclave", &id, None, &format!("Created enclave {code} ({il})"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(EnclaveRecord {
            id,
            code,
            name,
            classification: cls,
            marking_banner: banner,
            impact_level: il,
            host_env: host,
            status: "Active".into(),
            updated_at: ts,
        }),
    ))
}

async fn update_enclave(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateEnclaveReq>,
) -> AppResult<Json<EnclaveRecord>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, code, name, classification, marking_banner, impact_level, host_env, status, updated_at FROM enclaves WHERE id = ?1",
            [&id],
            map_enclave,
        )
        .map_err(|_| AppError::NotFound("Enclave not found".into()))?;
    if let Some(n) = req.name.filter(|s| !s.trim().is_empty()) { cur.name = n; }
    if let Some(c) = req.classification { cur.classification = c; }
    if let Some(b) = req.marking_banner { cur.marking_banner = b; }
    if let Some(i) = req.impact_level { cur.impact_level = i; }
    if let Some(h) = req.host_env { cur.host_env = h; }
    if let Some(s) = req.status { cur.status = s; }
    cur.updated_at = ts.clone();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE enclaves SET name=?1, classification=?2, marking_banner=?3, impact_level=?4, host_env=?5, status=?6, updated_at=?7 WHERE id=?8",
        params![cur.name, cur.classification, cur.marking_banner, cur.impact_level, cur.host_env, cur.status, ts, id],
    )?;
    record_audit(&tx, &actor, "enclave.update", "enclave", &id, None, &format!("Updated enclave {}", cur.code))?;
    tx.commit()?;
    Ok(Json(cur))
}

async fn delete_enclave(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let code: String = db
        .query_row("SELECT code FROM enclaves WHERE id = ?1", [&id], |r| r.get(0))
        .map_err(|_| AppError::NotFound("Enclave not found".into()))?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM enclaves WHERE id = ?1", [&id])?;
    record_audit(&tx, &actor, "enclave.delete", "enclave", &id, None, &format!("Deleted enclave {code}"))?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- Common Control Providers ----------

#[derive(Deserialize)]
pub struct CreateProviderReq {
    pub code: String,
    pub name: String,
    pub provider_type: Option<String>,
    pub inherited_controls: Option<Vec<String>>,
    pub ato_expires: Option<String>,
    pub owner: Option<String>,
    pub notes: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateProviderReq {
    pub name: Option<String>,
    pub provider_type: Option<String>,
    pub inherited_controls: Option<Vec<String>>,
    pub status: Option<String>,
    pub ato_expires: Option<String>,
    pub owner: Option<String>,
    pub notes: Option<String>,
}

async fn list_providers(State(state): State<AppState>) -> AppResult<Json<Vec<CommonProviderRecord>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, code, name, provider_type, inherited_controls, status, ato_expires, owner, notes, updated_at FROM common_providers ORDER BY code ASC",
    )?;
    let rows = stmt.query_map([], map_provider)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn create_provider(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateProviderReq>,
) -> AppResult<(StatusCode, Json<CommonProviderRecord>)> {
    let code = req.code.trim().to_uppercase();
    let name = req.name.trim().to_string();
    if code.is_empty() || name.is_empty() {
        return Err(AppError::BadRequest("Provider code and name are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("prv");
    let ptype = req.provider_type.unwrap_or_else(|| "Host Enclave".into());
    let ctls = req.inherited_controls.unwrap_or_else(|| vec!["PE-3".into(), "PE-6".into()]);
    let ctls_json = serde_json::to_string(&ctls).unwrap_or_else(|_| "[]".into());
    let ato_expires = req.ato_expires.unwrap_or_else(|| crate::state::today_plus_days(365));
    let owner = req.owner.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| actor.clone());
    let notes = req.notes.unwrap_or_default();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO common_providers (id, code, name, provider_type, inherited_controls, status, ato_expires, owner, notes, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 'Authorized', ?6, ?7, ?8, ?9)",
        params![id, code, name, ptype, ctls_json, ato_expires, owner, notes, ts],
    )?;
    record_audit(&tx, &actor, "provider.create", "provider", &id, None, &format!("Added common provider {code} · {name}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(CommonProviderRecord {
            id,
            code,
            name,
            provider_type: ptype,
            inherited_controls: ctls,
            status: "Authorized".into(),
            ato_expires,
            owner,
            notes,
            updated_at: ts,
        }),
    ))
}

async fn update_provider(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateProviderReq>,
) -> AppResult<Json<CommonProviderRecord>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, code, name, provider_type, inherited_controls, status, ato_expires, owner, notes, updated_at FROM common_providers WHERE id = ?1",
            [&id],
            map_provider,
        )
        .map_err(|_| AppError::NotFound("Provider not found".into()))?;
    if let Some(n) = req.name.filter(|s| !s.trim().is_empty()) { cur.name = n; }
    if let Some(pt) = req.provider_type { cur.provider_type = pt; }
    if let Some(ic) = req.inherited_controls { cur.inherited_controls = ic; }
    if let Some(st) = req.status { cur.status = st; }
    if let Some(exp) = req.ato_expires { cur.ato_expires = exp; }
    if let Some(ow) = req.owner { cur.owner = ow; }
    if let Some(n) = req.notes { cur.notes = n; }
    cur.updated_at = ts.clone();
    let ic_json = serde_json::to_string(&cur.inherited_controls).unwrap_or_else(|_| "[]".into());

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE common_providers SET name=?1, provider_type=?2, inherited_controls=?3, status=?4, ato_expires=?5, owner=?6, notes=?7, updated_at=?8 WHERE id=?9",
        params![cur.name, cur.provider_type, ic_json, cur.status, cur.ato_expires, cur.owner, cur.notes, ts, id],
    )?;
    record_audit(&tx, &actor, "provider.update", "provider", &id, None, &format!("Updated common provider {}", cur.code))?;
    tx.commit()?;
    Ok(Json(cur))
}

async fn delete_provider(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let code: String = db
        .query_row("SELECT code FROM common_providers WHERE id = ?1", [&id], |r| r.get(0))
        .map_err(|_| AppError::NotFound("Provider not found".into()))?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM common_providers WHERE id = ?1", [&id])?;
    record_audit(&tx, &actor, "provider.delete", "provider", &id, None, &format!("Deleted common provider {code}"))?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- Deadlines & Notifications Settings ----------

pub(crate) async fn get_deadlines(State(state): State<AppState>) -> AppResult<Json<DeadlinesConfig>> {
    let db = state.db();
    let raw: Option<String> = db
        .query_row("SELECT value_json FROM workspace_prefs WHERE key = 'deadlines_config'", [], |r| r.get(0))
        .ok();
    let cfg = raw
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or(DeadlinesConfig {
            critical_days: 15,
            high_days: 30,
            moderate_days: 90,
            low_days: 180,
            evidence_renewal_days: 365,
            ato_lead_days: 120,
        });
    Ok(Json(cfg))
}

pub(crate) async fn put_deadlines(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(cfg): Json<DeadlinesConfig>,
) -> AppResult<Json<DeadlinesConfig>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let val = serde_json::to_string(&cfg).map_err(AppError::internal)?;
    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO workspace_prefs (key, value_json, updated_at) VALUES ('deadlines_config', ?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
        params![val, ts],
    )?;
    record_audit(&tx, &actor, "settings.deadlines", "settings", "deadlines_config", None, &format!("Updated SLA deadlines ({}d Critical / {}d High)", cfg.critical_days, cfg.high_days))?;
    tx.commit()?;
    Ok(Json(cfg))
}

async fn get_notifications(State(state): State<AppState>) -> AppResult<Json<NotificationsConfig>> {
    let db = state.db();
    let raw: Option<String> = db
        .query_row("SELECT value_json FROM workspace_prefs WHERE key = 'notifications_config'", [], |r| r.get(0))
        .ok();
    let cfg = raw
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or(NotificationsConfig {
            digest_frequency: "Daily morning brief".into(),
            review_alerts: true,
            sla_warnings: true,
            sia_alerts: true,
            ai_approval_alerts: true,
            channel_email: "assurance-ops@equinox.mil".into(),
        });
    Ok(Json(cfg))
}

async fn put_notifications(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(cfg): Json<NotificationsConfig>,
) -> AppResult<Json<NotificationsConfig>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let val = serde_json::to_string(&cfg).map_err(AppError::internal)?;
    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO workspace_prefs (key, value_json, updated_at) VALUES ('notifications_config', ?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
        params![val, ts],
    )?;
    record_audit(&tx, &actor, "settings.notifications", "settings", "notifications_config", None, &format!("Updated notification digest ({})", cfg.digest_frequency))?;
    tx.commit()?;
    Ok(Json(cfg))
}

// ---------- Documents: Security Plans & Policies ----------

pub(crate) fn map_plan(r: &rusqlite::Row<'_>) -> rusqlite::Result<SecurityPlanRecord> {
    Ok(SecurityPlanRecord {
        id: r.get(0)?,
        program_id: r.get(1)?,
        code: r.get(2)?,
        title: r.get(3)?,
        plan_type: r.get(4)?,
        version: r.get(5)?,
        status: r.get(6)?,
        owner: r.get(7)?,
        review_due: r.get(8)?,
        content: r.get(9)?,
        updated_at: r.get(10)?,
    })
}

pub(crate) fn map_policy(r: &rusqlite::Row<'_>) -> rusqlite::Result<PolicyRecord> {
    let raw: String = r.get(5)?;
    let mapped_controls: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
    Ok(PolicyRecord {
        id: r.get(0)?,
        program_id: r.get(1)?,
        code: r.get(2)?,
        title: r.get(3)?,
        category: r.get(4)?,
        mapped_controls,
        status: r.get(6)?,
        owner: r.get(7)?,
        next_review: r.get(8)?,
        summary: r.get(9)?,
        updated_at: r.get(10)?,
    })
}

async fn get_documents(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<DocumentsBundle>> {
    let db = state.db();
    let mut pl_stmt = db.prepare(
        "SELECT id, program_id, code, title, plan_type, version, status, owner, review_due, content, updated_at
         FROM security_plans WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let plans = pl_stmt.query_map([&program_id], map_plan)?.collect::<rusqlite::Result<Vec<_>>>()?;

    let mut po_stmt = db.prepare(
        "SELECT id, program_id, code, title, category, mapped_controls, status, owner, next_review, summary, updated_at
         FROM policies WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let policies = po_stmt.query_map([&program_id], map_policy)?.collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(Json(DocumentsBundle { plans, policies }))
}

#[derive(Deserialize)]
pub struct CreatePlanReq {
    pub code: String,
    pub title: String,
    pub plan_type: Option<String>,
    pub version: Option<String>,
    pub owner: Option<String>,
    pub review_due: Option<String>,
    pub content: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdatePlanReq {
    pub title: Option<String>,
    pub plan_type: Option<String>,
    pub owner: Option<String>,
    pub status: Option<String>,
    pub version: Option<String>,
    pub review_due: Option<String>,
    pub content: Option<String>,
}

async fn create_plan(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreatePlanReq>,
) -> AppResult<(StatusCode, Json<SecurityPlanRecord>)> {
    let code = req.code.trim().to_uppercase();
    let title = req.title.trim().to_string();
    if code.is_empty() || title.is_empty() {
        return Err(AppError::BadRequest("Plan code and title are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("pln");
    let plan_type = req.plan_type.unwrap_or_else(|| "Contingency Plan".into());
    let version = req.version.unwrap_or_else(|| "v1.0".into());
    let owner = req.owner.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| actor.clone());
    let review_due = req.review_due.unwrap_or_else(|| crate::state::today_plus_days(180));
    let content = req.content.unwrap_or_default();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO security_plans (id, program_id, code, title, plan_type, version, status, owner, review_due, content, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'Draft', ?7, ?8, ?9, ?10)",
        params![id, program_id, code, title, plan_type, version, owner, review_due, content, ts],
    )?;
    record_audit(&tx, &actor, "plan.create", "security_plan", &id, Some(&program_id), &format!("Created security plan {code} · {title}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(SecurityPlanRecord {
            id,
            program_id,
            code,
            title,
            plan_type,
            version,
            status: "Draft".into(),
            owner,
            review_due,
            content,
            updated_at: ts,
        }),
    ))
}

async fn update_plan(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdatePlanReq>,
) -> AppResult<Json<SecurityPlanRecord>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, program_id, code, title, plan_type, version, status, owner, review_due, content, updated_at FROM security_plans WHERE id = ?1",
            [&id],
            map_plan,
        )
        .map_err(|_| AppError::NotFound("Security plan not found".into()))?;
    if let Some(t) = req.title.filter(|s| !s.trim().is_empty()) { cur.title = t; }
    if let Some(pt) = req.plan_type { cur.plan_type = pt; }
    if let Some(ow) = req.owner { cur.owner = ow; }
    if let Some(st) = req.status { cur.status = st; }
    if let Some(v) = req.version { cur.version = v; }
    if let Some(rd) = req.review_due { cur.review_due = rd; }
    if let Some(c) = req.content { cur.content = c; }
    cur.updated_at = ts.clone();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE security_plans SET title=?1, plan_type=?2, owner=?3, status=?4, version=?5, review_due=?6, content=?7, updated_at=?8 WHERE id=?9",
        params![cur.title, cur.plan_type, cur.owner, cur.status, cur.version, cur.review_due, cur.content, ts, id],
    )?;
    record_audit(&tx, &actor, "plan.update", "security_plan", &id, Some(&cur.program_id), &format!("Updated plan {} ({})", cur.code, cur.status))?;
    tx.commit()?;
    Ok(Json(cur))
}

async fn delete_plan(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let (pid, code): (String, String) = db
        .query_row("SELECT program_id, code FROM security_plans WHERE id = ?1", [&id], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|_| AppError::NotFound("Security plan not found".into()))?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM security_plans WHERE id = ?1", [&id])?;
    record_audit(&tx, &actor, "plan.delete", "security_plan", &id, Some(&pid), &format!("Deleted security plan {code}"))?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
pub struct CreatePolicyReq {
    pub code: String,
    pub title: String,
    pub category: Option<String>,
    pub mapped_controls: Option<Vec<String>>,
    pub owner: Option<String>,
    pub next_review: Option<String>,
    pub summary: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdatePolicyReq {
    pub title: Option<String>,
    pub category: Option<String>,
    pub owner: Option<String>,
    pub mapped_controls: Option<Vec<String>>,
    pub status: Option<String>,
    pub summary: Option<String>,
    pub next_review: Option<String>,
}

async fn create_policy(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreatePolicyReq>,
) -> AppResult<(StatusCode, Json<PolicyRecord>)> {
    let code = req.code.trim().to_uppercase();
    let title = req.title.trim().to_string();
    if code.is_empty() || title.is_empty() {
        return Err(AppError::BadRequest("Policy code and title are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("pol");
    let category = req.category.unwrap_or_else(|| "Access Control".into());
    let ctls = req.mapped_controls.unwrap_or_default();
    let ctls_json = serde_json::to_string(&ctls).unwrap_or_else(|_| "[]".into());
    let owner = req.owner.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| actor.clone());
    let next_review = req.next_review.unwrap_or_else(|| crate::state::today_plus_days(180));
    let summary = req.summary.unwrap_or_default();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO policies (id, program_id, code, title, category, mapped_controls, status, owner, next_review, summary, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'Effective', ?7, ?8, ?9, ?10)",
        params![id, program_id, code, title, category, ctls_json, owner, next_review, summary, ts],
    )?;
    record_audit(&tx, &actor, "policy.create", "policy", &id, Some(&program_id), &format!("Created policy {code} · {title}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(PolicyRecord {
            id,
            program_id,
            code,
            title,
            category,
            mapped_controls: ctls,
            status: "Effective".into(),
            owner,
            next_review,
            summary,
            updated_at: ts,
        }),
    ))
}

async fn update_policy(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdatePolicyReq>,
) -> AppResult<Json<PolicyRecord>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, program_id, code, title, category, mapped_controls, status, owner, next_review, summary, updated_at FROM policies WHERE id = ?1",
            [&id],
            map_policy,
        )
        .map_err(|_| AppError::NotFound("Policy not found".into()))?;
    if let Some(t) = req.title.filter(|s| !s.trim().is_empty()) { cur.title = t; }
    if let Some(cat) = req.category { cur.category = cat; }
    if let Some(ow) = req.owner { cur.owner = ow; }
    if let Some(mc) = req.mapped_controls { cur.mapped_controls = mc; }
    if let Some(st) = req.status { cur.status = st; }
    if let Some(s) = req.summary { cur.summary = s; }
    if let Some(nr) = req.next_review { cur.next_review = nr; }
    cur.updated_at = ts.clone();
    let ctls_json = serde_json::to_string(&cur.mapped_controls).unwrap_or_else(|_| "[]".into());

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE policies SET title=?1, category=?2, owner=?3, mapped_controls=?4, status=?5, summary=?6, next_review=?7, updated_at=?8 WHERE id=?9",
        params![cur.title, cur.category, cur.owner, ctls_json, cur.status, cur.summary, cur.next_review, ts, id],
    )?;
    record_audit(&tx, &actor, "policy.update", "policy", &id, Some(&cur.program_id), &format!("Updated policy {}", cur.code))?;
    tx.commit()?;
    Ok(Json(cur))
}

async fn delete_policy(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let (pid, code): (String, String) = db
        .query_row("SELECT program_id, code FROM policies WHERE id = ?1", [&id], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|_| AppError::NotFound("Policy not found".into()))?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM policies WHERE id = ?1", [&id])?;
    record_audit(&tx, &actor, "policy.delete", "policy", &id, Some(&pid), &format!("Deleted policy {code}"))?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- ConMon Checks, Cyber T&E & Threats ----------

fn map_conmon(r: &rusqlite::Row<'_>) -> rusqlite::Result<ConMonCheck> {
    Ok(ConMonCheck {
        id: r.get(0)?,
        program_id: r.get(1)?,
        code: r.get(2)?,
        title: r.get(3)?,
        frequency: r.get(4)?,
        control_code: r.get(5)?,
        automation_source: r.get(6)?,
        last_run: r.get(7)?,
        next_due: r.get(8)?,
        result: r.get(9)?,
        owner: r.get(10)?,
    })
}

#[derive(Deserialize)]
pub struct CreateConMonReq {
    pub code: Option<String>,
    pub title: String,
    pub frequency: Option<String>,
    pub control_code: Option<String>,
    pub automation_source: Option<String>,
    pub owner: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateConMonReq {
    pub result: Option<String>,
    pub record_run: Option<bool>,
}

async fn list_conmon(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<ConMonCheck>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, code, title, frequency, control_code, automation_source, last_run, next_due, result, owner
         FROM conmon_checks WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let rows = stmt.query_map([&program_id], map_conmon)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn create_conmon(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateConMonReq>,
) -> AppResult<(StatusCode, Json<ConMonCheck>)> {
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::BadRequest("Check title is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let id = state.next_id("cmn");
    let code = req.code.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| format!("CMN-{}", id.chars().rev().take(3).collect::<String>().to_uppercase()));
    let frequency = req.frequency.unwrap_or_else(|| "Monthly".into());
    let control_code = req.control_code.unwrap_or_else(|| "CA-7".into());
    let automation_source = req.automation_source.unwrap_or_else(|| "ACAS".into());
    let owner = req.owner.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| actor.clone());
    let last_run = crate::state::today_plus_days(0);
    let next_due = crate::state::today_plus_days(30);

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO conmon_checks (id, program_id, code, title, frequency, control_code, automation_source, last_run, next_due, result, owner)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'Pass', ?10)",
        params![id, program_id, code, title, frequency, control_code, automation_source, last_run, next_due, owner],
    )?;
    record_audit(&tx, &actor, "conmon.create", "conmon_check", &id, Some(&program_id), &format!("Added ConMon check {code} · {title}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(ConMonCheck {
            id,
            program_id,
            code,
            title,
            frequency,
            control_code,
            automation_source,
            last_run,
            next_due,
            result: "Pass".into(),
            owner,
        }),
    ))
}

async fn update_conmon(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateConMonReq>,
) -> AppResult<Json<ConMonCheck>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, program_id, code, title, frequency, control_code, automation_source, last_run, next_due, result, owner FROM conmon_checks WHERE id = ?1",
            [&id],
            map_conmon,
        )
        .map_err(|_| AppError::NotFound("ConMon check not found".into()))?;
    if let Some(res) = req.result { cur.result = res; }
    if req.record_run.unwrap_or(false) {
        let cadence_days = match cur.frequency.to_lowercase().as_str() {
            "daily" | "continuous" => 1,
            "weekly" => 7,
            "biweekly" => 14,
            "quarterly" => 90,
            "semi-annual" | "semiannual" => 180,
            "annual" | "annually" => 365,
            _ => 30,
        };
        cur.last_run = crate::state::today_plus_days(0);
        cur.next_due = crate::state::today_plus_days(cadence_days);
    }

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE conmon_checks SET result=?1, last_run=?2, next_due=?3 WHERE id=?4",
        params![cur.result, cur.last_run, cur.next_due, id],
    )?;
    if req.record_run.unwrap_or(false) {
        let rid = state.next_id("cmr");
        tx.execute(
            "INSERT INTO conmon_runs (id, check_id, program_id, run_date, result, summary, evidence_code, recorded_by)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, '', ?7)",
            params![rid, id, cur.program_id, cur.last_run, cur.result, format!("{} check run recorded as {}", cur.code, cur.result), actor],
        )?;
    }
    record_audit(&tx, &actor, "conmon.run", "conmon_check", &id, Some(&cur.program_id), &format!("Recorded ConMon check {} -> {}", cur.code, cur.result))?;
    tx.commit()?;
    Ok(Json(cur))
}

async fn list_conmon_runs(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<serde_json::Value>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT r.id, r.check_id, COALESCE(c.code, ''), COALESCE(c.title, ''), r.run_date, r.result, r.summary, r.recorded_by
         FROM conmon_runs r LEFT JOIN conmon_checks c ON c.id = r.check_id
         WHERE r.program_id = ?1 ORDER BY r.run_date DESC, r.id DESC LIMIT 50",
    )?;
    let rows = stmt
        .query_map([&program_id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "check_id": r.get::<_, String>(1)?,
                "check_code": r.get::<_, String>(2)?,
                "check_title": r.get::<_, String>(3)?,
                "run_date": r.get::<_, String>(4)?,
                "result": r.get::<_, String>(5)?,
                "summary": r.get::<_, String>(6)?,
                "recorded_by": r.get::<_, String>(7)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

fn map_cyber_te(r: &rusqlite::Row<'_>) -> rusqlite::Result<CyberTeCampaign> {
    Ok(CyberTeCampaign {
        id: r.get(0)?,
        program_id: r.get(1)?,
        code: r.get(2)?,
        phase: r.get(3)?,
        title: r.get(4)?,
        event_type: r.get(5)?,
        status: r.get(6)?,
        lead: r.get(7)?,
        window: r.get(8)?,
        findings_count: r.get(9)?,
        summary: r.get(10)?,
    })
}

#[derive(Deserialize)]
pub struct CreateCyberTeReq {
    pub phase: Option<String>,
    pub title: String,
    pub event_type: Option<String>,
    pub lead: Option<String>,
    pub window: Option<String>,
    pub summary: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateCyberTeReq {
    pub status: Option<String>,
    pub findings_count: Option<i64>,
    pub summary: Option<String>,
}

async fn list_cyber_te(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<CyberTeCampaign>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, code, phase, title, event_type, status, lead, window, findings_count, summary
         FROM cyber_te_campaigns WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let rows = stmt.query_map([&program_id], map_cyber_te)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn create_cyber_te(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateCyberTeReq>,
) -> AppResult<(StatusCode, Json<CyberTeCampaign>)> {
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::BadRequest("Cyber T&E title is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let id = state.next_id("cte");
    let code = format!("CTE-{}", id.chars().rev().take(3).collect::<String>().to_uppercase());
    let phase = req.phase.unwrap_or_else(|| "Phase 4 · CVPA".into());
    let event_type = req.event_type.unwrap_or_else(|| "CVPA".into());
    let lead = req.lead.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| actor.clone());
    let window = req.window.unwrap_or_else(|| format!("{} -> {}", crate::state::today_plus_days(7), crate::state::today_plus_days(21)));
    let summary = req.summary.unwrap_or_default();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO cyber_te_campaigns (id, program_id, code, phase, title, event_type, status, lead, window, findings_count, summary)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'Planned', ?7, ?8, 0, ?9)",
        params![id, program_id, code, phase, title, event_type, lead, window, summary],
    )?;
    record_audit(&tx, &actor, "cyberte.create", "cyber_te", &id, Some(&program_id), &format!("Scheduled Cyber T&E event {code} · {title}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(CyberTeCampaign {
            id,
            program_id,
            code,
            phase,
            title,
            event_type,
            status: "Planned".into(),
            lead,
            window,
            findings_count: 0,
            summary,
        }),
    ))
}

async fn update_cyber_te(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateCyberTeReq>,
) -> AppResult<Json<CyberTeCampaign>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, program_id, code, phase, title, event_type, status, lead, window, findings_count, summary FROM cyber_te_campaigns WHERE id = ?1",
            [&id],
            map_cyber_te,
        )
        .map_err(|_| AppError::NotFound("Cyber T&E campaign not found".into()))?;
    if let Some(st) = req.status { cur.status = st; }
    if let Some(fc) = req.findings_count { cur.findings_count = fc; }
    if let Some(s) = req.summary { cur.summary = s; }

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE cyber_te_campaigns SET status=?1, findings_count=?2, summary=?3 WHERE id=?4",
        params![cur.status, cur.findings_count, cur.summary, id],
    )?;
    record_audit(&tx, &actor, "cyberte.update", "cyber_te", &id, Some(&cur.program_id), &format!("Updated Cyber T&E {} ({})", cur.code, cur.status))?;
    tx.commit()?;
    Ok(Json(cur))
}

pub(crate) fn map_threat(r: &rusqlite::Row<'_>) -> rusqlite::Result<ThreatTechnique> {
    let raw: String = r.get(7)?;
    let mapped_controls: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
    Ok(ThreatTechnique {
        id: r.get(0)?,
        program_id: r.get(1)?,
        mitre_id: r.get(2)?,
        tactic: r.get(3)?,
        name: r.get(4)?,
        likelihood: r.get(5)?,
        impact: r.get(6)?,
        mapped_controls,
        mitigation_status: r.get(8)?,
        notes: r.get(9)?,
    })
}

#[derive(Deserialize)]
pub struct CreateThreatReq {
    pub mitre_id: String,
    pub tactic: Option<String>,
    pub name: String,
    pub likelihood: Option<String>,
    pub impact: Option<String>,
    pub mapped_controls: Option<Vec<String>>,
    pub notes: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateThreatReq {
    pub mitigation_status: Option<String>,
    pub notes: Option<String>,
}

async fn list_threats(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<ThreatTechnique>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, mitre_id, tactic, name, likelihood, impact, mapped_controls, mitigation_status, notes
         FROM threat_techniques WHERE program_id = ?1 ORDER BY mitre_id ASC",
    )?;
    let rows = stmt.query_map([&program_id], map_threat)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn create_threat(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateThreatReq>,
) -> AppResult<(StatusCode, Json<ThreatTechnique>)> {
    let mitre_id = req.mitre_id.trim().to_uppercase();
    let name = req.name.trim().to_string();
    if mitre_id.is_empty() || name.is_empty() {
        return Err(AppError::BadRequest("MITRE ID and technique name are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let id = state.next_id("thr");
    let tactic = req.tactic.unwrap_or_else(|| "Initial Access".into());
    let likelihood = req.likelihood.unwrap_or_else(|| "Medium".into());
    let impact = req.impact.unwrap_or_else(|| "High".into());
    let mapped_controls = req.mapped_controls.unwrap_or_else(|| vec!["SC-7".into()]);
    let mapped_json = serde_json::to_string(&mapped_controls).unwrap_or_else(|_| "[]".into());
    let notes = req.notes.unwrap_or_default();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO threat_techniques (id, program_id, mitre_id, tactic, name, likelihood, impact, mapped_controls, mitigation_status, notes)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'Partially mitigated', ?9)",
        params![id, program_id, mitre_id, tactic, name, likelihood, impact, mapped_json, notes],
    )?;
    record_audit(&tx, &actor, "threat.create", "threat", &id, Some(&program_id), &format!("Mapped MITRE {mitre_id} · {name}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(ThreatTechnique {
            id,
            program_id,
            mitre_id,
            tactic,
            name,
            likelihood,
            impact,
            mapped_controls,
            mitigation_status: "Partially mitigated".into(),
            notes,
        }),
    ))
}

async fn update_threat(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateThreatReq>,
) -> AppResult<Json<ThreatTechnique>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, program_id, mitre_id, tactic, name, likelihood, impact, mapped_controls, mitigation_status, notes FROM threat_techniques WHERE id = ?1",
            [&id],
            map_threat,
        )
        .map_err(|_| AppError::NotFound("Threat technique not found".into()))?;
    if let Some(st) = req.mitigation_status { cur.mitigation_status = st; }
    if let Some(n) = req.notes { cur.notes = n; }

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE threat_techniques SET mitigation_status=?1, notes=?2 WHERE id=?3",
        params![cur.mitigation_status, cur.notes, id],
    )?;
    record_audit(&tx, &actor, "threat.update", "threat", &id, Some(&cur.program_id), &format!("Updated {} mitigation ({})", cur.mitre_id, cur.mitigation_status))?;
    tx.commit()?;
    Ok(Json(cur))
}

// ---------- Authorization Package, Package Room Shares & SIA Change Loop ----------

fn map_auth_pkg(r: &rusqlite::Row<'_>) -> rusqlite::Result<AuthorizationPackage> {
    Ok(AuthorizationPackage {
        id: r.get(0)?,
        program_id: r.get(1)?,
        decision_type: r.get(2)?,
        decision_status: r.get(3)?,
        ao_name: r.get(4)?,
        sca_recommendation: r.get(5)?,
        issued_on: r.get(6)?,
        expires_on: r.get(7)?,
        conditions: r.get(8)?,
        readiness_pct: r.get(9)?,
        updated_at: r.get(10)?,
    })
}

fn map_share(r: &rusqlite::Row<'_>) -> rusqlite::Result<PackageShare> {
    Ok(PackageShare {
        id: r.get(0)?,
        program_id: r.get(1)?,
        recipient_org: r.get(2)?,
        recipient_email: r.get(3)?,
        access_scope: r.get(4)?,
        expires_on: r.get(5)?,
        status: r.get(6)?,
        created_by: r.get(7)?,
        created_at: r.get(8)?,
    })
}

pub(crate) fn map_change(r: &rusqlite::Row<'_>) -> rusqlite::Result<ChangeImpact> {
    let raw: String = r.get(6)?;
    let affected_controls: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
    Ok(ChangeImpact {
        id: r.get(0)?,
        program_id: r.get(1)?,
        code: r.get(2)?,
        title: r.get(3)?,
        change_type: r.get(4)?,
        impact_level: r.get(5)?,
        affected_controls,
        sia_status: r.get(7)?,
        analyst: r.get(8)?,
        decision_note: r.get(9)?,
        reported_at: r.get(10)?,
        updated_at: r.get(11)?,
    })
}

pub(crate) async fn get_authorization(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<AuthorizationBundle>> {
    let db = state.db();
    let package = db
        .query_row(
            "SELECT id, program_id, decision_type, decision_status, ao_name, sca_recommendation, issued_on, expires_on, conditions, readiness_pct, updated_at
             FROM authorization_packages WHERE program_id = ?1",
            [&program_id],
            map_auth_pkg,
        )
        .unwrap_or_else(|_| AuthorizationPackage {
            id: format!("{program_id}-auth-pkg"),
            program_id: program_id.clone(),
            decision_type: "ATO".into(),
            decision_status: "In Preparation".into(),
            ao_name: "R. Calloway".into(),
            sca_recommendation: "Pending Assessment".into(),
            issued_on: String::new(),
            expires_on: String::new(),
            conditions: String::new(),
            readiness_pct: 40,
            updated_at: now_iso(),
        });

    let mut sh_stmt = db.prepare(
        "SELECT id, program_id, recipient_org, recipient_email, access_scope, expires_on, status, created_by, created_at
         FROM package_shares WHERE program_id = ?1 ORDER BY created_at DESC",
    )?;
    let shares = sh_stmt.query_map([&program_id], map_share)?.collect::<rusqlite::Result<Vec<_>>>()?;

    let mut ch_stmt = db.prepare(
        "SELECT id, program_id, code, title, change_type, impact_level, affected_controls, sia_status, analyst, decision_note, reported_at, updated_at
         FROM change_impacts WHERE program_id = ?1 ORDER BY reported_at DESC",
    )?;
    let changes = ch_stmt.query_map([&program_id], map_change)?.collect::<rusqlite::Result<Vec<_>>>()?;

    let posture = compute_posture(&db, &program_id)?;
    let open_crit: i64 = db.query_row(
        "SELECT COUNT(*) FROM findings WHERE program_id = ?1 AND status != 'Closed' AND severity IN ('Critical', 'High')",
        [&program_id],
        |r| r.get(0),
    )?;
    let open_stig: i64 = db.query_row(
        "SELECT COUNT(*) FROM stig_rules WHERE program_id = ?1 AND status = 'Open' AND severity = 'CAT I'",
        [&program_id],
        |r| r.get(0),
    )?;
    let ssp_ready: i64 = db.query_row(
        "SELECT COUNT(*) FROM ssp_sections WHERE program_id = ?1 AND status IN ('Reviewed', 'Approved')",
        [&program_id],
        |r| r.get(0),
    )?;
    let ssp_total: i64 = db.query_row(
        "SELECT COUNT(*) FROM ssp_sections WHERE program_id = ?1",
        [&program_id],
        |r| r.get(0),
    )?;
    let pending_sia = changes.iter().filter(|c| c.sia_status == "Pending SIA").count();

    let checklist = vec![
        AuthorizationChecklistItem {
            key: "controls".into(),
            label: "Baseline controls satisfied or adjudicated".into(),
            ready: posture.total > 0 && posture.satisfied == posture.total,
            detail: format!("{}/{} satisfied · {}/{} implemented", posture.satisfied, posture.total, posture.implemented, posture.total),
        },
        AuthorizationChecklistItem {
            key: "findings".into(),
            label: "Zero unmitigated Critical / High / CAT I findings".into(),
            ready: open_crit == 0 && open_stig == 0,
            detail: format!("{open_crit} Critical/High findings · {open_stig} CAT I STIGs open"),
        },
        AuthorizationChecklistItem {
            key: "ssp".into(),
            label: "All SSP sections reviewed or approved".into(),
            ready: ssp_total > 0 && ssp_ready == ssp_total,
            detail: format!("{ssp_ready}/{ssp_total} SSP sections reviewed or approved"),
        },
        AuthorizationChecklistItem {
            key: "sia".into(),
            label: "Pending ConMon Security Impact Analyses resolved".into(),
            ready: pending_sia == 0,
            detail: format!("{pending_sia} pending SIA evaluations"),
        },
    ];
    let ready_items = checklist.iter().filter(|c| c.ready).count() as i64;
    let computed_pct = ((ready_items * 25)
        + if posture.total > 0 { (posture.satisfied * 100 / posture.total) / 2 } else { 0 })
        .min(100);
    let mut package = package;
    package.readiness_pct = if package.decision_status == "Authorized" { 100 } else { computed_pct };

    Ok(Json(AuthorizationBundle {
        package,
        shares,
        changes,
        checklist,
    }))
}

pub(crate) async fn get_auth_ledger(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db();
    let decisions: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT id, gate_id, decision_type, status, ao_name, issued_on, expires_on, conditions_summary, created_at
             FROM authorization_decisions WHERE program_id = ?1 ORDER BY created_at DESC",
        )?;
        st.query_map([&program_id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "gate_id": r.get::<_, String>(1)?,
                "decision_type": r.get::<_, String>(2)?,
                "status": r.get::<_, String>(3)?,
                "ao_name": r.get::<_, String>(4)?,
                "issued_on": r.get::<_, String>(5)?,
                "expires_on": r.get::<_, String>(6)?,
                "conditions_summary": r.get::<_, String>(7)?,
                "created_at": r.get::<_, String>(8)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let conditions: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT id, code, description, poam_code, due_date, status
             FROM authorization_conditions WHERE program_id = ?1 ORDER BY code ASC",
        )?;
        st.query_map([&program_id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "code": r.get::<_, String>(1)?,
                "description": r.get::<_, String>(2)?,
                "poam_code": r.get::<_, String>(3)?,
                "due_date": r.get::<_, String>(4)?,
                "status": r.get::<_, String>(5)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    Ok(Json(json!({ "decisions": decisions, "conditions": conditions })))
}

#[derive(Deserialize)]
struct CreateAuthConditionReq {
    code: Option<String>,
    description: String,
    poam_code: Option<String>,
    due_date: Option<String>,
}

async fn create_auth_condition(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateAuthConditionReq>,
) -> AppResult<(StatusCode, Json<serde_json::Value>)> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let id = state.next_id("cond");
    let poam_code = req.poam_code.unwrap_or_default();
    let due_date = req.due_date.unwrap_or_default();
    let tx = db.transaction()?;
    let code = match req.code.filter(|s| !s.trim().is_empty()) {
        Some(c) => c,
        None => crate::state::next_code_seq(&tx, "authorization_conditions", Some(&program_id), "COND", 1)?,
    };
    tx.execute(
        "INSERT INTO authorization_conditions (id, program_id, code, description, poam_code, due_date, status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'Open')",
        params![id, program_id, code, req.description, poam_code, due_date],
    )?;
    record_audit(&tx, &actor, "authorization.condition", "authorization", &id, Some(&program_id), &format!("Added condition {code}"))?;
    tx.commit()?;
    Ok((StatusCode::CREATED, Json(json!({ "id": id, "code": code, "description": req.description, "poam_code": poam_code, "due_date": due_date, "status": "Open" }))))
}

#[derive(Deserialize)]
struct UpdateAuthConditionReq {
    status: String,
}

async fn update_auth_condition(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateAuthConditionReq>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let (program_id, code): (String, String) = db
        .query_row(
            "SELECT program_id, code FROM authorization_conditions WHERE id = ?1",
            [&id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| AppError::NotFound("Authorization condition not found".into()))?;
    let tx = db.transaction()?;
    let rows = tx.execute(
        "UPDATE authorization_conditions SET status = ?1 WHERE id = ?2",
        params![req.status, id],
    )?;
    if rows == 0 {
        return Err(AppError::NotFound("Authorization condition not found".into()));
    }
    record_audit(
        &tx,
        &actor,
        "authorization.condition.update",
        "authorization",
        &id,
        Some(&program_id),
        &format!("Updated condition {code} -> {}", req.status),
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
pub struct UpdateAuthReq {
    pub decision_type: Option<String>,
    pub decision_status: Option<String>,
    pub ao_name: Option<String>,
    pub sca_recommendation: Option<String>,
    pub issued_on: Option<String>,
    pub expires_on: Option<String>,
    pub conditions: Option<String>,
}

pub(crate) async fn update_authorization(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<UpdateAuthReq>,
) -> AppResult<Json<AuthorizationPackage>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, program_id, decision_type, decision_status, ao_name, sca_recommendation, issued_on, expires_on, conditions, readiness_pct, updated_at
             FROM authorization_packages WHERE program_id = ?1",
            [&program_id],
            map_auth_pkg,
        )
        .unwrap_or_else(|_| AuthorizationPackage {
            id: format!("{program_id}-auth-pkg"),
            program_id: program_id.clone(),
            decision_type: "ATO".into(),
            decision_status: "In Preparation".into(),
            ao_name: "R. Calloway".into(),
            sca_recommendation: "Pending Assessment".into(),
            issued_on: String::new(),
            expires_on: String::new(),
            conditions: String::new(),
            readiness_pct: 50,
            updated_at: ts.clone(),
        });
    if let Some(v) = req.decision_type { cur.decision_type = v; }
    if let Some(v) = req.decision_status { cur.decision_status = v; }
    if let Some(v) = req.ao_name { cur.ao_name = v; }
    if let Some(v) = req.sca_recommendation { cur.sca_recommendation = v; }
    if let Some(v) = req.issued_on { cur.issued_on = v; }
    if let Some(v) = req.expires_on { cur.expires_on = v; }
    if let Some(v) = req.conditions { cur.conditions = v; }
    if cur.decision_status == "Authorized" {
        cur.readiness_pct = 100;
    }
    cur.updated_at = ts.clone();

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO authorization_packages (id, program_id, decision_type, decision_status, ao_name, sca_recommendation, issued_on, expires_on, conditions, readiness_pct, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
         ON CONFLICT(program_id) DO UPDATE SET decision_type=excluded.decision_type, decision_status=excluded.decision_status, ao_name=excluded.ao_name, sca_recommendation=excluded.sca_recommendation, issued_on=excluded.issued_on, expires_on=excluded.expires_on, conditions=excluded.conditions, readiness_pct=excluded.readiness_pct, updated_at=excluded.updated_at",
        params![
            cur.id,
            program_id,
            cur.decision_type,
            cur.decision_status,
            cur.ao_name,
            cur.sca_recommendation,
            cur.issued_on,
            cur.expires_on,
            cur.conditions,
            cur.readiness_pct,
            ts
        ],
    )?;
    record_audit(
        &tx,
        &actor,
        "authorization.update",
        "authorization_package",
        &cur.id,
        Some(&program_id),
        &format!("Updated {} decision status -> {}", cur.decision_type, cur.decision_status),
    )?;
    tx.commit()?;
    Ok(Json(cur))
}

#[derive(Deserialize)]
pub struct CreateShareReq {
    pub recipient_org: String,
    pub recipient_email: String,
    pub access_scope: Option<String>,
    pub expires_on: Option<String>,
}

pub(crate) async fn create_share(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateShareReq>,
) -> AppResult<(StatusCode, Json<PackageShare>)> {
    let org = req.recipient_org.trim().to_string();
    let email = req.recipient_email.trim().to_string();
    if org.is_empty() || email.is_empty() {
        return Err(AppError::BadRequest("Recipient organization and email are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("shr");
    let scope = req.access_scope.unwrap_or_else(|| "Full Authorization Package (SSP + SAR + POA&M)".into());
    let expires_on = req.expires_on.unwrap_or_else(|| crate::state::today_plus_days(90));

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO package_shares (id, program_id, recipient_org, recipient_email, access_scope, expires_on, status, created_by, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'Active', ?7, ?8)",
        params![id, program_id, org, email, scope, expires_on, actor, ts],
    )?;
    record_audit(&tx, &actor, "package_room.grant", "package_share", &id, Some(&program_id), &format!("Granted Package Room access to {org} ({email})"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(PackageShare {
            id,
            program_id,
            recipient_org: org,
            recipient_email: email,
            access_scope: scope,
            expires_on,
            status: "Active".into(),
            created_by: actor,
            created_at: ts,
        }),
    ))
}

async fn delete_share(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let (pid, org): (String, String) = db
        .query_row("SELECT program_id, recipient_org FROM package_shares WHERE id = ?1", [&id], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|_| AppError::NotFound("Package share not found".into()))?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM package_shares WHERE id = ?1", [&id])?;
    record_audit(&tx, &actor, "package_room.revoke", "package_share", &id, Some(&pid), &format!("Revoked Package Room share for {org}"))?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
pub struct CreateChangeReq {
    pub title: String,
    pub change_type: Option<String>,
    pub impact_level: Option<String>,
    pub affected_controls: Option<Vec<String>>,
    pub decision_note: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateChangeReq {
    pub sia_status: Option<String>,
    pub impact_level: Option<String>,
    pub decision_note: Option<String>,
}

pub(crate) async fn create_change(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateChangeReq>,
) -> AppResult<(StatusCode, Json<ChangeImpact>)> {
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::BadRequest("Change title is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let reported_at = crate::state::today_plus_days(0);
    let id = state.next_id("chg");
    let code = format!("CHG-{}", id.chars().rev().take(4).collect::<String>().to_uppercase());
    let change_type = req.change_type.unwrap_or_else(|| "Software / Patch".into());
    let impact_level = req.impact_level.unwrap_or_else(|| "Moderate".into());
    let affected_controls = req.affected_controls.unwrap_or_else(|| vec!["CM-2".into(), "SI-2".into()]);
    let ctls_json = json!(affected_controls).to_string();
    let note = req.decision_note.unwrap_or_default();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO change_impacts (id, program_id, code, title, change_type, impact_level, affected_controls, sia_status, analyst, decision_note, reported_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'Pending SIA', ?8, ?9, ?10, ?11)",
        params![id, program_id, code, title, change_type, impact_level, ctls_json, actor, note, reported_at, ts],
    )?;
    record_audit(&tx, &actor, "sia.report", "change_impact", &id, Some(&program_id), &format!("Reported change {code} · {title}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(ChangeImpact {
            id,
            program_id,
            code,
            title,
            change_type,
            impact_level,
            affected_controls,
            sia_status: "Pending SIA".into(),
            analyst: actor,
            decision_note: note,
            reported_at,
            updated_at: ts,
        }),
    ))
}

pub(crate) async fn update_change(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateChangeReq>,
) -> AppResult<Json<ChangeImpact>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, program_id, code, title, change_type, impact_level, affected_controls, sia_status, analyst, decision_note, reported_at, updated_at FROM change_impacts WHERE id = ?1",
            [&id],
            map_change,
        )
        .map_err(|_| AppError::NotFound("Change impact record not found".into()))?;
    if let Some(st) = req.sia_status { cur.sia_status = st; }
    if let Some(il) = req.impact_level { cur.impact_level = il; }
    if let Some(dn) = req.decision_note { cur.decision_note = dn; }
    cur.updated_at = ts.clone();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE change_impacts SET sia_status=?1, impact_level=?2, decision_note=?3, updated_at=?4 WHERE id=?5",
        params![cur.sia_status, cur.impact_level, cur.decision_note, ts, id],
    )?;
    record_audit(&tx, &actor, "sia.decide", "change_impact", &id, Some(&cur.program_id), &format!("SIA {} -> {}", cur.code, cur.sia_status))?;
    tx.commit()?;
    Ok(Json(cur))
}
