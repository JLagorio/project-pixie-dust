use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    routing::{get, patch, post},
    Json, Router,
};
use rusqlite::params;
use serde::Deserialize;

use crate::db::seed::seed_program_starters;
use crate::error::{AppError, AppResult};
use crate::models::{
    CreateProgramReq, CreateSystemReq, DecideGateReq, LifecycleGate, Program, ProgramOverview,
    ProgramSummaryRow, SystemRecord, UpdateProgramReq, UpdateSystemReq,
};
use crate::services::assurance::{
    build_program_overview, load_program_summaries, map_gate, map_program, map_system,
};
use crate::state::{actor_from_headers, next_code_seq, now_iso, record_audit, AppState};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/programs", get(list_programs).post(create_program))
        .route(
            "/api/programs/{id}",
            get(get_program).patch(update_program).delete(delete_program),
        )
        .route("/api/programs/{id}/overview", get(get_overview))
        .route(
            "/api/programs/{id}/systems",
            get(list_systems).post(create_system),
        )
        .route("/api/systems/{id}", patch(update_system).delete(delete_system))
        .route("/api/programs/{id}/gates", get(list_gates))
        .route("/api/gates/{id}/decide", post(decide_gate))
        .route("/api/gates/{id}/details", get(get_gate_details))
        .route("/api/gates/{id}/sign", post(sign_gate_role))
}

#[derive(Deserialize)]
pub(crate) struct ProgramQuery {
    include_archived: Option<bool>,
}

pub(crate) async fn list_programs(
    State(state): State<AppState>,
    Query(q): Query<ProgramQuery>,
) -> AppResult<Json<Vec<ProgramSummaryRow>>> {
    let db = state.db();
    let rows = load_program_summaries(&db, q.include_archived.unwrap_or(false))?;
    Ok(Json(rows))
}

async fn get_program(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<Program>> {
    let db = state.db();
    let p = db.query_row(
        "SELECT id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at, business_line, sponsor, start_date, target_date
         FROM programs WHERE id = ?1 OR code = ?1",
        [&id],
        map_program,
    )?;
    Ok(Json(p))
}

pub(crate) async fn get_overview(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<ProgramOverview>> {
    let db = state.db();
    Ok(Json(build_program_overview(&db, &id)?))
}

pub(crate) async fn create_program(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateProgramReq>,
) -> AppResult<(StatusCode, Json<Program>)> {
    let code = req.code.trim().to_uppercase();
    let name = req.name.trim().to_string();
    if code.is_empty() || name.is_empty() {
        return Err(AppError::BadRequest("Program code and name are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let host = req.host.unwrap_or_else(|| "Mission Enclave".into());
    let acq_phase = req.acq_phase.unwrap_or_else(|| "TMRR".into());
    let rmf_step = req.rmf_step.unwrap_or_else(|| "Prepare".into());
    let conf = req.confidentiality.unwrap_or_else(|| "Moderate".into());
    let integ = req.integrity.unwrap_or_else(|| "Moderate".into());
    let avail = req.availability.unwrap_or_else(|| "Moderate".into());
    let owner = req.owner.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| actor.clone());
    let desc = req.description.unwrap_or_default();
    let id = state.next_id("PRG");
    let ts = now_iso();

    let mut db = state.db();
    let dup: i64 = db.query_row(
        "SELECT COUNT(*) FROM programs WHERE UPPER(code) = UPPER(?1)",
        [&code],
        |r| r.get(0),
    )?;
    if dup > 0 {
        return Err(AppError::Conflict(format!("Program code {code} already exists")));
    }

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO programs (id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'Active', ?11, 0, ?12, ?12)",
        params![id, code, name, host, acq_phase, rmf_step, conf, integ, avail, owner, desc, ts],
    )?;
    seed_program_starters(&tx, &id, &code, &name, &host, &owner, &conf, &integ, &avail)?;
    record_audit(
        &tx,
        &actor,
        "program.create",
        "program",
        &id,
        Some(&id),
        &format!("Created program {code} · {name}"),
    )?;
    tx.commit()?;

    let created = db.query_row(
        "SELECT id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at, business_line, sponsor, start_date, target_date
         FROM programs WHERE id = ?1",
        [&id],
        map_program,
    )?;
    Ok((StatusCode::CREATED, Json(created)))
}

async fn update_program(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateProgramReq>,
) -> AppResult<Json<Program>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let existing = db.query_row(
        "SELECT id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at, business_line, sponsor, start_date, target_date
         FROM programs WHERE id = ?1 OR code = ?1",
        [&id],
        map_program,
    )?;
    let ts = now_iso();
    let code = req.code.map(|s| s.trim().to_uppercase()).filter(|s| !s.is_empty()).unwrap_or(existing.code);
    let name = req.name.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()).unwrap_or(existing.name);
    let host = req.host.unwrap_or(existing.host);
    let acq_phase = req.acq_phase.unwrap_or(existing.acq_phase);
    let rmf_step = req.rmf_step.unwrap_or(existing.rmf_step);
    let confidentiality = req.confidentiality.unwrap_or(existing.confidentiality);
    let integrity = req.integrity.unwrap_or(existing.integrity);
    let availability = req.availability.unwrap_or(existing.availability);
    let owner = req.owner.unwrap_or(existing.owner);
    let status = req.status.unwrap_or(existing.status);
    let description = req.description.unwrap_or(existing.description);
    let archived = if req.archived.unwrap_or(existing.archived) { 1i64 } else { 0i64 };
    let business_line = req.business_line.unwrap_or(existing.business_line);
    let sponsor = req.sponsor.unwrap_or(existing.sponsor);
    let start_date = req.start_date.unwrap_or(existing.start_date);
    let target_date = req.target_date.unwrap_or(existing.target_date);

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE programs SET code=?1, name=?2, host=?3, acq_phase=?4, rmf_step=?5, confidentiality=?6, integrity=?7, availability=?8, owner=?9, status=?10, description=?11, archived=?12, business_line=?13, sponsor=?14, start_date=?15, target_date=?16, updated_at=?17 WHERE id=?18",
        params![code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, business_line, sponsor, start_date, target_date, ts, existing.id],
    )?;
    record_audit(
        &tx,
        &actor,
        "program.update",
        "program",
        &existing.id,
        Some(&existing.id),
        &format!("Updated settings for {code} · {name}"),
    )?;
    tx.commit()?;

    let updated = db.query_row(
        "SELECT id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at, business_line, sponsor, start_date, target_date
         FROM programs WHERE id = ?1",
        [&existing.id],
        map_program,
    )?;
    Ok(Json(updated))
}

