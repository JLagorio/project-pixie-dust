use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::Response,
    routing::{get, patch, post},
    Json, Router,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::models::{
    Assessment, AssessmentSystemScope, CreateAssessmentReq, CreateFindingReq, CreatePoamReq,
    CreateRiskReq, Finding, ImportStigReq, PoamItem, PromoteFindingReq, Risk, StigRule,
    UpdateAssessmentReq, UpdateFindingReq, UpdatePoamReq, UpdateRiskReq, UpdateStigReq,
};
use crate::services::assurance::{
    map_finding, map_poam, map_risk, map_stig, sla_days_from_db,
};
use crate::state::{
    actor_from_headers, add_days_to_date, next_code_seq, now_iso, record_audit, today_plus_days,
    AppState,
};

pub fn router() -> Router<AppState> {
    Router::new()
        .route(
            "/api/programs/{id}/assessments",
            get(list_assessments).post(create_assessment),
        )
        .route("/api/assessments/{id}", patch(update_assessment))
        .route("/api/assessments/{id}/workspace", get(get_assessment_workspace))
        .route("/api/assessments/{id}/plan-controls", post(add_assessment_plan_controls))
        .route("/api/assessments/{id}/publish-sar", post(publish_assessment_sar))
        .route(
            "/api/programs/{id}/findings",
            get(list_findings).post(create_finding),
        )
        .route(
            "/api/findings/{id}",
            patch(update_finding).delete(delete_finding),
        )
        .route("/api/findings/{id}/promote", post(promote_finding))
        .route("/api/programs/{id}/stig", get(list_stig))
        .route("/api/programs/{id}/stig/import", post(import_stig))
        .route("/api/programs/{id}/stig/import-file", post(import_stig_file))
        .route("/api/programs/{id}/stig/checklists", get(list_stig_checklists))
        .route("/api/programs/{id}/stig/export.ckl", get(export_stig_ckl))
        .route("/api/stig/{id}", patch(update_stig))
        .route("/api/programs/{id}/risks", get(list_risks).post(create_risk))
        .route("/api/risks/{id}", patch(update_risk).delete(delete_risk))
        .route("/api/risks/{id}/acceptances", get(list_risk_acceptances))
        .route("/api/risks/{id}/accept", post(submit_risk_acceptance))
        .route("/api/programs/{id}/poam", get(list_poam).post(create_poam))
        .route("/api/programs/{id}/poam/export/oscal", get(export_poam_oscal))
        .route("/api/poam/{id}", patch(update_poam).delete(delete_poam))
        .route("/api/poam/{id}/milestones", get(list_poam_milestones).post(add_poam_milestone))
        .route("/api/poam/milestones/{mid}", patch(update_poam_milestone))
}

pub(crate) fn load_assessment_scopes(
    conn: &Connection,
    assessment_id: &str,
) -> Vec<AssessmentSystemScope> {
    let Ok(mut st) = conn.prepare(
        "SELECT a.system_id, s.code, s.name, a.status, a.controls_assessed, a.controls_satisfied, a.open_findings
         FROM assessment_systems a
         JOIN systems s ON s.id = a.system_id
         WHERE a.assessment_id = ?1
         ORDER BY s.code ASC",
    ) else {
        return vec![];
    };
    st.query_map([assessment_id], |r| {
        Ok(AssessmentSystemScope {
            system_id: r.get(0)?,
            system_code: r.get(1)?,
            system_name: r.get(2)?,
            status: r.get(3)?,
            controls_assessed: r.get(4)?,
            controls_satisfied: r.get(5)?,
            open_findings: r.get(6)?,
        })
    })
    .map(|rows| rows.filter_map(|x| x.ok()).collect())
    .unwrap_or_default()
}

fn sync_assessment_systems(
    conn: &Connection,
    assessment_id: &str,
    program_id: &str,
    system_ids: &[String],
    asmt_status: &str,
) -> AppResult<()> {
    conn.execute(
        "DELETE FROM assessment_systems WHERE assessment_id = ?1",
        [assessment_id],
    )?;
    for raw_sid in system_ids {
        let sid = raw_sid.trim();
        if sid.is_empty() {
            continue;
        }
        let open_findings: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM findings
                 WHERE program_id = ?1 AND system_id = ?2 AND status NOT IN ('Closed', 'Fixed', 'Deactivated')",
                params![program_id, sid],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let controls_assessed: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM controls WHERE program_id = ?1",
                [program_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let controls_satisfied: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM controls WHERE program_id = ?1 AND LOWER(assessment_status) = 'satisfied'",
                [program_id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        let id = format!("{assessment_id}-{sid}");
        let scope_status = if asmt_status.eq_ignore_ascii_case("Completed") {
            "Completed"
        } else if asmt_status.eq_ignore_ascii_case("Planned") {
            "Planned"
        } else if open_findings > 0 {
            "Conditions Open"
        } else {
            "In Assessment"
        };
        conn.execute(
            "INSERT OR IGNORE INTO assessment_systems
             (id, assessment_id, program_id, system_id, scope_note, status, controls_assessed, controls_satisfied, open_findings)
             VALUES (?1, ?2, ?3, ?4, '', ?5, ?6, ?7, ?8)",
            params![
                id,
                assessment_id,
                program_id,
                sid,
                scope_status,
                controls_assessed,
                controls_satisfied,
                open_findings
            ],
        )?;
        conn.execute(
            "UPDATE systems SET assessment_status = ?1 WHERE id = ?2",
            params![scope_status, sid],
        )?;
    }
    Ok(())
}

fn infer_finding_system_id(
    conn: &Connection,
    program_id: &str,
    explicit: Option<String>,
    asset_label: &str,
) -> String {
    if let Some(sid) = explicit.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        return sid;
    }
    let hay = asset_label.trim().to_lowercase();
    if hay.is_empty() {
        return String::new();
    }
    if let Ok(mut st) = conn.prepare(
        "SELECT a.code, a.name, a.system_id, COALESCE(NULLIF(s.parent_system_id, ''), s.id)
         FROM inventory_assets a
         LEFT JOIN systems s ON s.id = a.system_id
         WHERE a.program_id = ?1",
    ) && let Ok(rows) = st.query_map([program_id], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(3).unwrap_or_default(),
        ))
    }) {
        for (code, name, root_sid) in rows.flatten() {
            if !root_sid.is_empty()
                && ((!code.is_empty() && hay.contains(&code.to_lowercase()))
                    || (!name.is_empty() && hay.contains(&name.to_lowercase())))
            {
                return root_sid;
            }
        }
    }
    String::new()
}

