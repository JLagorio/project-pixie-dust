use std::collections::{HashMap, HashSet};

use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    routing::{get, patch, post, put},
    Json, Router,
};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::models::{
    Control, CreateRequirementReq, Requirement, TraceChain, UpdateControlReq, UpdateRequirementReq,
};
use crate::services::assurance::{
    build_trace_chain, canonical_control_family, map_control, map_requirement,
    natural_control_sort_key, recalculate_program_control_statuses,
};
use crate::state::{actor_from_headers, next_code_seq, now_iso, record_audit, AppState};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/programs/{id}/controls", get(list_controls))
        .route("/api/programs/{id}/controls/summary", get(controls_summary))
        .route(
            "/api/programs/{id}/baseline/layers",
            get(get_baseline_layers).post(apply_baseline_layers),
        )
        .route("/api/programs/{id}/controls/tailor", post(tailor_control))
        .route("/api/programs/{id}/parameters/{param_id}", put(upsert_parameter_value))
        .route("/api/controls/{id}", patch(update_control))
        .route("/api/controls/{id}/responsibility", put(update_responsibility))
        .route("/api/controls/{id}/components", put(upsert_component_impl))
        .route("/api/controls/{id}/objectives/{obj_id}", put(upsert_objective_determination))
        .route("/api/programs/{id}/controls/{code}/trace", get(get_trace))
        .route(
            "/api/programs/{id}/requirements",
            get(list_requirements).post(create_requirement),
        )
        .route("/api/programs/{id}/requirements/bulk", post(bulk_create_requirements))
        .route("/api/requirements/{id}/objectives", put(set_requirement_objectives))
        .route(
            "/api/requirements/{id}",
            patch(update_requirement).delete(delete_requirement),
        )
}

async fn list_controls(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<Control>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let mut rows = stmt
        .query_map([&program_id], map_control)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    rows.sort_by_key(|c| natural_control_sort_key(&c.code));
    Ok(Json(rows))
}

pub(crate) async fn update_control(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateControlReq>,
) -> AppResult<Json<Control>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let existing = db.query_row(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE id = ?1",
        [&id],
        map_control,
    )?;
    let ts = now_iso();
    let baseline_status = req.baseline_status.unwrap_or(existing.baseline_status);
    let implementation_status = req.implementation_status.unwrap_or(existing.implementation_status);
    let assessment_status = req.assessment_status.unwrap_or(existing.assessment_status);
    let responsibility = req.responsibility.unwrap_or(existing.responsibility);
    let owner = req.owner.unwrap_or(existing.owner);
    let narrative = req.narrative.unwrap_or(existing.narrative);
    let param_values_updated = req.parameter_values.is_some();
    let parameter_values = req.parameter_values.unwrap_or(existing.parameter_values);

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE controls SET baseline_status=?1, implementation_status=?2, assessment_status=?3, responsibility=?4, owner=?5, narrative=?6, parameter_values=?7, updated_at=?8 WHERE id=?9",
        params![baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, ts, id],
    )?;
    if param_values_updated {
        let trimmed = parameter_values.trim();
        if trimmed.is_empty() {
            tx.execute(
                "DELETE FROM program_parameter_values WHERE program_id = ?1 AND UPPER(control_code) = UPPER(?2)",
                params![&existing.program_id, &existing.code],
            )?;
        } else {
            let mut matched_kv = false;
            for part in trimmed.split(';') {
                if let Some((k, v)) = part.split_once('=') {
                    let pid = k.trim();
                    let val = v.trim();
                    if !pid.is_empty() {
                        matched_kv = true;
                        let pid_row = format!("{}-odp-{pid}", existing.program_id);
                        tx.execute(
                            "INSERT INTO program_parameter_values (id, program_id, control_code, param_id, value_text, updated_by, updated_at)
                             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                             ON CONFLICT(program_id, param_id) DO UPDATE SET value_text = excluded.value_text, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
                            params![pid_row, &existing.program_id, &existing.code, pid, val, &actor, &ts],
                        )?;
                    }
                }
            }
            if !matched_kv
                && let Ok(Some(first_pid)) = tx
                    .query_row(
                        "SELECT param_id FROM ref_parameters WHERE UPPER(control_code) = UPPER(?1) ORDER BY param_id LIMIT 1",
                        [&existing.code],
                        |r| r.get::<_, String>(0),
                    )
                    .optional()
            {
                let pid_row = format!("{}-odp-{first_pid}", existing.program_id);
                tx.execute(
                    "INSERT INTO program_parameter_values (id, program_id, control_code, param_id, value_text, updated_by, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                     ON CONFLICT(program_id, param_id) DO UPDATE SET value_text = excluded.value_text, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
                    params![pid_row, &existing.program_id, &existing.code, first_pid, trimmed, &actor, &ts],
                )?;
            }
        }
    }
    record_audit(
        &tx,
        &actor,
        "control.update",
        "control",
        &id,
        Some(&existing.program_id),
        &format!("Updated control {} ({} · {})", existing.code, implementation_status, assessment_status),
    )?;
    tx.commit()?;

    let updated = db.query_row(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE id = ?1",
        [&id],
        map_control,
    )?;
    Ok(Json(updated))
}