async fn delete_program(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let existing = db.query_row(
        "SELECT id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at, business_line, sponsor, start_date, target_date
         FROM programs WHERE id = ?1 OR code = ?1",
        [&id],
        map_program,
    )?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM ai_drafts WHERE program_id = ?1", [&existing.id])?;
    tx.execute("DELETE FROM ai_runs WHERE program_id = ?1", [&existing.id])?;
    tx.execute("DELETE FROM reports WHERE program_id = ?1", [&existing.id])?;
    tx.execute("DELETE FROM tasks WHERE program_id = ?1", [&existing.id])?;
    tx.execute("DELETE FROM programs WHERE id = ?1", [&existing.id])?;
    record_audit(
        &tx,
        &actor,
        "program.delete",
        "program",
        &existing.id,
        None,
        &format!("Deleted program {} · {}", existing.code, existing.name),
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

async fn list_systems(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<Vec<SystemRecord>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status
         FROM systems WHERE program_id = ?1 ORDER BY CASE WHEN parent_system_id='' THEN 0 ELSE 1 END, created_at ASC",
    )?;
    let rows = stmt
        .query_map([&id], map_system)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

pub(crate) async fn create_system(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateSystemReq>,
) -> AppResult<(StatusCode, Json<SystemRecord>)> {
    let name = req.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::BadRequest("System name is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let sys_id = state.next_id("SYS");
    let kind = req.kind.unwrap_or_else(|| "Subsystem".into());
    let baseline = req
        .baseline_name
        .unwrap_or_else(|| "NIST SP 800-53 Rev 5 High".into());
    let owner = req
        .owner
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| actor.clone());
    let status = req.status.unwrap_or_else(|| "Active".into());
    let desc = req.description.unwrap_or_default();
    let parent_system_id = req.parent_system_id.unwrap_or_default().trim().to_string();
    let product_id = req.product_id.unwrap_or_default().trim().to_string();
    let boundary_status = req
        .boundary_status
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "In Boundary".into());
    let assessment_status = req
        .assessment_status
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "In Assessment".into());
    let seed_from_product = req.seed_from_product.unwrap_or(false);
    let ts = now_iso();

    let mut db = state.db();
    let tx = db.transaction()?;
    let code = match req.code.filter(|s| !s.trim().is_empty()) {
        Some(c) => c.trim().to_uppercase(),
        None => next_code_seq(&tx, "systems", Some(&program_id), "SYS", 1)?,
    };
    tx.execute(
        "INSERT INTO systems (id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
        params![
            sys_id,
            program_id,
            code,
            name,
            kind,
            baseline,
            owner,
            status,
            desc,
            ts,
            boundary_status,
            parent_system_id,
            product_id,
            assessment_status
        ],
    )?;

    if seed_from_product && !product_id.is_empty() && parent_system_id.is_empty() {
        let elements: Vec<(String, String, String, String)> = {
            let mut est = tx.prepare(
                "SELECT code, name, kind, description FROM product_elements WHERE product_id = ?1 ORDER BY rowid ASC",
            )?;
            est.query_map([&product_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        let default_sub_id = state.next_id("SUB");
        let sub_code = next_code_seq(&tx, "systems", Some(&program_id), "SUB", 1)?;
        tx.execute(
            "INSERT INTO systems (id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status)
             VALUES (?1, ?2, ?3, ?4, 'Subsystem', ?5, ?6, 'Active', ?7, ?8, 'In Boundary', ?9, '', 'In Assessment')",
            params![
                default_sub_id,
                program_id,
                sub_code,
                format!("{code} Core Subsystem"),
                baseline,
                owner,
                format!("Auto-decomposed from product {product_id}"),
                ts,
                sys_id
            ],
        )?;
        for (idx, (el_code, el_name, el_kind, el_desc)) in elements.into_iter().enumerate() {
            if el_kind.to_lowercase().contains("subsystem") {
                let child_sub_id = state.next_id("SUB");
                tx.execute(
                    "INSERT INTO systems (id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'Active', ?8, ?9, 'In Boundary', ?10, '', 'In Assessment')",
                    params![child_sub_id, program_id, format!("{code}-{el_code}"), el_name, el_kind, baseline, owner, el_desc, ts, sys_id],
                )?;
            } else {
                let ast_id = state.next_id("ast");
                let lru_code = format!("{el_code}-{:02}", idx + 1);
                tx.execute(
                    "INSERT INTO inventory_assets (id, program_id, code, name, asset_type, vendor, version, enclave, sbom_status, owner, status, updated_at, system_id, sha256)
                     VALUES (?1, ?2, ?3, ?4, ?5, 'Equinox Defense', '1.0.0', ?6, 'Verified', ?7, 'Active', ?8, ?9, '')",
                    params![ast_id, program_id, lru_code, el_name, el_kind, code, owner, ts, default_sub_id],
                )?;
                let sw_id = state.next_id("sw");
                tx.execute(
                    "INSERT INTO lru_software_artifacts (id, program_id, system_id, asset_id, code, name, artifact_kind, version, target_version, component_id, sha256, sbom_format, sbom_status, sbom_generated_at, supplier, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'Firmware', '1.0.0', '', '', '', 'CycloneDX 1.5', 'Verified', ?7, 'Equinox Defense', ?7)",
                    params![sw_id, program_id, default_sub_id, ast_id, format!("SW-{el_code}"), format!("{el_name} Firmware"), ts],
                )?;
            }
        }
    }

    record_audit(
        &tx,
        &actor,
        "system.create",
        "system",
        &sys_id,
        Some(&program_id),
        &format!("Added system {code} · {name}"),
    )?;
    tx.commit()?;

    let created = db.query_row(
        "SELECT id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status FROM systems WHERE id = ?1",
        [&sys_id],
        map_system,
    )?;
    Ok((StatusCode::CREATED, Json(created)))
}

pub(crate) async fn update_system(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateSystemReq>,
) -> AppResult<Json<SystemRecord>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let mut cur = db.query_row(
        "SELECT id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status FROM systems WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
        [&id],
        map_system,
    )?;
    if let Some(v) = req.code.filter(|s| !s.trim().is_empty()) {
        cur.code = v.trim().to_uppercase();
    }
    if let Some(v) = req.name.filter(|s| !s.trim().is_empty()) {
        cur.name = v.trim().to_string();
    }
    if let Some(v) = req.kind {
        cur.kind = v;
    }
    if let Some(v) = req.baseline_name {
        cur.baseline_name = v;
    }
    if let Some(v) = req.owner {
        cur.owner = v;
    }
    if let Some(v) = req.status {
        cur.status = v;
    }
    if let Some(v) = req.description {
        cur.description = v;
    }
    if let Some(v) = req.parent_system_id {
        cur.parent_system_id = v;
    }
    if let Some(v) = req.product_id {
        cur.product_id = v;
    }
    if let Some(v) = req.boundary_status {
        cur.boundary_status = v;
    }
    if let Some(v) = req.assessment_status {
        cur.assessment_status = v;
    }

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE systems SET code=?1, name=?2, kind=?3, baseline_name=?4, owner=?5, status=?6, description=?7, parent_system_id=?8, product_id=?9, boundary_status=?10, assessment_status=?11 WHERE id=?12",
        params![
            cur.code,
            cur.name,
            cur.kind,
            cur.baseline_name,
            cur.owner,
            cur.status,
            cur.description,
            cur.parent_system_id,
            cur.product_id,
            cur.boundary_status,
            cur.assessment_status,
            cur.id
        ],
    )?;
    record_audit(
        &tx,
        &actor,
        "system.update",
        "system",
        &cur.id,
        Some(&cur.program_id),
        &format!("Updated system {} ({})", cur.name, cur.status),
    )?;
    tx.commit()?;
    Ok(Json(cur))
}

async fn delete_system(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let sys = db.query_row(
        "SELECT id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status FROM systems WHERE id = ?1",
        [&id],
        map_system,
    )?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM systems WHERE id = ?1", [&id])?;
    record_audit(
        &tx,
        &actor,
        "system.delete",
        "system",
        &id,
        Some(&sys.program_id),
        &format!("Removed system {} · {}", sys.code, sys.name),
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

async fn list_gates(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<LifecycleGate>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, seq, code, name, phase, status, owner, due_date, decided_by, decided_at, decision_type, conditions, criteria_json
         FROM lifecycle_gates WHERE program_id = ?1 ORDER BY seq ASC",
    )?;
    let rows = stmt
        .query_map([&program_id], map_gate)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

pub(crate) async fn decide_gate(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<DecideGateReq>,
) -> AppResult<Json<LifecycleGate>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let gate = db.query_row(
        "SELECT id, program_id, seq, code, name, phase, status, owner, due_date, decided_by, decided_at, decision_type, conditions, criteria_json
         FROM lifecycle_gates WHERE id = ?1",
        [&id],
        map_gate,
    )?;
    let ts = now_iso();
    let dec_type = req.decision_type.unwrap_or_else(|| req.status.clone());
    let conditions = req.conditions.unwrap_or_default();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE lifecycle_gates SET status=?1, decided_by=?2, decided_at=?3, decision_type=?4, conditions=?5 WHERE id=?6",
        params![req.status, actor, ts, dec_type, conditions, id],
    )?;
    if req.status.eq_ignore_ascii_case("Approved") {
        let phase_rank = |p: &str| -> i64 {
            match p.to_lowercase().as_str() {
                "msa" => 0,
                "tmrr" => 1,
                "emd" => 2,
                "test" => 3,
                "production & deployment" | "ops" | "o&s" => 4,
                _ => 2,
            }
        };
        let step = match gate.code.as_str() {
            "SRR" | "SFR" => "Select",
            "PDR" | "CDR" => "Implement",
            "TRR" => "Assess",
            "IATT" | "ATO" => "Authorize",
            "IOC" => "Monitor",
            _ => "Assess",
        };
        let cur_phase: String = tx
            .query_row(
                "SELECT acq_phase FROM programs WHERE id = ?1",
                [&gate.program_id],
                |r| r.get(0),
            )
            .unwrap_or_default();
        if phase_rank(&gate.phase) >= phase_rank(&cur_phase) {
            tx.execute(
                "UPDATE programs SET acq_phase = ?1, rmf_step = ?2, updated_at = ?3 WHERE id = ?4",
                params![gate.phase, step, ts, gate.program_id],
            )?;
        }
    }
    record_audit(
        &tx,
        &actor,
        "gate.decide",
        "gate",
        &id,
        Some(&gate.program_id),
        &format!("{} gate {} ({})", dec_type, gate.code, gate.name),
    )?;
    tx.commit()?;

    let updated = db.query_row(
        "SELECT id, program_id, seq, code, name, phase, status, owner, due_date, decided_by, decided_at, decision_type, conditions, criteria_json
         FROM lifecycle_gates WHERE id = ?1",
        [&id],
        map_gate,
    )?;
    Ok(Json(updated))
}

async fn get_gate_details(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db();
    let approvals: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT id, rmf_role, approver, status, comment, decided_at
             FROM gate_approvals WHERE gate_id = ?1 ORDER BY decided_at DESC",
        )?;
        st.query_map([&id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "rmf_role": r.get::<_, String>(1)?,
                "approver": r.get::<_, String>(2)?,
                "status": r.get::<_, String>(3)?,
                "comment": r.get::<_, String>(4)?,
                "decided_at": r.get::<_, String>(5)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let outcomes: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT go.id, go.outcome_code, COALESCE(r.title, go.outcome_code), COALESCE(r.process_title, ''), go.status, go.evidence_note
             FROM gate_outcomes go
             LEFT JOIN ref_sse_outcomes r ON r.code = go.outcome_code
             WHERE go.gate_id = ?1 ORDER BY go.outcome_code",
        )?;
        st.query_map([&id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "outcome_code": r.get::<_, String>(1)?,
                "title": r.get::<_, String>(2)?,
                "process_title": r.get::<_, String>(3)?,
                "status": r.get::<_, String>(4)?,
                "evidence_note": r.get::<_, String>(5)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    Ok(Json(serde_json::json!({
        "gate_id": id,
        "approvals": approvals,
        "outcomes": outcomes,
    })))
}

#[derive(Deserialize)]
pub(crate) struct SignGateRoleReq {
    pub(crate) rmf_role: String,
    pub(crate) status: String,
    pub(crate) comment: Option<String>,
    pub(crate) decision_type: Option<String>,
    pub(crate) outcome_code: Option<String>,
}

pub(crate) async fn sign_gate_role(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<SignGateRoleReq>,
) -> AppResult<Json<serde_json::Value>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let gate = db.query_row(
        "SELECT id, program_id, seq, code, name, phase, status, owner, due_date, decided_by, decided_at, decision_type, conditions, criteria_json
         FROM lifecycle_gates WHERE id = ?1",
        [&id],
        map_gate,
    )?;
    let ts = now_iso();
    let app_id = state.next_id("ga");
    let comment = req.comment.unwrap_or_default();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO gate_approvals (id, gate_id, program_id, rmf_role, approver, status, comment, decided_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![app_id, id, gate.program_id, req.rmf_role, actor, req.status, comment, ts],
    )?;

    if let Some(oc) = req.outcome_code.as_deref().filter(|s| !s.trim().is_empty()) {
        let oid = state.next_id("goc");
        tx.execute(
            "INSERT INTO gate_outcomes (id, gate_id, outcome_code, status, evidence_note)
             VALUES (?1, ?2, ?3, 'Verified', ?4)",
            params![oid, id, oc.trim(), comment],
        )?;
    }

    if req.status.eq_ignore_ascii_case("Approved")
        && (req.rmf_role.contains("AO")
            || gate.code.eq_ignore_ascii_case("IATT")
            || gate.code.eq_ignore_ascii_case("ATO"))
    {
        let dec_id = state.next_id("authdec");
        let dec_type = req.decision_type.unwrap_or_else(|| {
            if gate.code.eq_ignore_ascii_case("IATT") {
                "IATT".into()
            } else {
                "ATO".into()
            }
        });
        let issued = &ts[..10];
        let expires = crate::state::today_plus_days(if dec_type == "IATT" { 90 } else { 1095 });
        tx.execute(
            "INSERT INTO authorization_decisions (id, program_id, gate_id, decision_type, status, ao_name, issued_on, expires_on, conditions_summary, created_at)
             VALUES (?1, ?2, ?3, ?4, 'Active', ?5, ?6, ?7, ?8, ?9)",
            params![dec_id, gate.program_id, id, dec_type, actor, issued, expires, comment, ts],
        )?;
        tx.execute(
            "UPDATE authorization_packages SET decision_type=?1, decision_status='Authorized', ao_name=?2, issued_on=?3, expires_on=?4, readiness_pct=100, updated_at=?5 WHERE program_id=?6",
            params![dec_type, actor, issued, expires, ts, gate.program_id],
        )?;
    }

    record_audit(
        &tx,
        &actor,
        "gate.role_sign",
        "gate",
        &id,
        Some(&gate.program_id),
        &format!("{} signed {} ({}) as {}", actor, gate.code, req.status, req.rmf_role),
    )?;
    tx.commit()?;
    Ok(Json(serde_json::json!({ "id": app_id, "gate_id": id, "status": req.status, "rmf_role": req.rmf_role, "approver": actor })))
}