async fn list_assessments(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<Assessment>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, title, kind, lead_assessor, status, window_start, window_end, summary, created_at
         FROM assessments WHERE program_id = ?1 ORDER BY window_start DESC",
    )?;
    let mut rows = stmt
        .query_map([&program_id], |r| {
            Ok(Assessment {
                id: r.get(0)?,
                program_id: r.get(1)?,
                title: r.get(2)?,
                kind: r.get(3)?,
                lead_assessor: r.get(4)?,
                status: r.get(5)?,
                window_start: r.get(6)?,
                window_end: r.get(7)?,
                summary: r.get(8)?,
                created_at: r.get(9)?,
                target_systems: vec![],
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for a in &mut rows {
        a.target_systems = load_assessment_scopes(&db, &a.id);
    }
    Ok(Json(rows))
}

async fn create_assessment(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateAssessmentReq>,
) -> AppResult<(StatusCode, Json<Assessment>)> {
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::BadRequest("Assessment title is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let id = state.next_id("asmt");
    let kind = req.kind.unwrap_or_else(|| "SCA Assessment".into());
    let lead = req.lead_assessor.unwrap_or_else(|| "D. Okafor".into());
    let status = req.status.unwrap_or_else(|| "Planned".into());
    let ws = req.window_start.unwrap_or_else(|| today_plus_days(0));
    let we = req.window_end.unwrap_or_else(|| today_plus_days(30));
    let summary = req.summary.unwrap_or_default();
    let sys_ids = req.system_ids.unwrap_or_default();
    let ts = now_iso();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO assessments (id, program_id, title, kind, lead_assessor, status, window_start, window_end, summary, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![id, program_id, title, kind, lead, status, ws, we, summary, ts],
    )?;
    if !sys_ids.is_empty() {
        sync_assessment_systems(&tx, &id, &program_id, &sys_ids, &status)?;
    }
    record_audit(
        &tx,
        &actor,
        "assessment.create",
        "assessment",
        &id,
        Some(&program_id),
        &format!("Planned assessment: {title}"),
    )?;
    tx.commit()?;

    let target_systems = load_assessment_scopes(&db, &id);
    Ok((
        StatusCode::CREATED,
        Json(Assessment {
            id,
            program_id,
            title,
            kind,
            lead_assessor: lead,
            status,
            window_start: ws,
            window_end: we,
            summary,
            created_at: ts,
            target_systems,
        }),
    ))
}

async fn update_assessment(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateAssessmentReq>,
) -> AppResult<Json<Assessment>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let mut cur = db.query_row(
        "SELECT id, program_id, title, kind, lead_assessor, status, window_start, window_end, summary, created_at FROM assessments WHERE id = ?1",
        [&id],
        |r| {
            Ok(Assessment {
                id: r.get(0)?,
                program_id: r.get(1)?,
                title: r.get(2)?,
                kind: r.get(3)?,
                lead_assessor: r.get(4)?,
                status: r.get(5)?,
                window_start: r.get(6)?,
                window_end: r.get(7)?,
                summary: r.get(8)?,
                created_at: r.get(9)?,
                target_systems: vec![],
            })
        },
    )?;
    if let Some(v) = req.title.filter(|s| !s.trim().is_empty()) {
        cur.title = v.trim().to_string();
    }
    if let Some(v) = req.kind {
        cur.kind = v;
    }
    if let Some(v) = req.lead_assessor {
        cur.lead_assessor = v;
    }
    if let Some(v) = req.status {
        cur.status = v;
    }
    if let Some(v) = req.window_start {
        cur.window_start = v;
    }
    if let Some(v) = req.window_end {
        cur.window_end = v;
    }
    if let Some(v) = req.summary {
        cur.summary = v;
    }
    let tx = db.transaction()?;
    tx.execute(
        "UPDATE assessments SET title=?1, kind=?2, lead_assessor=?3, status=?4, window_start=?5, window_end=?6, summary=?7 WHERE id=?8",
        params![
            cur.title,
            cur.kind,
            cur.lead_assessor,
            cur.status,
            cur.window_start,
            cur.window_end,
            cur.summary,
            cur.id
        ],
    )?;
    if let Some(sids) = req.system_ids {
        sync_assessment_systems(&tx, &cur.id, &cur.program_id, &sids, &cur.status)?;
    }
    record_audit(
        &tx,
        &actor,
        "assessment.update",
        "assessment",
        &cur.id,
        Some(&cur.program_id),
        &format!("Updated assessment {}", cur.title),
    )?;
    tx.commit()?;
    cur.target_systems = load_assessment_scopes(&db, &cur.id);
    Ok(Json(cur))
}

async fn list_findings(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<Finding>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id
         FROM findings WHERE program_id = ?1 ORDER BY CASE severity WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Moderate' THEN 2 ELSE 3 END, created_at DESC",
    )?;
    let rows = stmt
        .query_map([&program_id], map_finding)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

pub(crate) async fn create_finding(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateFindingReq>,
) -> AppResult<(StatusCode, Json<Finding>)> {
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::BadRequest("Finding title is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let id = state.next_id("fnd");
    let kind = req.kind.unwrap_or_else(|| "Operational issue".into());
    let severity = req.severity.unwrap_or_else(|| "Moderate".into());
    let control_code = req.control_code.unwrap_or_default().to_uppercase();
    let asset = req.asset.unwrap_or_else(|| "Mission Computer".into());
    let owner = req
        .owner
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| actor.clone());
    let mut db = state.db();
    let system_id = infer_finding_system_id(&db, &program_id, req.system_id, &asset);
    let due_date = req
        .due_date
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| today_plus_days(sla_days_from_db(&db, &severity)));
    let desc = req.description.unwrap_or_default();
    let ts = now_iso();

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO findings (id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, system_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'Open', ?9, ?10, ?11, ?12, ?13)",
        params![id, program_id, req.assessment_id, title, kind, severity, control_code, asset, owner, due_date, desc, ts, system_id],
    )?;
    record_audit(
        &tx,
        &actor,
        "finding.create",
        "finding",
        &id,
        Some(&program_id),
        &format!("Logged {severity} {kind}: {title}"),
    )?;
    tx.commit()?;

    let created = db.query_row(
        "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id FROM findings WHERE id = ?1",
        [&id],
        map_finding,
    )?;
    Ok((StatusCode::CREATED, Json(created)))
}

async fn update_finding(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateFindingReq>,
) -> AppResult<Json<Finding>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ex = db.query_row(
        "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id FROM findings WHERE id = ?1",
        [&id],
        map_finding,
    )?;
    let title = req.title.unwrap_or(ex.title);
    let kind = req.kind.unwrap_or(ex.kind);
    let status = req.status.unwrap_or(ex.status);
    let severity = req.severity.unwrap_or(ex.severity);
    let control_code = req.control_code.map(|c| c.trim().to_uppercase()).unwrap_or(ex.control_code);
    let asset = req.asset.unwrap_or(ex.asset);
    let assessment_id = req.assessment_id.or(ex.assessment_id);
    let owner = req.owner.unwrap_or(ex.owner);
    let due_date = req.due_date.unwrap_or(ex.due_date);
    let description = req.description.unwrap_or(ex.description);
    let deactivated_reason = req.deactivated_reason.unwrap_or_default();
    let reactivate_on = req.reactivate_on.unwrap_or_default();
    let system_id = req.system_id.unwrap_or(ex.system_id);

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE findings SET title=?1, kind=?2, status=?3, severity=?4, control_code=?5, asset=?6, assessment_id=?7, owner=?8, due_date=?9, description=?10, deactivated_reason=COALESCE(NULLIF(?11, ''), deactivated_reason), reactivate_on=COALESCE(NULLIF(?12, ''), reactivate_on), system_id=?13 WHERE id=?14",
        params![title, kind, status, severity, control_code, asset, assessment_id, owner, due_date, description, deactivated_reason, reactivate_on, system_id, id],
    )?;
    record_audit(
        &tx,
        &actor,
        "finding.update",
        "finding",
        &id,
        Some(&ex.program_id),
        &format!("Updated finding \"{}\" -> {}", title, status),
    )?;
    tx.commit()?;

    let updated = db.query_row(
        "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id FROM findings WHERE id = ?1",
        [&id],
        map_finding,
    )?;
    Ok(Json(updated))
}