pub(crate) async fn get_trace(
    State(state): State<AppState>,
    Path((program_id, code)): Path<(String, String)>,
) -> AppResult<Json<TraceChain>> {
    let db = state.db();
    Ok(Json(build_trace_chain(&db, &program_id, &code)?))
}

async fn list_requirements(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<Requirement>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
         FROM requirements WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let rows = stmt
        .query_map([&program_id], map_requirement)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

pub(crate) async fn create_requirement(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateRequirementReq>,
) -> AppResult<(StatusCode, Json<Requirement>)> {
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::BadRequest("Requirement title is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let id = state.next_id("req");
    let statement = req.statement.unwrap_or_default();
    let allocated_to = req.allocated_to.unwrap_or_else(|| "System Enclave".into());
    let control_codes = req.control_codes.unwrap_or_default();
    let ctls_json = serde_json::to_string(&control_codes).unwrap_or_else(|_| "[]".into());
    let owner = req
        .owner
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| actor.clone());
    let status = req.status.unwrap_or_else(|| "Approved".into());
    let ts = now_iso();

    let tx = db.transaction()?;
    let code = match req.code.map(|s| s.trim().to_uppercase()).filter(|s| !s.is_empty()) {
        Some(c) => c,
        None => next_code_seq(&tx, "requirements", Some(&program_id), "REQ", 110)?,
    };
    tx.execute(
        "INSERT INTO requirements (id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![id, program_id, code, title, statement, allocated_to, ctls_json, owner, status, ts],
    )?;
    for cc in &control_codes {
        let up = cc.trim().to_uppercase();
        if up.is_empty() {
            continue;
        }
        let mid = format!("{id}-map-{up}");
        tx.execute(
            "INSERT OR IGNORE INTO requirement_control_mappings (id, requirement_id, program_id, control_code, objective_id)
             VALUES (?1, ?2, ?3, ?4, '')",
            params![mid, id, program_id, up],
        )?;
        tx.execute(
            "UPDATE controls SET assessment_status = 'No evidence', updated_at = ?1
             WHERE program_id = ?2 AND UPPER(code) = UPPER(?3) AND assessment_status = 'No requirement'",
            params![ts, program_id, up],
        )?;
    }
    record_audit(
        &tx,
        &actor,
        "requirement.create",
        "requirement",
        &id,
        Some(&program_id),
        &format!("Created {code} · {title}"),
    )?;
    tx.commit()?;
    recalculate_program_control_statuses(&db, &program_id)?;

    let created = db.query_row(
        "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
         FROM requirements WHERE id = ?1",
        [&id],
        map_requirement,
    )?;
    Ok((StatusCode::CREATED, Json(created)))
}

pub(crate) async fn update_requirement(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateRequirementReq>,
) -> AppResult<Json<Requirement>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let existing = db.query_row(
        "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
         FROM requirements WHERE id = ?1",
        [&id],
        map_requirement,
    )?;
    let title = req.title.unwrap_or(existing.title);
    let statement = req.statement.unwrap_or(existing.statement);
    let allocated_to = req.allocated_to.unwrap_or(existing.allocated_to);
    let control_codes_updated = req.control_codes.is_some();
    let control_codes: Vec<String> = req
        .control_codes
        .unwrap_or(existing.control_codes)
        .into_iter()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    let ctls_json = serde_json::to_string(&control_codes).unwrap_or_else(|_| "[]".into());
    let owner = req.owner.unwrap_or(existing.owner);
    let status = req.status.unwrap_or(existing.status);

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE requirements SET title=?1, statement=?2, allocated_to=?3, control_codes=?4, owner=?5, status=?6 WHERE id=?7",
        params![title, statement, allocated_to, ctls_json, owner, status, id],
    )?;
    if control_codes_updated {
        let existing_maps: Vec<(String, String)> = {
            let mut st = tx.prepare(
                "SELECT id, UPPER(control_code) FROM requirement_control_mappings WHERE requirement_id = ?1",
            )?;
            st.query_map([&id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        for (mid, cc) in &existing_maps {
            if !control_codes.contains(cc) {
                tx.execute("DELETE FROM requirement_control_mappings WHERE id = ?1", [mid])?;
            }
        }
        for cc in &control_codes {
            let has_any: i64 = tx.query_row(
                "SELECT COUNT(*) FROM requirement_control_mappings WHERE requirement_id = ?1 AND UPPER(control_code) = UPPER(?2)",
                params![&id, cc],
                |r| r.get(0),
            )?;
            if has_any == 0 {
                let mid = format!("{id}-map-{cc}");
                tx.execute(
                    "INSERT OR IGNORE INTO requirement_control_mappings (id, requirement_id, program_id, control_code, objective_id)
                     VALUES (?1, ?2, ?3, ?4, '')",
                    params![mid, id, existing.program_id, cc],
                )?;
            }
        }
    }
    record_audit(
        &tx,
        &actor,
        "requirement.update",
        "requirement",
        &id,
        Some(&existing.program_id),
        &format!("Updated {} · {}", existing.code, title),
    )?;
    tx.commit()?;
    recalculate_program_control_statuses(&db, &existing.program_id)?;

    let updated = db.query_row(
        "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
         FROM requirements WHERE id = ?1",
        [&id],
        map_requirement,
    )?;
    Ok(Json(updated))
}

async fn delete_requirement(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let existing = db.query_row(
        "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
         FROM requirements WHERE id = ?1",
        [&id],
        map_requirement,
    )?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM requirements WHERE id = ?1", [&id])?;
    record_audit(
        &tx,
        &actor,
        "requirement.delete",
        "requirement",
        &id,
        Some(&existing.program_id),
        &format!("Deleted requirement {}", existing.code),
    )?;
    tx.commit()?;
    recalculate_program_control_statuses(&db, &existing.program_id)?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize)]
pub(crate) struct FamilySummary {
    pub(crate) family: String,
    pub(crate) total: usize,
    pub(crate) implemented: usize,
    pub(crate) satisfied: usize,
}

#[derive(Serialize)]
pub(crate) struct BaselineLayerRow {
    pub(crate) id: String,
    pub(crate) profile_id: String,
    pub(crate) name: String,
    pub(crate) kind: String,
    pub(crate) description: String,
    pub(crate) layer_order: i64,
    pub(crate) control_count: usize,
    pub(crate) applied_by: String,
    pub(crate) applied_at: String,
}

#[derive(Serialize)]
pub(crate) struct ControlsSummaryResp {
    pub(crate) program_id: String,
    pub(crate) total: usize,
    pub(crate) in_baseline: usize,
    pub(crate) tailored_in: usize,
    pub(crate) tailored_out: usize,
    pub(crate) implemented: usize,
    pub(crate) partially_implemented: usize,
    pub(crate) planned: usize,
    pub(crate) not_applicable: usize,
    pub(crate) satisfied: usize,
    pub(crate) partially_satisfied: usize,
    pub(crate) other_than_satisfied: usize,
    pub(crate) not_assessed: usize,
    pub(crate) families: Vec<FamilySummary>,
    pub(crate) baseline_layers: Vec<BaselineLayerRow>,
    pub(crate) component_coverage: Vec<serde_json::Value>,
}

fn load_baseline_layer_rows(db: &rusqlite::Connection, program_id: &str) -> AppResult<Vec<BaselineLayerRow>> {
    let mut stmt = db.prepare(
        "SELECT l.id, l.profile_id, COALESCE(p.name, l.profile_id), COALESCE(p.kind, 'Overlay'),
                COALESCE(p.description, ''), l.layer_order, COALESCE(p.control_codes_json, '[]'),
                l.applied_by, l.applied_at
         FROM program_baseline_layers l
         LEFT JOIN ref_profiles p ON p.id = l.profile_id
         WHERE l.program_id = ?1
         ORDER BY l.layer_order ASC",
    )?;
    let rows = stmt
        .query_map([program_id], |r| {
            let raw: String = r.get(6)?;
            let codes: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
            Ok(BaselineLayerRow {
                id: r.get(0)?,
                profile_id: r.get(1)?,
                name: r.get(2)?,
                kind: r.get(3)?,
                description: r.get(4)?,
                layer_order: r.get(5)?,
                control_count: codes.len(),
                applied_by: r.get(7)?,
                applied_at: r.get(8)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

pub(crate) async fn controls_summary(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<ControlsSummaryResp>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status,
                assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE program_id = ?1",
    )?;
    let controls = stmt
        .query_map([&program_id], map_control)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut fam_map: HashMap<String, (usize, usize, usize)> = HashMap::new();
    let mut in_baseline = 0usize;
    let mut tailored_in = 0usize;
    let mut tailored_out = 0usize;
    let mut implemented = 0usize;
    let mut partially_implemented = 0usize;
    let mut planned = 0usize;
    let mut not_applicable = 0usize;
    let mut satisfied = 0usize;
    let mut partially_satisfied = 0usize;
    let mut other_than_satisfied = 0usize;
    let mut not_assessed = 0usize;

    for c in &controls {
        match c.baseline_status.to_lowercase().as_str() {
            "tailored out" => tailored_out += 1,
            "tailored in" => tailored_in += 1,
            _ => in_baseline += 1,
        }
        let is_impl = c.implementation_status.eq_ignore_ascii_case("Implemented");
        let is_sat = c.assessment_status.eq_ignore_ascii_case("Satisfied");
        match c.implementation_status.to_lowercase().as_str() {
            "implemented" => implemented += 1,
            "partially implemented" => partially_implemented += 1,
            "not applicable" => not_applicable += 1,
            _ => planned += 1,
        }
        match c.assessment_status.to_lowercase().as_str() {
            "satisfied" => satisfied += 1,
            "partially satisfied" => partially_satisfied += 1,
            "other than satisfied" => other_than_satisfied += 1,
            _ => not_assessed += 1,
        }
        let e = fam_map.entry(c.family.clone()).or_insert((0, 0, 0));
        e.0 += 1;
        if is_impl {
            e.1 += 1;
        }
        if is_sat {
            e.2 += 1;
        }
    }

    let mut families: Vec<FamilySummary> = fam_map
        .into_iter()
        .map(|(family, (total, impl_c, sat_c))| FamilySummary {
            family,
            total,
            implemented: impl_c,
            satisfied: sat_c,
        })
        .collect();
    families.sort_by(|a, b| a.family.cmp(&b.family));

    let baseline_layers = load_baseline_layer_rows(&db, &program_id)?;

    // Component x family matrix summary
    let mut comp_stmt = db.prepare(
        "SELECT s.id, s.code, s.name, c.family, COUNT(DISTINCT c.id) as cnt,
                SUM(CASE WHEN cci.status = 'Implemented' THEN 1 ELSE 0 END) as impl_cnt
         FROM component_control_implementations cci
         JOIN systems s ON s.id = cci.system_id
         JOIN controls c ON c.id = cci.control_id
         WHERE cci.program_id = ?1
         GROUP BY s.id, s.code, s.name, c.family
         ORDER BY s.code, c.family",
    )?;
    let component_coverage: Vec<serde_json::Value> = comp_stmt
        .query_map([&program_id], |r| {
            Ok(serde_json::json!({
                "system_id": r.get::<_, String>(0)?,
                "system_code": r.get::<_, String>(1)?,
                "system_name": r.get::<_, String>(2)?,
                "family": r.get::<_, String>(3)?,
                "count": r.get::<_, i64>(4)?,
                "implemented": r.get::<_, i64>(5)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(Json(ControlsSummaryResp {
        program_id,
        total: controls.len(),
        in_baseline,
        tailored_in,
        tailored_out,
        implemented,
        partially_implemented,
        planned,
        not_applicable,
        satisfied,
        partially_satisfied,
        other_than_satisfied,
        not_assessed,
        families,
        baseline_layers,
        component_coverage,
    }))
}

async fn get_baseline_layers(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<BaselineLayerRow>>> {
    let db = state.db();
    Ok(Json(load_baseline_layer_rows(&db, &program_id)?))
}

#[derive(Deserialize)]
pub(crate) struct ApplyLayersReq {
    pub(crate) profile_ids: Vec<String>,
    pub(crate) dry_run: Option<bool>,
    pub(crate) prune: Option<bool>,
}

#[derive(Serialize)]
pub(crate) struct ApplyLayersResp {
    pub(crate) dry_run: bool,
    pub(crate) added: Vec<String>,
    pub(crate) removed: Vec<String>,
    pub(crate) unchanged_count: usize,
    pub(crate) total_target: usize,
    pub(crate) layers: Vec<BaselineLayerRow>,
}

pub(crate) async fn apply_baseline_layers(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<ApplyLayersReq>,
) -> AppResult<Json<ApplyLayersResp>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let dry_run = req.dry_run.unwrap_or(false);
    let prune = req.prune.unwrap_or(false);

    let mut target_codes: Vec<String> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    for pid in &req.profile_ids {
        let json_str: String = db
            .query_row(
                "SELECT control_codes_json FROM ref_profiles WHERE id = ?1",
                [pid],
                |r| r.get(0),
            )
            .map_err(|_| AppError::NotFound(format!("Profile '{pid}' not found")))?;
        let codes: Vec<String> = serde_json::from_str(&json_str).unwrap_or_default();
        for c in codes {
            let up = c.trim().to_uppercase();
            if seen.insert(up.clone()) {
                target_codes.push(up);
            }
        }
    }
    target_codes.sort_by_key(|c| natural_control_sort_key(c));

    let existing: Vec<(String, String, String)> = {
        let mut st = db.prepare(
            "SELECT id, UPPER(code), baseline_status FROM controls WHERE program_id = ?1",
        )?;
        st.query_map([&program_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };

    let existing_active: HashSet<String> = existing
        .iter()
        .filter(|(_, _, b)| !b.eq_ignore_ascii_case("Tailored out"))
        .map(|(_, c, _)| c.clone())
        .collect();
    let existing_all: HashMap<String, (String, String)> = existing
        .into_iter()
        .map(|(id, code, b)| (code, (id, b)))
        .collect();

    let added: Vec<String> = target_codes
        .iter()
        .filter(|c| !existing_active.contains(*c))
        .cloned()
        .collect();
    let removed: Vec<String> = existing_active
        .iter()
        .filter(|c| !seen.contains(*c))
        .cloned()
        .collect();
    let unchanged_count = target_codes.len().saturating_sub(added.len());

    if !dry_run {
        let ts = now_iso();
        let tx = db.transaction()?;
        tx.execute("DELETE FROM program_baseline_layers WHERE program_id = ?1", [&program_id])?;
        for (idx, prof_id) in req.profile_ids.iter().enumerate() {
            let lid = format!("{program_id}-lyr-{}", idx + 1);
            tx.execute(
                "INSERT INTO program_baseline_layers (id, program_id, profile_id, layer_order, applied_by, applied_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![lid, program_id, prof_id, (idx as i64) + 1, actor, ts],
            )?;
        }

        for code in &added {
            if let Some((cid, _)) = existing_all.get(code) {
                tx.execute(
                    "UPDATE controls SET baseline_status = 'In baseline', updated_at = ?1 WHERE id = ?2",
                    params![ts, cid],
                )?;
            } else {
                let ref_row: Option<(String, String)> = tx
                    .query_row(
                        "SELECT title, family FROM ref_controls WHERE UPPER(code) = UPPER(?1) LIMIT 1",
                        [code],
                        |r| Ok((r.get(0)?, r.get(1)?)),
                    )
                    .optional()?;
                let (title, raw_fam) = ref_row.unwrap_or_else(|| {
                    (
                        format!("{code} Control"),
                        code.split('-').next().unwrap_or("CM").to_string(),
                    )
                });
                let fam = canonical_control_family(&raw_fam);
                let safe = code.to_lowercase().replace(['(', ')', ' '], "_");
                let cid = format!("{program_id}-ctl-{safe}");
                let skey = natural_control_sort_key(code);
                tx.execute(
                    "INSERT OR IGNORE INTO controls
                     (id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at, sort_key)
                     VALUES (?1, ?2, ?3, ?4, ?5, 'In baseline', 'Planned', 'Not assessed', 'System-specific', ?6, '', '', ?7, ?8)",
                    params![cid, program_id, code, title, fam, actor, ts, skey],
                )?;
            }
        }

        if prune {
            for code in &removed {
                if let Some((cid, _)) = existing_all.get(code) {
                    tx.execute(
                        "UPDATE controls SET baseline_status = 'Tailored out', updated_at = ?1 WHERE id = ?2",
                        params![ts, cid],
                    )?;
                }
            }
        }

        record_audit(
            &tx,
            &actor,
            "baseline.apply",
            "program",
            &program_id,
            Some(&program_id),
            &format!(
                "Applied baseline stack ({}) · +{} added, -{} removed",
                req.profile_ids.join(" + "),
                added.len(),
                if prune { removed.len() } else { 0 }
            ),
        )?;
        tx.commit()?;
        recalculate_program_control_statuses(&db, &program_id)?;
    }

    let layers = load_baseline_layer_rows(&db, &program_id)?;
    Ok(Json(ApplyLayersResp {
        dry_run,
        added,
        removed,
        unchanged_count,
        total_target: target_codes.len(),
        layers,
    }))
}

#[derive(Deserialize)]
struct TailorControlReq {
    code: String,
    action: String,
    rationale: Option<String>,
}

async fn tailor_control(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<TailorControlReq>,
) -> AppResult<Json<Control>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let code = req.code.trim().to_uppercase();
    if code.is_empty() {
        return Err(AppError::BadRequest("Control code is required".into()));
    }
    let rationale = req.rationale.unwrap_or_default();
    let ts = now_iso();
    let target_baseline = match req.action.as_str() {
        "tailor_out" => "Tailored out",
        "tailor_in" => "Tailored in",
        _ => "In baseline",
    };

    let existing: Option<String> = db
        .query_row(
            "SELECT id FROM controls WHERE program_id = ?1 AND UPPER(code) = UPPER(?2) LIMIT 1",
            params![&program_id, &code],
            |r| r.get(0),
        )
        .optional()?;

    let tx = db.transaction()?;
    let cid = if let Some(eid) = existing {
        tx.execute(
            "UPDATE controls SET baseline_status = ?1, tailoring_rationale = ?2, updated_at = ?3 WHERE id = ?4",
            params![target_baseline, rationale, ts, eid],
        )?;
        eid
    } else {
        let (title, raw_fam): (String, String) = tx
            .query_row(
                "SELECT title, family FROM ref_controls WHERE UPPER(code) = UPPER(?1) LIMIT 1",
                [&code],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .map_err(|_| AppError::NotFound(format!("Catalog control '{code}' not found")))?;
        let fam = canonical_control_family(&raw_fam);
        let safe = code.to_lowercase().replace(['(', ')', ' '], "_");
        let new_id = format!("{program_id}-ctl-{safe}");
        let skey = natural_control_sort_key(&code);
        tx.execute(
            "INSERT INTO controls
             (id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at, sort_key, tailoring_rationale)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'Planned', 'Not assessed', 'System-specific', ?7, '', '', ?8, ?9, ?10)",
            params![new_id, program_id, code, title, fam, target_baseline, actor, ts, skey, rationale],
        )?;
        new_id
    };
    record_audit(
        &tx,
        &actor,
        "control.tailor",
        "control",
        &cid,
        Some(&program_id),
        &format!("{code} → {target_baseline}"),
    )?;
    tx.commit()?;

    let updated = db.query_row(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE id = ?1",
        [&cid],
        map_control,
    )?;
    Ok(Json(updated))
}

#[derive(Deserialize)]
pub(crate) struct UpsertParamReq {
    pub(crate) control_code: String,
    pub(crate) value_text: String,
}

pub(crate) async fn upsert_parameter_value(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((program_id, param_id)): Path<(String, String)>,
    Json(req): Json<UpsertParamReq>,
) -> AppResult<Json<serde_json::Value>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ts = now_iso();
    let code = req.control_code.trim().to_uppercase();
    let pid_row = format!("{program_id}-odp-{param_id}");

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO program_parameter_values (id, program_id, control_code, param_id, value_text, updated_by, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
         ON CONFLICT(program_id, param_id) DO UPDATE SET value_text = excluded.value_text, updated_by = excluded.updated_by, updated_at = excluded.updated_at",
        params![pid_row, program_id, code, param_id, req.value_text, actor, ts],
    )?;

    // Sync concise ODP summary onto controls.parameter_values
    let mut st = tx.prepare(
        "SELECT param_id, value_text FROM program_parameter_values WHERE program_id = ?1 AND UPPER(control_code) = UPPER(?2) ORDER BY param_id",
    )?;
    let pairs: Vec<String> = st
        .query_map(params![&program_id, &code], |r| {
            Ok(format!("{}={}", r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
        .into_iter()
        .filter(|s| !s.ends_with('='))
        .collect();
    drop(st);
    let summary = pairs.join("; ");
    tx.execute(
        "UPDATE controls SET parameter_values = ?1, updated_at = ?2 WHERE program_id = ?3 AND UPPER(code) = UPPER(?4)",
        params![summary, ts, program_id, code],
    )?;
    record_audit(
        &tx,
        &actor,
        "control.odp_update",
        "control",
        &code,
        Some(&program_id),
        &format!("Updated ODP {param_id} for {code}"),
    )?;
    tx.commit()?;

    Ok(Json(serde_json::json!({
        "param_id": param_id,
        "control_code": code,
        "value_text": req.value_text,
        "summary": summary,
    })))
}

#[derive(Deserialize)]
struct ResponsibilityReq {
    responsibility: String,
    provider_id: Option<String>,
}

async fn update_responsibility(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<ResponsibilityReq>,
) -> AppResult<Json<Control>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let existing = db.query_row(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE id = ?1",
        [&id],
        map_control,
    )?;
    let ts = now_iso();
    let provider_id = req.provider_id.unwrap_or_default();
    let tx = db.transaction()?;
    tx.execute(
        "UPDATE controls SET responsibility = ?1, provider_id = ?2, updated_at = ?3 WHERE id = ?4",
        params![req.responsibility, provider_id, ts, id],
    )?;
    record_audit(
        &tx,
        &actor,
        "control.responsibility",
        "control",
        &id,
        Some(&existing.program_id),
        &format!("Set {} responsibility to {}", existing.code, req.responsibility),
    )?;
    tx.commit()?;

    let updated = db.query_row(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE id = ?1",
        [&id],
        map_control,
    )?;
    Ok(Json(updated))
}

#[derive(Deserialize)]
struct UpsertComponentImplReq {
    system_id: String,
    status: String,
    narrative: String,
    owner: Option<String>,
}

async fn upsert_component_impl(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpsertComponentImplReq>,
) -> AppResult<Json<serde_json::Value>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ctl = db.query_row(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE id = ?1",
        [&id],
        map_control,
    )?;
    let ts = now_iso();
    let owner = req.owner.unwrap_or_else(|| actor.clone());
    let row_id: String = db
        .query_row(
            "SELECT id FROM component_control_implementations WHERE control_id = ?1 AND system_id = ?2 LIMIT 1",
            params![&ctl.id, &req.system_id],
            |r| r.get(0),
        )
        .optional()?
        .unwrap_or_else(|| format!("{}-{}", ctl.id, req.system_id));

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO component_control_implementations (id, control_id, program_id, system_id, status, narrative, owner, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
         ON CONFLICT(id) DO UPDATE SET status = excluded.status, narrative = excluded.narrative, owner = excluded.owner, updated_at = excluded.updated_at",
        params![row_id, ctl.id, ctl.program_id, req.system_id, req.status, req.narrative, owner, ts],
    )?;
    record_audit(
        &tx,
        &actor,
        "control.component_impl",
        "control",
        &ctl.id,
        Some(&ctl.program_id),
        &format!("Updated @component implementation for {} on {}", ctl.code, req.system_id),
    )?;
    tx.commit()?;

    Ok(Json(serde_json::json!({
        "id": row_id,
        "control_id": ctl.id,
        "system_id": req.system_id,
        "status": req.status,
        "narrative": req.narrative,
        "owner": owner,
        "updated_at": ts,
    })))
}

#[derive(Deserialize)]
pub(crate) struct UpsertObjectiveReq {
    pub(crate) determination: String,
    pub(crate) examine_notes: Option<String>,
    pub(crate) interview_notes: Option<String>,
    pub(crate) test_notes: Option<String>,
    pub(crate) assessment_id: Option<String>,
}

pub(crate) async fn upsert_objective_determination(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((control_id, obj_id)): Path<(String, String)>,
    Json(req): Json<UpsertObjectiveReq>,
) -> AppResult<Json<serde_json::Value>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ctl = db.query_row(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE id = ?1",
        [&control_id],
        map_control,
    )?;
    let ts = now_iso();
    let row_id = format!("{}-det-{}", ctl.program_id, obj_id);

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO assessment_determinations
         (id, program_id, assessment_id, control_code, objective_id, determination, examine_notes, interview_notes, test_notes, assessed_by, assessed_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
         ON CONFLICT(program_id, objective_id) DO UPDATE SET
           determination = excluded.determination,
           examine_notes = excluded.examine_notes,
           interview_notes = excluded.interview_notes,
           test_notes = excluded.test_notes,
           assessed_by = excluded.assessed_by,
           assessed_at = excluded.assessed_at",
        params![
            row_id,
            ctl.program_id,
            req.assessment_id.unwrap_or_default(),
            ctl.code,
            obj_id,
            req.determination,
            req.examine_notes.unwrap_or_default(),
            req.interview_notes.unwrap_or_default(),
            req.test_notes.unwrap_or_default(),
            actor,
            ts
        ],
    )?;

    // Roll up assessment_status across assessed objectives for this control
    let dets: Vec<String> = {
        let mut st = tx.prepare(
            "SELECT determination FROM assessment_determinations WHERE program_id = ?1 AND UPPER(control_code) = UPPER(?2)",
        )?;
        st.query_map(params![&ctl.program_id, &ctl.code], |r| r.get::<_, String>(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let assessed: Vec<&String> = dets
        .iter()
        .filter(|d| !d.eq_ignore_ascii_case("Not assessed"))
        .collect();
    let total_ref_objs: i64 = tx.query_row(
        "SELECT COUNT(*) FROM ref_objectives WHERE UPPER(control_code) = UPPER(?1)",
        [&ctl.code],
        |r| r.get(0),
    )?;
    if !assessed.is_empty() {
        let has_ots = assessed
            .iter()
            .any(|d| d.eq_ignore_ascii_case("Other than satisfied"));
        let all_sat = assessed.iter().all(|d| d.eq_ignore_ascii_case("Satisfied"))
            && (assessed.len() as i64 >= total_ref_objs || total_ref_objs == 0);
        let rolled = if has_ots {
            "Other than satisfied"
        } else if all_sat {
            "Satisfied"
        } else {
            "Partially satisfied"
        };
        tx.execute(
            "UPDATE controls SET assessment_status = ?1, updated_at = ?2 WHERE id = ?3",
            params![rolled, ts, ctl.id],
        )?;
    }

    record_audit(
        &tx,
        &actor,
        "assessment.objective",
        "control",
        &ctl.id,
        Some(&ctl.program_id),
        &format!("Assessed {} objective {} → {}", ctl.code, obj_id, req.determination),
    )?;
    tx.commit()?;

    Ok(Json(serde_json::json!({
        "objective_id": obj_id,
        "determination": req.determination,
        "assessed_by": actor,
        "assessed_at": ts,
    })))
}

#[derive(Deserialize)]
struct BulkReqRow {
    code: Option<String>,
    title: String,
    statement: Option<String>,
    allocated_to: Option<String>,
    control_codes: Option<Vec<String>>,
    owner: Option<String>,
    status: Option<String>,
}

#[derive(Deserialize)]
struct BulkReqBody {
    rows: Vec<BulkReqRow>,
}

async fn bulk_create_requirements(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<BulkReqBody>,
) -> AppResult<(StatusCode, Json<serde_json::Value>)> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ts = now_iso();
    let mut created_codes: Vec<String> = Vec::new();
    let tx = db.transaction()?;

    for row in req.rows {
        if row.title.trim().is_empty() {
            continue;
        }
        let code = match row.code.filter(|s| !s.trim().is_empty()) {
            Some(c) => c,
            None => next_code_seq(&tx, "requirements", Some(&program_id), "REQ", 1)?,
        };
        let id = state.next_id("req");
        let stmt = row.statement.unwrap_or_default();
        let alloc = row.allocated_to.unwrap_or_else(|| "System-wide".into());
        let codes: Vec<String> = row
            .control_codes
            .unwrap_or_default()
            .into_iter()
            .map(|c| c.trim().to_uppercase())
            .filter(|c| !c.is_empty())
            .collect();
        let codes_json = serde_json::to_string(&codes).unwrap_or_else(|_| "[]".into());
        let owner = row.owner.unwrap_or_else(|| actor.clone());
        let st = row.status.unwrap_or_else(|| "Draft".into());
        tx.execute(
            "INSERT INTO requirements (id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, program_id, code, row.title.trim(), stmt, alloc, codes_json, owner, st, ts],
        )?;
        for cc in &codes {
            let mid = format!("{id}-map-{cc}");
            tx.execute(
                "INSERT OR IGNORE INTO requirement_control_mappings (id, requirement_id, program_id, control_code, objective_id)
                 VALUES (?1, ?2, ?3, ?4, '')",
                params![mid, id, program_id, cc],
            )?;
        }
        created_codes.push(code);
    }

    if !created_codes.is_empty() {
        record_audit(
            &tx,
            &actor,
            "requirement.bulk_import",
            "program",
            &program_id,
            Some(&program_id),
            &format!("Bulk imported {} SSRD requirements", created_codes.len()),
        )?;
    }
    tx.commit()?;
    recalculate_program_control_statuses(&db, &program_id)?;

    Ok((
        StatusCode::CREATED,
        Json(serde_json::json!({
            "imported": created_codes.len(),
            "codes": created_codes,
        })),
    ))
}

#[derive(Deserialize)]
struct ObjectiveMapItem {
    control_code: String,
    objective_id: String,
}

#[derive(Deserialize)]
struct SetReqObjectivesBody {
    mappings: Vec<ObjectiveMapItem>,
}

async fn set_requirement_objectives(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(req_id): Path<String>,
    Json(body): Json<SetReqObjectivesBody>,
) -> AppResult<Json<Requirement>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let existing = db.query_row(
        "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
         FROM requirements WHERE id = ?1",
        [&req_id],
        map_requirement,
    )?;

    let mut ctl_set: Vec<String> = Vec::new();
    let tx = db.transaction()?;
    tx.execute(
        "DELETE FROM requirement_control_mappings WHERE requirement_id = ?1",
        [&req_id],
    )?;
    for m in &body.mappings {
        let up = m.control_code.trim().to_uppercase();
        if up.is_empty() {
            continue;
        }
        if !ctl_set.contains(&up) {
            ctl_set.push(up.clone());
        }
        let mid = format!("{req_id}-map-{up}-{}", m.objective_id);
        tx.execute(
            "INSERT OR IGNORE INTO requirement_control_mappings (id, requirement_id, program_id, control_code, objective_id)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![mid, req_id, existing.program_id, up, m.objective_id],
        )?;
    }
    let ctls_json = serde_json::to_string(&ctl_set).unwrap_or_else(|_| "[]".into());
    tx.execute(
        "UPDATE requirements SET control_codes = ?1 WHERE id = ?2",
        params![ctls_json, req_id],
    )?;
    record_audit(
        &tx,
        &actor,
        "requirement.map_objectives",
        "requirement",
        &req_id,
        Some(&existing.program_id),
        &format!("Updated objective mappings for {}", existing.code),
    )?;
    tx.commit()?;
    recalculate_program_control_statuses(&db, &existing.program_id)?;

    let updated = db.query_row(
        "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
         FROM requirements WHERE id = ?1",
        [&req_id],
        map_requirement,
    )?;
    Ok(Json(updated))
}