async fn delete_finding(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ex = db.query_row(
        "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id FROM findings WHERE id = ?1",
        [&id],
        map_finding,
    )?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM findings WHERE id = ?1", [&id])?;
    record_audit(
        &tx,
        &actor,
        "finding.delete",
        "finding",
        &id,
        Some(&ex.program_id),
        &format!("Deleted finding \"{}\"", ex.title),
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize)]
pub(crate) struct PromoteResp {
    pub finding: Finding,
    pub poam: PoamItem,
    pub risk: Option<Risk>,
}

pub(crate) async fn promote_finding(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<PromoteFindingReq>,
) -> AppResult<Json<PromoteResp>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let fnd = db.query_row(
        "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id FROM findings WHERE id = ?1",
        [&id],
        map_finding,
    )?;
    if let Ok(existing_poam) = db.query_row(
        "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner, due_date, milestones, resources, created_at FROM poam_items WHERE finding_id = ?1 LIMIT 1",
        [&fnd.id],
        map_poam,
    ) {
        let existing_risk = db
            .query_row(
                "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code, finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until FROM risks WHERE finding_id = ?1 LIMIT 1",
                [&fnd.id],
                map_risk,
            )
            .ok();
        return Ok(Json(PromoteResp {
            finding: fnd,
            poam: existing_poam,
            risk: existing_risk,
        }));
    }
    let poam_id = state.next_id("poam");
    let owner = req
        .owner
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| if fnd.owner.is_empty() { actor.clone() } else { fnd.owner.clone() });
    let due = req
        .due_date
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| {
            if fnd.due_date.is_empty() {
                add_days_to_date(&today_plus_days(0), sla_days_from_db(&db, &fnd.severity))
            } else {
                fnd.due_date.clone()
            }
        });
    let ts = now_iso();
    let milestones = format!(
        "1. Isolate root cause on {}\n2. Implement & test remediation\n3. Verify closure by {}",
        fnd.asset, due
    );

    let tx = db.transaction()?;
    let poam_code = next_code_seq(&tx, "poam_items", Some(&fnd.program_id), "POAM", 1)?;
    tx.execute(
        "INSERT INTO poam_items (id, program_id, code, title, control_code, finding_id, severity, status, owner, due_date, milestones, resources, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'In progress', ?8, ?9, ?10, 'Assigned Engineering', ?11)",
        params![poam_id, fnd.program_id, poam_code, format!("Remediate: {}", fnd.title), fnd.control_code, fnd.id, fnd.severity, owner, due, milestones, ts],
    )?;
    tx.execute(
        "UPDATE findings SET status = 'In remediation' WHERE id = ?1 AND status = 'Open'",
        [&fnd.id],
    )?;

    let mut created_risk_id = None;
    if req.create_risk.unwrap_or(true) {
        let rid = state.next_id("risk");
        tx.execute(
            "INSERT INTO risks (id, program_id, title, severity, likelihood, impact, status, owner, control_code, finding_id, poam_id, due_date, rationale, created_at)
             VALUES (?1, ?2, ?3, ?4, 'Moderate', ?4, 'Open', ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![
                rid,
                fnd.program_id,
                format!("Exposure on {}: {}", fnd.asset, fnd.title),
                fnd.severity,
                owner,
                fnd.control_code,
                fnd.id,
                poam_id,
                due,
                format!("Created from finding {} alongside {poam_code}", fnd.title),
                ts
            ],
        )?;
        created_risk_id = Some(rid);
    }

    record_audit(
        &tx,
        &actor,
        "finding.promote",
        "poam",
        &poam_id,
        Some(&fnd.program_id),
        &format!("Promoted \"{}\" -> {poam_code}", fnd.title),
    )?;
    tx.commit()?;

    let updated_fnd = db.query_row(
        "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id FROM findings WHERE id = ?1",
        [&id],
        map_finding,
    )?;
    let poam = db.query_row(
        "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner, due_date, milestones, resources, created_at FROM poam_items WHERE id = ?1",
        [&poam_id],
        map_poam,
    )?;
    let risk = match created_risk_id {
        Some(rid) => db
            .query_row(
                "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code, finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until FROM risks WHERE id = ?1",
                [&rid],
                map_risk,
            )
            .ok(),
        None => None,
    };

    Ok(Json(PromoteResp {
        finding: updated_fnd,
        poam,
        risk,
    }))
}

async fn list_stig(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<StigRule>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status, finding_details, comments, updated_at
         FROM stig_rules WHERE program_id = ?1 ORDER BY vuln_id ASC",
    )?;
    let rows = stmt
        .query_map([&program_id], map_stig)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

pub(crate) async fn update_stig(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateStigReq>,
) -> AppResult<Json<StigRule>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ex = db.query_row(
        "SELECT id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status, finding_details, comments, updated_at FROM stig_rules WHERE id = ?1",
        [&id],
        map_stig,
    )?;
    let status = req.status.unwrap_or(ex.status);
    let details = req.finding_details.unwrap_or(ex.finding_details);
    let comments = req.comments.unwrap_or(ex.comments);
    let ts = now_iso();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE stig_rules SET status=?1, finding_details=?2, comments=?3, updated_at=?4 WHERE id=?5",
        params![status, details, comments, ts, id],
    )?;
    record_audit(
        &tx,
        &actor,
        "stig.update",
        "stig",
        &id,
        Some(&ex.program_id),
        &format!("{} ({}) -> {}", ex.vuln_id, ex.control_code, status),
    )?;
    tx.commit()?;

    let updated = db.query_row(
        "SELECT id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status, finding_details, comments, updated_at FROM stig_rules WHERE id = ?1",
        [&id],
        map_stig,
    )?;
    Ok(Json(updated))
}

async fn import_stig(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<ImportStigReq>,
) -> AppResult<Json<Vec<StigRule>>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let tx = db.transaction()?;
    let count = req.rules.len();
    for item in req.rules {
        let id = state.next_id("stig");
        let vid = item.vuln_id.unwrap_or_else(|| item.rule_id.clone());
        let sev = item.severity.unwrap_or_else(|| "CAT II".into());
        let title = item.title.unwrap_or_else(|| format!("Imported rule {}", item.rule_id));
        let ctl = item.control_code.unwrap_or_else(|| "CM-6".into());
        let st = item.status.unwrap_or_else(|| "Open".into());
        let fd = item.finding_details.unwrap_or_default();
        tx.execute(
            "INSERT INTO stig_rules (id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status, finding_details, comments, updated_at)
             VALUES (?1, ?2, '', ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'Imported checklist', ?10)",
            params![id, program_id, item.rule_id, vid, sev, title, ctl, st, fd, ts],
        )?;
    }
    record_audit(
        &tx,
        &actor,
        "stig.import",
        "stig",
        &program_id,
        Some(&program_id),
        &format!("Imported {count} STIG checklist rule(s)"),
    )?;
    tx.commit()?;

    let mut stmt = db.prepare(
        "SELECT id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status, finding_details, comments, updated_at
         FROM stig_rules WHERE program_id = ?1 ORDER BY vuln_id ASC",
    )?;
    let rows = stmt
        .query_map([&program_id], map_stig)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn list_risks(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<Risk>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code, finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until
         FROM risks WHERE program_id = ?1 ORDER BY created_at DESC",
    )?;
    let rows = stmt
        .query_map([&program_id], map_risk)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn create_risk(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateRiskReq>,
) -> AppResult<(StatusCode, Json<Risk>)> {
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::BadRequest("Risk title is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let id = state.next_id("risk");
    let sev = req.severity.unwrap_or_else(|| "Moderate".into());
    let lik = req.likelihood.unwrap_or_else(|| "Low".into());
    let imp = req.impact.unwrap_or_else(|| sev.clone());
    let owner = req
        .owner
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| actor.clone());
    let ctl = req.control_code.unwrap_or_default().to_uppercase();
    let mut db = state.db();
    let due = req
        .due_date
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| today_plus_days(sla_days_from_db(&db, &sev)));
    let rationale = req.rationale.unwrap_or_default();
    let ts = now_iso();

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO risks (id, program_id, title, severity, likelihood, impact, status, owner, control_code, finding_id, poam_id, due_date, rationale, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'Open', ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        params![id, program_id, title, sev, lik, imp, owner, ctl, req.finding_id, req.poam_id, due, rationale, ts],
    )?;
    record_audit(
        &tx,
        &actor,
        "risk.create",
        "risk",
        &id,
        Some(&program_id),
        &format!("Created {sev} risk: {title}"),
    )?;
    tx.commit()?;

    let created = db.query_row(
        "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code, finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until FROM risks WHERE id = ?1",
        [&id],
        map_risk,
    )?;
    Ok((StatusCode::CREATED, Json(created)))
}

pub(crate) async fn update_risk(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateRiskReq>,
) -> AppResult<Json<Risk>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ex = db.query_row(
        "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code, finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until FROM risks WHERE id = ?1",
        [&id],
        map_risk,
    )?;
    let title = req.title.unwrap_or(ex.title);
    let likelihood = req.likelihood.unwrap_or(ex.likelihood);
    let impact = req.impact.unwrap_or(ex.impact);
    let severity = req.severity.unwrap_or_else(|| compute_risk_severity(&likelihood, &impact).to_string());
    let status = req.status.unwrap_or(ex.status);
    let ao_decision = req.ao_decision.or(ex.ao_decision);
    let owner = req.owner.unwrap_or(ex.owner);
    let control_code = req.control_code.map(|c| c.trim().to_uppercase()).unwrap_or(ex.control_code);
    let finding_id = req.finding_id.or(ex.finding_id);
    let poam_id = req.poam_id.or(ex.poam_id);
    let rationale = req.rationale.unwrap_or(ex.rationale);
    let due_date = req.due_date.unwrap_or(ex.due_date);

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE risks SET title=?1, severity=?2, likelihood=?3, impact=?4, status=?5, ao_decision=?6, owner=?7, control_code=?8, finding_id=?9, poam_id=?10, rationale=?11, due_date=?12, response=COALESCE(?13, response), accepted_until=COALESCE(?14, accepted_until) WHERE id=?15",
        params![
            title,
            severity,
            likelihood,
            impact,
            status,
            ao_decision,
            owner,
            control_code,
            finding_id,
            poam_id,
            rationale,
            due_date,
            req.response.as_deref(),
            req.accepted_until.as_deref(),
            id
        ],
    )?;
    record_audit(
        &tx,
        &actor,
        "risk.update",
        "risk",
        &id,
        Some(&ex.program_id),
        &format!("Updated risk \"{}\" -> {}", title, status),
    )?;
    tx.commit()?;

    let updated = db.query_row(
        "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code, finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until FROM risks WHERE id = ?1",
        [&id],
        map_risk,
    )?;
    Ok(Json(updated))
}

async fn delete_risk(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ex = db.query_row(
        "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code, finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until FROM risks WHERE id = ?1",
        [&id],
        map_risk,
    )?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM risks WHERE id = ?1", [&id])?;
    record_audit(
        &tx,
        &actor,
        "risk.delete",
        "risk",
        &id,
        Some(&ex.program_id),
        &format!("Deleted risk \"{}\"", ex.title),
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

async fn list_poam(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<PoamItem>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner, due_date, milestones, resources, created_at
         FROM poam_items WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let rows = stmt
        .query_map([&program_id], map_poam)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn create_poam(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreatePoamReq>,
) -> AppResult<(StatusCode, Json<PoamItem>)> {
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::BadRequest("POA&M title is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let id = state.next_id("poam");
    let sev = req.severity.unwrap_or_else(|| "Moderate".into());
    let ctl = req.control_code.unwrap_or_default().to_uppercase();
    let owner = req
        .owner
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| actor.clone());
    let due = req
        .due_date
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| today_plus_days(sla_days_from_db(&db, &sev)));
    let milestones = req.milestones.unwrap_or_default();
    let resources = req.resources.unwrap_or_default();
    let ts = now_iso();

    let tx = db.transaction()?;
    let code = next_code_seq(&tx, "poam_items", Some(&program_id), "POAM", 1)?;
    tx.execute(
        "INSERT INTO poam_items (id, program_id, code, title, control_code, finding_id, severity, status, owner, due_date, milestones, resources, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'Open', ?8, ?9, ?10, ?11, ?12)",
        params![id, program_id, code, title, ctl, req.finding_id, sev, owner, due, milestones, resources, ts],
    )?;
    record_audit(
        &tx,
        &actor,
        "poam.create",
        "poam",
        &id,
        Some(&program_id),
        &format!("Created {code} · {title}"),
    )?;
    tx.commit()?;

    let created = db.query_row(
        "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner, due_date, milestones, resources, created_at FROM poam_items WHERE id = ?1",
        [&id],
        map_poam,
    )?;
    Ok((StatusCode::CREATED, Json(created)))
}

async fn update_poam(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdatePoamReq>,
) -> AppResult<Json<PoamItem>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ex = db.query_row(
        "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner, due_date, milestones, resources, created_at FROM poam_items WHERE id = ?1",
        [&id],
        map_poam,
    )?;
    let title = req.title.unwrap_or(ex.title);
    let severity = req.severity.unwrap_or(ex.severity);
    let control_code = req.control_code.map(|c| c.trim().to_uppercase()).unwrap_or(ex.control_code);
    let finding_id = req.finding_id.or(ex.finding_id);
    let status = req.status.unwrap_or(ex.status);
    let owner = req.owner.unwrap_or(ex.owner);
    let due_date = req.due_date.unwrap_or_else(|| ex.due_date.clone());
    let milestones = req.milestones.unwrap_or(ex.milestones);
    let resources = req.resources.unwrap_or(ex.resources);
    let ts = now_iso();

    let tx = db.transaction()?;
    if !due_date.is_empty() && !ex.due_date.is_empty() && due_date != ex.due_date {
        let slip_id = state.next_id("slip");
        tx.execute(
            "INSERT INTO poam_date_slips (id, poam_id, previous_date, new_date, reason, changed_by, changed_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![slip_id, id, ex.due_date, due_date, format!("Schedule adjusted to {due_date}"), actor, ts],
        )?;
    }
    tx.execute(
        "UPDATE poam_items SET title=?1, severity=?2, control_code=?3, finding_id=?4, status=?5, owner=?6, due_date=?7, milestones=?8, resources=?9 WHERE id=?10",
        params![title, severity, control_code, finding_id, status, owner, due_date, milestones, resources, id],
    )?;
    record_audit(
        &tx,
        &actor,
        "poam.update",
        "poam",
        &id,
        Some(&ex.program_id),
        &format!("Updated {} -> {}", ex.code, status),
    )?;
    tx.commit()?;

    let updated = db.query_row(
        "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner, due_date, milestones, resources, created_at FROM poam_items WHERE id = ?1",
        [&id],
        map_poam,
    )?;
    Ok(Json(updated))
}

async fn delete_poam(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ex = db.query_row(
        "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner, due_date, milestones, resources, created_at FROM poam_items WHERE id = ?1",
        [&id],
        map_poam,
    )?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM poam_items WHERE id = ?1", [&id])?;
    record_audit(
        &tx,
        &actor,
        "poam.delete",
        "poam",
        &id,
        Some(&ex.program_id),
        &format!("Deleted POA&M {}", ex.code),
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

pub(crate) fn compute_risk_severity(likelihood: &str, impact: &str) -> &'static str {
    let score = |s: &str| -> i32 {
        match s.trim().to_lowercase().as_str() {
            "very low" => 1,
            "low" => 2,
            "moderate" | "medium" => 3,
            "high" => 4,
            "very high" | "critical" => 5,
            _ => 3,
        }
    };
    let prod = score(likelihood) * score(impact);
    if prod >= 20 {
        "Critical"
    } else if prod >= 12 {
        "High"
    } else if prod >= 6 {
        "Moderate"
    } else {
        "Low"
    }
}

// ---------- Phase 5B/5C: Assessment SAP/SAR, STIG XML/JSON Import & Export, POA&M Milestones, Risk Acceptance ----------

async fn get_assessment_workspace(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db();
    let program_id: String = db.query_row("SELECT program_id FROM assessments WHERE id = ?1", [&id], |r| r.get(0))?;
    let plan_controls: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT apc.id, apc.control_code, COALESCE(c.title, ''), COALESCE(c.implementation_status, ''), COALESCE(c.assessment_status, ''), apc.methods, apc.assessor
             FROM assessment_plan_controls apc
             LEFT JOIN controls c ON c.program_id = apc.program_id AND UPPER(c.code) = UPPER(apc.control_code)
             WHERE apc.assessment_id = ?1 ORDER BY apc.control_code",
        )?;
        st.query_map([&id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "control_code": r.get::<_, String>(1)?,
                "title": r.get::<_, String>(2)?,
                "implementation_status": r.get::<_, String>(3)?,
                "assessment_status": r.get::<_, String>(4)?,
                "methods": r.get::<_, String>(5)?,
                "assessor": r.get::<_, String>(6)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let sar_revisions: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT id, rev_number, title, summary, findings_opened, published_by, published_at
             FROM assessment_results_revisions WHERE assessment_id = ?1 ORDER BY rev_number DESC",
        )?;
        st.query_map([&id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "rev_number": r.get::<_, i64>(1)?,
                "title": r.get::<_, String>(2)?,
                "summary": r.get::<_, String>(3)?,
                "findings_opened": r.get::<_, i64>(4)?,
                "published_by": r.get::<_, String>(5)?,
                "published_at": r.get::<_, String>(6)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let determinations_count: i64 = db.query_row(
        "SELECT COUNT(*) FROM assessment_determinations WHERE program_id = ?1",
        [&program_id],
        |r| r.get(0),
    )?;
    Ok(Json(serde_json::json!({
        "assessment_id": id,
        "program_id": program_id,
        "plan_controls": plan_controls,
        "sar_revisions": sar_revisions,
        "determinations_count": determinations_count,
    })))
}

#[derive(Deserialize)]
struct AddPlanControlsReq {
    control_codes: Vec<String>,
    methods: Option<String>,
}

async fn add_assessment_plan_controls(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<AddPlanControlsReq>,
) -> AppResult<Json<serde_json::Value>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let pid: String = db.query_row("SELECT program_id FROM assessments WHERE id = ?1", [&id], |r| r.get(0))?;
    let methods = req.methods.unwrap_or_else(|| "Examine, Interview, Test".into());
    let tx = db.transaction()?;
    for c in &req.control_codes {
        let up = c.trim().to_uppercase();
        if up.is_empty() { continue; }
        let row_id = format!("{id}-ctl-{up}");
        tx.execute(
            "INSERT OR IGNORE INTO assessment_plan_controls (id, assessment_id, program_id, control_code, methods, assessor)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![row_id, id, pid, up, methods, actor],
        )?;
    }
    record_audit(&tx, &actor, "assessment.sap_scope", "assessment", &id, Some(&pid), &format!("Updated SAP scope ({} controls)", req.control_codes.len()))?;
    tx.commit()?;
    Ok(Json(serde_json::json!({ "added": req.control_codes.len() })))
}

#[derive(Deserialize)]
pub(crate) struct PublishSarReq {
    pub(crate) title: Option<String>,
    pub(crate) summary: Option<String>,
}

pub(crate) async fn publish_assessment_sar(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<PublishSarReq>,
) -> AppResult<(StatusCode, Json<serde_json::Value>)> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let (pid, asmt_title): (String, String) = db.query_row(
        "SELECT program_id, title FROM assessments WHERE id = ?1",
        [&id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let max_rev: i64 = db.query_row(
        "SELECT COALESCE(MAX(rev_number), 0) FROM assessment_results_revisions WHERE assessment_id = ?1",
        [&id],
        |r| r.get(0),
    )?;
    let rev_num = max_rev + 1;
    let ts = now_iso();
    let due = today_plus_days(30);
    let sar_id = state.next_id("sar");

    let ots_controls: Vec<(String, String)> = {
        let mut st = db.prepare(
            "SELECT code, title FROM controls WHERE program_id = ?1 AND LOWER(assessment_status) = 'other than satisfied'",
        )?;
        st.query_map([&pid], |r| Ok((r.get(0)?, r.get(1)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };

    let tx = db.transaction()?;
    let mut opened = 0i64;
    for (ccode, ctitle) in &ots_controls {
        let already: i64 = tx.query_row(
            "SELECT COUNT(*) FROM findings WHERE program_id = ?1 AND UPPER(control_code) = UPPER(?2) AND status != 'Closed'",
            params![&pid, ccode],
            |r| r.get(0),
        )?;
        if already == 0 {
            let fid = state.next_id("fnd");
            tx.execute(
                "INSERT INTO findings (id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at)
                 VALUES (?1, ?2, ?3, ?4, 'Assessment finding', 'High', ?5, 'Boundary System', 'Open', ?6, ?7, ?8, ?9)",
                params![
                    fid,
                    pid,
                    id,
                    format!("{ccode} ({ctitle}) Other Than Satisfied"),
                    ccode,
                    actor,
                    due,
                    format!("Auto-generated upon SAR Rev {rev_num} publication for assessment '{asmt_title}'."),
                    ts
                ],
            )?;
            opened += 1;
        }
    }

    let sar_title = req.title.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| format!("SAR Rev {rev_num} · {asmt_title}"));
    let sar_sum = req.summary.unwrap_or_else(|| format!("Published Security Assessment Report Rev {rev_num}; {opened} new finding(s) opened from Other Than Satisfied controls."));
    tx.execute(
        "INSERT INTO assessment_results_revisions (id, assessment_id, program_id, rev_number, title, summary, findings_opened, published_by, published_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![sar_id, id, pid, rev_num, sar_title, sar_sum, opened, actor, ts],
    )?;
    tx.execute("UPDATE assessments SET status = 'Completed' WHERE id = ?1", [&id])?;
    record_audit(&tx, &actor, "assessment.publish_sar", "assessment", &id, Some(&pid), &format!("Published {sar_title} ({opened} findings opened)"))?;
    tx.commit()?;

    Ok((StatusCode::CREATED, Json(serde_json::json!({
        "id": sar_id,
        "rev_number": rev_num,
        "title": sar_title,
        "findings_opened": opened,
    }))))
}

#[derive(Deserialize)]
pub(crate) struct ImportStigFileReq {
    pub(crate) filename: String,
    pub(crate) content: String,
    pub(crate) system_id: Option<String>,
    pub(crate) asset_code: Option<String>,
    pub(crate) auto_open_findings: Option<bool>,
}

struct ParsedStigRule {
    vuln_id: String,
    rule_id: String,
    severity: String,
    title: String,
    status: String,
    finding_details: String,
    comments: String,
    cci_refs: Vec<String>,
}

fn extract_tag_text<'a>(xml: &'a str, tag: &str) -> Option<&'a str> {
    let open = format!("<{tag}>");
    let close = format!("</{tag}>");
    let start = xml.find(&open)? + open.len();
    let end = xml[start..].find(&close)? + start;
    Some(xml[start..end].trim())
}

fn parse_ckl_rules(content: &str) -> Vec<ParsedStigRule> {
    let mut rules = Vec::new();
    let norm_status = |raw: &str| -> String {
        match raw.trim().to_lowercase().replace('_', "").as_str() {
            "notafinding" => "Not a Finding".into(),
            "open" => "Open".into(),
            "notapplicable" => "Not Applicable".into(),
            _ => "Not Reviewed".into(),
        }
    };
    let norm_sev = |raw: &str| -> String {
        match raw.trim().to_lowercase().as_str() {
            "high" | "cat i" | "category i" => "CAT I".into(),
            "low" | "cat iii" | "category iii" => "CAT III".into(),
            _ => "CAT II".into(),
        }
    };

    // 1. Check for STIG Viewer 3 .cklb JSON
    let trimmed = content.trim();
    if trimmed.starts_with('{') {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(trimmed)
            && let Some(stigs) = val.get("stigs").and_then(|v| v.as_array())
        {
            for stig in stigs {
                if let Some(arr) = stig.get("rules").and_then(|r| r.as_array()) {
                    for item in arr {
                        let vid = item.get("group_id").or_else(|| item.get("vuln_id")).and_then(|v| v.as_str()).unwrap_or("").to_string();
                        let rid = item.get("rule_id").and_then(|v| v.as_str()).unwrap_or(&vid).to_string();
                        if vid.is_empty() && rid.is_empty() { continue; }
                        let cci_refs = item.get("ccis").and_then(|v| v.as_array())
                            .map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect())
                            .unwrap_or_default();
                        rules.push(ParsedStigRule {
                            vuln_id: if vid.is_empty() { rid.clone() } else { vid },
                            rule_id: rid,
                            severity: norm_sev(item.get("severity").and_then(|v| v.as_str()).unwrap_or("medium")),
                            title: item.get("rule_title").or_else(|| item.get("title")).and_then(|v| v.as_str()).unwrap_or("Imported STIG Rule").to_string(),
                            status: norm_status(item.get("status").and_then(|v| v.as_str()).unwrap_or("not_reviewed")),
                            finding_details: item.get("finding_details").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                            comments: item.get("comments").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                            cci_refs,
                        });
                    }
                }
            }
        }
        return rules;
    }

    // 2. Classic .ckl XML (<VULN>...</VULN>)
    let mut rest = content;
    while let Some(v_start) = rest.find("<VULN>") {
        let after = &rest[v_start + 6..];
        let Some(v_end) = after.find("</VULN>") else { break; };
        let block = &after[..v_end];
        rest = &after[v_end + 7..];

        let mut vuln_id = String::new();
        let mut rule_id = String::new();
        let mut severity = "CAT II".to_string();
        let mut title = "Imported STIG Rule".to_string();
        let mut cci_refs = Vec::new();

        let mut sd_rest = block;
        while let Some(sd_start) = sd_rest.find("<STIG_DATA>") {
            let sd_after = &sd_rest[sd_start + 11..];
            let Some(sd_end) = sd_after.find("</STIG_DATA>") else { break; };
            let sd_block = &sd_after[..sd_end];
            sd_rest = &sd_after[sd_end + 12..];
            let attr = extract_tag_text(sd_block, "VULN_ATTRIBUTE").unwrap_or("");
            let data = extract_tag_text(sd_block, "ATTRIBUTE_DATA").unwrap_or("");
            match attr {
                "Vuln_Num" => vuln_id = data.to_string(),
                "Rule_ID" => rule_id = data.to_string(),
                "Severity" => severity = norm_sev(data),
                "Rule_Title" => title = data.to_string(),
                "CCI_REF" if !data.is_empty() => cci_refs.push(data.to_string()),
                _ => {}
            }
        }
        let status = norm_status(extract_tag_text(block, "STATUS").unwrap_or("Not_Reviewed"));
        let details = extract_tag_text(block, "FINDING_DETAILS").unwrap_or("").to_string();
        let comments = extract_tag_text(block, "COMMENTS").unwrap_or("").to_string();
        if !vuln_id.is_empty() || !rule_id.is_empty() {
            rules.push(ParsedStigRule {
                vuln_id: if vuln_id.is_empty() { rule_id.clone() } else { vuln_id },
                rule_id: if rule_id.is_empty() { "unknown".into() } else { rule_id },
                severity,
                title,
                status,
                finding_details: details,
                comments,
                cci_refs,
            });
        }
    }

    // 3. XCCDF <rule-result> fallback
    if rules.is_empty() {
        let mut xrest = content;
        while let Some(r_start) = xrest.find("<rule-result") {
            let after = &xrest[r_start..];
            let Some(r_end) = after.find("</rule-result>") else { break; };
            let block = &after[..r_end];
            xrest = &after[r_end + 14..];
            let idref = block.split("idref=\"").nth(1).and_then(|s| s.split('"').next()).unwrap_or("SV-XCCDF").to_string();
            let result = extract_tag_text(block, "result").unwrap_or("notchecked");
            let status = match result.to_lowercase().as_str() {
                "pass" => "Not a Finding",
                "fail" => "Open",
                "notapplicable" => "Not Applicable",
                _ => "Not Reviewed",
            };
            rules.push(ParsedStigRule {
                vuln_id: idref.clone(),
                rule_id: idref.clone(),
                severity: "CAT II".into(),
                title: idref,
                status: status.into(),
                finding_details: "Imported from XCCDF benchmark result".into(),
                comments: String::new(),
                cci_refs: vec![],
            });
        }
    }

    rules
}

pub(crate) async fn import_stig_file(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<ImportStigFileReq>,
) -> AppResult<(StatusCode, Json<serde_json::Value>)> {
    let actor = actor_from_headers(&headers);
    let parsed = parse_ckl_rules(&req.content);
    if parsed.is_empty() {
        return Err(AppError::BadRequest("No STIG <VULN>, .cklb rules, or XCCDF <rule-result> entries found".into()));
    }
    let mut db = state.db();
    let ts = now_iso();
    let sys_id = req.system_id.unwrap_or_default();
    let asset_code = req.asset_code.unwrap_or_else(|| "LRU-001".into());
    let auto_open = req.auto_open_findings.unwrap_or(true);
    let due = today_plus_days(30);

    let tx = db.transaction()?;
    let mut open_cnt = 0i64;
    let mut naf_cnt = 0i64;
    let mut findings_created = 0i64;

    for r in &parsed {
        let mut ctl_code = String::new();
        for cci in &r.cci_refs {
            if let Ok(Some(mapped)) = tx
                .query_row("SELECT control_code FROM ref_ccis WHERE UPPER(cci_id) = UPPER(?1) LIMIT 1", [cci], |row| row.get::<_, String>(0))
                .optional()
                && !mapped.is_empty()
            {
                ctl_code = mapped;
                break;
            }
        }
        if ctl_code.is_empty() {
            ctl_code = "CM-6".into();
        }
        let existing_id: Option<String> = tx
            .query_row(
                "SELECT id FROM stig_rules WHERE program_id = ?1 AND UPPER(vuln_id) = UPPER(?2) LIMIT 1",
                params![&program_id, &r.vuln_id],
                |row| row.get(0),
            )
            .optional()?;
        if let Some(eid) = existing_id {
            tx.execute(
                "UPDATE stig_rules SET status=?1, finding_details=?2, comments=?3, control_code=CASE WHEN control_code='' THEN ?4 ELSE control_code END, updated_at=?5 WHERE id=?6",
                params![r.status, r.finding_details, r.comments, ctl_code, ts, eid],
            )?;
        } else {
            let sid = state.next_id("stig");
            tx.execute(
                "INSERT INTO stig_rules (id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status, finding_details, comments, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
                params![sid, program_id, sys_id, r.rule_id, r.vuln_id, r.severity, r.title, ctl_code, r.status, r.finding_details, r.comments, ts],
            )?;
        }
        if r.status == "Open" {
            open_cnt += 1;
            if auto_open && matches!(r.severity.as_str(), "CAT I" | "CAT II") {
                let exists_fnd: i64 = tx.query_row(
                    "SELECT COUNT(*) FROM findings WHERE program_id = ?1 AND title LIKE ?2 AND status != 'Closed'",
                    params![&program_id, format!("%{}%", r.vuln_id)],
                    |row| row.get(0),
                )?;
                if exists_fnd == 0 {
                    let fid = state.next_id("fnd");
                    tx.execute(
                        "INSERT INTO findings (id, program_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at)
                         VALUES (?1, ?2, ?3, 'STIG finding', ?4, ?5, ?6, 'Open', ?7, ?8, ?9, ?10)",
                        params![
                            fid,
                            program_id,
                            format!("{} · {}", r.vuln_id, r.title),
                            if r.severity == "CAT I" { "Critical" } else { "High" },
                            ctl_code,
                            asset_code,
                            actor,
                            due,
                            r.finding_details,
                            ts
                        ],
                    )?;
                    findings_created += 1;
                }
            }
        } else if r.status == "Not a Finding" {
            naf_cnt += 1;
        }
    }

    let chk_id = state.next_id("chk");
    tx.execute(
        "INSERT INTO stig_checklists (id, program_id, system_id, asset_code, benchmark_id, title, version, imported_by, imported_at, total_rules, open_count, naf_count)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'Imported', ?7, ?8, ?9, ?10, ?11)",
        params![chk_id, program_id, sys_id, asset_code, req.filename, req.filename, actor, &ts[..10], parsed.len() as i64, open_cnt, naf_cnt],
    )?;
    record_audit(&tx, &actor, "stig.import_file", "stig", &chk_id, Some(&program_id), &format!("Imported {} rules from {} ({open_cnt} Open)", parsed.len(), req.filename))?;
    tx.commit()?;

    Ok((StatusCode::CREATED, Json(serde_json::json!({
        "checklist_id": chk_id,
        "total_rules": parsed.len(),
        "open_count": open_cnt,
        "naf_count": naf_cnt,
        "findings_created": findings_created,
    }))))
}

async fn list_stig_checklists(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<serde_json::Value>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, asset_code, title, version, imported_by, imported_at, total_rules, open_count, naf_count
         FROM stig_checklists WHERE program_id = ?1 ORDER BY imported_at DESC, id DESC",
    )?;
    let rows = stmt
        .query_map([&program_id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "asset_code": r.get::<_, String>(1)?,
                "title": r.get::<_, String>(2)?,
                "version": r.get::<_, String>(3)?,
                "imported_by": r.get::<_, String>(4)?,
                "imported_at": r.get::<_, String>(5)?,
                "total_rules": r.get::<_, i64>(6)?,
                "open_count": r.get::<_, i64>(7)?,
                "naf_count": r.get::<_, i64>(8)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

fn xml_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

pub(crate) async fn export_stig_ckl(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Response> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status, finding_details, comments, updated_at
         FROM stig_rules WHERE program_id = ?1 ORDER BY vuln_id",
    )?;
    let rules = stmt.query_map([&program_id], map_stig)?.collect::<rusqlite::Result<Vec<_>>>()?;
    let mut xml = String::from("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<CHECKLIST>\n  <STIGS>\n    <iSTIG>\n      <STIG_INFO><SI_DATA><SID_NAME>title</SID_NAME><SID_DATA>Project Pixie Dust Exported Checklist</SID_DATA></SI_DATA></STIG_INFO>\n");
    for r in rules {
        let sev = match r.severity.as_str() {
            "CAT I" => "high",
            "CAT III" => "low",
            _ => "medium",
        };
        let status = match r.status.as_str() {
            "Not a Finding" => "NotAFinding",
            "Not Applicable" => "Not_Applicable",
            "Open" => "Open",
            _ => "Not_Reviewed",
        };
        xml.push_str(&format!(
            "      <VULN>\n\
             <STIG_DATA><VULN_ATTRIBUTE>Vuln_Num</VULN_ATTRIBUTE><ATTRIBUTE_DATA>{}</ATTRIBUTE_DATA></STIG_DATA>\n\
             <STIG_DATA><VULN_ATTRIBUTE>Severity</VULN_ATTRIBUTE><ATTRIBUTE_DATA>{sev}</ATTRIBUTE_DATA></STIG_DATA>\n\
             <STIG_DATA><VULN_ATTRIBUTE>Rule_ID</VULN_ATTRIBUTE><ATTRIBUTE_DATA>{}</ATTRIBUTE_DATA></STIG_DATA>\n\
             <STIG_DATA><VULN_ATTRIBUTE>Rule_Title</VULN_ATTRIBUTE><ATTRIBUTE_DATA>{}</ATTRIBUTE_DATA></STIG_DATA>\n\
             <STATUS>{status}</STATUS>\n\
             <FINDING_DETAILS>{}</FINDING_DETAILS>\n\
             <COMMENTS>{}</COMMENTS>\n\
             </VULN>\n",
            xml_escape(&r.vuln_id),
            xml_escape(&r.rule_id),
            xml_escape(&r.title),
            xml_escape(&r.finding_details),
            xml_escape(&r.comments),
        ));
    }
    xml.push_str("    </iSTIG>\n  </STIGS>\n</CHECKLIST>\n");
    Ok(Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/xml; charset=utf-8")
        .header(header::CONTENT_DISPOSITION, format!("attachment; filename=\"{program_id}-checklist.ckl\""))
        .body(axum::body::Body::from(xml))
        .unwrap())
}

async fn list_poam_milestones(
    State(state): State<AppState>,
    Path(poam_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db();
    let milestones: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT id, seq, title, due_date, status, owner, completed_at
             FROM poam_milestones WHERE poam_id = ?1 ORDER BY seq ASC",
        )?;
        st.query_map([&poam_id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "seq": r.get::<_, i64>(1)?,
                "title": r.get::<_, String>(2)?,
                "due_date": r.get::<_, String>(3)?,
                "status": r.get::<_, String>(4)?,
                "owner": r.get::<_, String>(5)?,
                "completed_at": r.get::<_, String>(6)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let slips: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT id, previous_date, new_date, reason, changed_by, changed_at
             FROM poam_date_slips WHERE poam_id = ?1 ORDER BY changed_at DESC",
        )?;
        st.query_map([&poam_id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "previous_date": r.get::<_, String>(1)?,
                "new_date": r.get::<_, String>(2)?,
                "reason": r.get::<_, String>(3)?,
                "changed_by": r.get::<_, String>(4)?,
                "changed_at": r.get::<_, String>(5)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    Ok(Json(serde_json::json!({ "milestones": milestones, "slips": slips })))
}

#[derive(Deserialize)]
pub(crate) struct AddMilestoneReq {
    pub(crate) title: String,
    pub(crate) due_date: Option<String>,
    pub(crate) owner: Option<String>,
}

pub(crate) async fn add_poam_milestone(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(poam_id): Path<String>,
    Json(req): Json<AddMilestoneReq>,
) -> AppResult<(StatusCode, Json<serde_json::Value>)> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let (program_id, poam_code): (String, String) = db
        .query_row(
            "SELECT program_id, code FROM poam_items WHERE id = ?1",
            [&poam_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound("POA&M item not found".into()))?;
    let max_seq: i64 = db.query_row("SELECT COALESCE(MAX(seq), 0) FROM poam_milestones WHERE poam_id = ?1", [&poam_id], |r| r.get(0))?;
    let id = state.next_id("pms");
    let seq = max_seq + 1;
    let due = req.due_date.unwrap_or_else(|| today_plus_days(14));
    let owner = req.owner.unwrap_or_else(|| actor.clone());
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO poam_milestones (id, poam_id, seq, title, due_date, status, owner, completed_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 'Open', ?6, '')",
        params![id, poam_id, seq, req.title, due, owner],
    )?;
    record_audit(
        &tx,
        &actor,
        "poam.milestone.create",
        "poam",
        &poam_id,
        Some(&program_id),
        &format!("Added milestone #{seq} to {poam_code}: {}", req.title),
    )?;
    tx.commit()?;
    Ok((StatusCode::CREATED, Json(serde_json::json!({ "id": id, "seq": seq, "title": req.title, "due_date": due, "status": "Open", "owner": owner }))))
}

#[derive(Deserialize)]
struct UpdateMilestoneReq {
    status: String,
}

async fn update_poam_milestone(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(mid): Path<String>,
    Json(req): Json<UpdateMilestoneReq>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let (poam_id, program_id, poam_code, title): (String, String, String, String) = db
        .query_row(
            "SELECT m.poam_id, p.program_id, p.code, m.title
             FROM poam_milestones m JOIN poam_items p ON p.id = m.poam_id
             WHERE m.id = ?1",
            [&mid],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound("POA&M milestone not found".into()))?;
    let cat = if req.status.eq_ignore_ascii_case("Completed") { today_plus_days(0) } else { String::new() };
    let tx = db.transaction()?;
    let rows = tx.execute(
        "UPDATE poam_milestones SET status = ?1, completed_at = ?2 WHERE id = ?3",
        params![req.status, cat, mid],
    )?;
    if rows == 0 {
        return Err(AppError::NotFound("POA&M milestone not found".into()));
    }
    record_audit(
        &tx,
        &actor,
        "poam.milestone.update",
        "poam",
        &poam_id,
        Some(&program_id),
        &format!("Updated milestone \"{title}\" on {poam_code} -> {}", req.status),
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

async fn export_poam_oscal(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Response> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner, due_date, milestones, resources, created_at
         FROM poam_items WHERE program_id = ?1 ORDER BY code",
    )?;
    let items = stmt.query_map([&program_id], map_poam)?.collect::<rusqlite::Result<Vec<_>>>()?;
    let oscal = serde_json::json!({
        "plan-of-action-and-milestones": {
            "uuid": format!("poam-{program_id}"),
            "metadata": {
                "title": format!("{program_id} Plan of Action and Milestones (OSCAL 1.1.2)"),
                "last-modified": now_iso(),
                "version": "1.0",
                "oscal-version": "1.1.2"
            },
            "poam-items": items.iter().map(|p| serde_json::json!({
                "uuid": p.id,
                "title": p.title,
                "description": format!("Code: {} · Control: {} · Status: {} · Due: {} · Milestones: {}", p.code, p.control_code, p.status, p.due_date, p.milestones),
            })).collect::<Vec<_>>()
        }
    });
    let body = serde_json::to_string_pretty(&oscal).unwrap_or_default();
    Ok(Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
        .header(header::CONTENT_DISPOSITION, format!("attachment; filename=\"{program_id}-oscal-poam.json\""))
        .body(axum::body::Body::from(body))
        .unwrap())
}

async fn list_risk_acceptances(
    State(state): State<AppState>,
    Path(risk_id): Path<String>,
) -> AppResult<Json<Vec<serde_json::Value>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, step_role, actor, decision, rationale, expires_on, decided_at
         FROM risk_acceptances WHERE risk_id = ?1 ORDER BY decided_at ASC",
    )?;
    let rows = stmt
        .query_map([&risk_id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "step_role": r.get::<_, String>(1)?,
                "actor": r.get::<_, String>(2)?,
                "decision": r.get::<_, String>(3)?,
                "rationale": r.get::<_, String>(4)?,
                "expires_on": r.get::<_, String>(5)?,
                "decided_at": r.get::<_, String>(6)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

#[derive(Deserialize)]
struct SubmitRiskAcceptReq {
    step_role: String,
    decision: String,
    rationale: Option<String>,
    expires_on: Option<String>,
}

async fn submit_risk_acceptance(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(risk_id): Path<String>,
    Json(req): Json<SubmitRiskAcceptReq>,
) -> AppResult<(StatusCode, Json<serde_json::Value>)> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let pid: String = db.query_row("SELECT program_id FROM risks WHERE id = ?1", [&risk_id], |r| r.get(0))?;
    let aid = state.next_id("rka");
    let ts = now_iso();
    let rat = req.rationale.unwrap_or_default();
    let exp = req.expires_on.unwrap_or_else(|| today_plus_days(180));
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO risk_acceptances (id, risk_id, program_id, step_role, actor, decision, rationale, expires_on, decided_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![aid, risk_id, pid, req.step_role, actor, req.decision, rat, exp, ts],
    )?;
    if req.step_role.eq_ignore_ascii_case("AO") && req.decision.starts_with("Accepted") {
        tx.execute(
            "UPDATE risks SET status = 'Accepted', ao_decision = ?1, accepted_until = ?2 WHERE id = ?3",
            params![req.decision, exp, risk_id],
        )?;
    } else if req.step_role.eq_ignore_ascii_case("ISSM") {
        tx.execute(
            "UPDATE risks SET status = 'Pending AO' WHERE id = ?1 AND status = 'Open'",
            [&risk_id],
        )?;
    }
    record_audit(&tx, &actor, "risk.accept_step", "risk", &risk_id, Some(&pid), &format!("{} {} risk ({})", req.step_role, req.decision, aid))?;
    tx.commit()?;
    Ok((StatusCode::CREATED, Json(serde_json::json!({
        "id": aid,
        "step_role": req.step_role,
        "actor": actor,
        "decision": req.decision,
        "expires_on": exp,
        "decided_at": ts,
    }))))
}
