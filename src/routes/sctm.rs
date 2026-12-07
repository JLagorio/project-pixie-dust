use std::collections::HashMap;

use axum::{
    extract::{Path, State},
    http::HeaderMap,
    routing::{get, post},
    Json, Router,
};
use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::error::AppResult;
use crate::models::{Control, Evidence, Finding, Requirement, Risk};
use crate::routes::assurance::compute_risk_severity;
use crate::services::assurance::{
    map_control, map_evidence, map_finding, map_requirement, map_risk,
    natural_control_sort_key, recalculate_program_control_statuses,
};
use crate::state::{actor_from_headers, now_iso, record_audit, AppState};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/programs/{id}/sctm", get(get_sctm_workbook))
        .route("/api/programs/{id}/sctm/commit", post(commit_sctm_changes))
}

#[derive(Serialize)]
pub(crate) struct SctmControlRow {
    #[serde(flatten)]
    pub(crate) control: Control,
    pub(crate) req_count: usize,
    pub(crate) ev_count: usize,
    pub(crate) finding_count: usize,
    pub(crate) poam_count: usize,
    stig_open_count: usize,
    systems: String,
    req_codes: String,
    ev_codes: String,
}

#[derive(Serialize)]
pub(crate) struct SctmWorkbookResp {
    pub(crate) program_id: String,
    pub(crate) program_code: String,
    pub(crate) program_name: String,
    pub(crate) controls: Vec<SctmControlRow>,
    pub(crate) requirements: Vec<Requirement>,
    pub(crate) evidence: Vec<Evidence>,
    pub(crate) findings: Vec<Finding>,
    pub(crate) risks: Vec<Risk>,
}

pub(crate) async fn get_sctm_workbook(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<SctmWorkbookResp>> {
    let db = state.db();
    let (program_code, program_name): (String, String) = db.query_row(
        "SELECT code, name FROM programs WHERE id = ?1",
        [&program_id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let mut controls = {
        let mut st = db.prepare(
            "SELECT id, program_id, code, title, family, baseline_status, implementation_status,
                    assessment_status, responsibility, owner, narrative, parameter_values, updated_at
             FROM controls WHERE program_id = ?1",
        )?;
        st.query_map([&program_id], map_control)?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    controls.sort_by_key(|c| natural_control_sort_key(&c.code));

    let requirements = {
        let mut st = db.prepare(
            "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
             FROM requirements WHERE program_id = ?1 ORDER BY code ASC",
        )?;
        st.query_map([&program_id], map_requirement)?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };

    let evidence = {
        let mut st = db.prepare(
            "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                    file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                    source_system, external_id, external_url, content_preview, diagram_spec_json
             FROM evidence WHERE program_id = ?1 ORDER BY code ASC",
        )?;
        st.query_map([&program_id], map_evidence)?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };

    let findings = {
        let mut st = db.prepare(
            "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status,
                    owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id
             FROM findings WHERE program_id = ?1 ORDER BY created_at DESC",
        )?;
        st.query_map([&program_id], map_finding)?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };

    let risks = {
        let mut st = db.prepare(
            "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code,
                    finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until
             FROM risks WHERE program_id = ?1 ORDER BY created_at DESC",
        )?;
        st.query_map([&program_id], map_risk)?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };

    // Index counts per control code
    let mut reqs_by_ctl: HashMap<String, Vec<String>> = HashMap::new();
    for r in &requirements {
        for c in &r.control_codes {
            reqs_by_ctl
                .entry(c.trim().to_uppercase())
                .or_default()
                .push(r.code.clone());
        }
    }

    let mut ev_by_ctl: HashMap<String, Vec<String>> = HashMap::new();
    for e in &evidence {
        if !e.control_code.trim().is_empty() {
            ev_by_ctl
                .entry(e.control_code.trim().to_uppercase())
                .or_default()
                .push(e.code.clone());
        }
    }

    let mut fnd_by_ctl: HashMap<String, usize> = HashMap::new();
    for f in &findings {
        if !f.control_code.trim().is_empty() {
            *fnd_by_ctl.entry(f.control_code.trim().to_uppercase()).or_insert(0) += 1;
        }
    }

    let mut poam_by_ctl: HashMap<String, usize> = HashMap::new();
    {
        let mut st = db.prepare(
            "SELECT UPPER(control_code), COUNT(*) FROM poam_items WHERE program_id = ?1 GROUP BY UPPER(control_code)",
        )?;
        let rows = st.query_map([&program_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? as usize)))?;
        for row in rows.flatten() {
            poam_by_ctl.insert(row.0, row.1);
        }
    }

    let mut stig_by_ctl: HashMap<String, usize> = HashMap::new();
    {
        let mut st = db.prepare(
            "SELECT UPPER(control_code), COUNT(*) FROM stig_rules WHERE program_id = ?1 AND status = 'Open' GROUP BY UPPER(control_code)",
        )?;
        let rows = st.query_map([&program_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)? as usize)))?;
        for row in rows.flatten() {
            stig_by_ctl.insert(row.0, row.1);
        }
    }

    let mut sys_by_ctl: HashMap<String, Vec<String>> = HashMap::new();
    {
        let mut st = db.prepare(
            "SELECT cci.control_id, COALESCE(s.code, cci.system_id)
             FROM component_control_implementations cci
             LEFT JOIN systems s ON s.id = cci.system_id
             WHERE cci.program_id = ?1
             ORDER BY s.code",
        )?;
        let rows = st.query_map([&program_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        for row in rows.flatten() {
            sys_by_ctl.entry(row.0).or_default().push(row.1);
        }
    }

    let sctm_rows = controls
        .into_iter()
        .map(|control| {
            let up = control.code.to_uppercase();
            let reqs = reqs_by_ctl.get(&up).cloned().unwrap_or_default();
            let evs = ev_by_ctl.get(&up).cloned().unwrap_or_default();
            let syss = sys_by_ctl.get(&control.id).cloned().unwrap_or_default();
            SctmControlRow {
                req_count: reqs.len(),
                ev_count: evs.len(),
                finding_count: *fnd_by_ctl.get(&up).unwrap_or(&0),
                poam_count: *poam_by_ctl.get(&up).unwrap_or(&0),
                stig_open_count: *stig_by_ctl.get(&up).unwrap_or(&0),
                systems: syss.join(", "),
                req_codes: reqs.join(", "),
                ev_codes: evs.join(", "),
                control,
            }
        })
        .collect();

    Ok(Json(SctmWorkbookResp {
        program_id,
        program_code,
        program_name,
        controls: sctm_rows,
        requirements,
        evidence,
        findings,
        risks,
    }))
}

#[derive(Deserialize)]
pub struct SctmCellEdit {
    pub sheet: String,
    pub row_id: String,
    pub column: String,
    #[allow(dead_code)]
    #[serde(default)]
    pub old_value: String,
    pub new_value: String,
}

#[derive(Deserialize)]
pub struct CommitSctmReq {
    pub changes: Vec<SctmCellEdit>,
}

#[derive(Serialize)]
pub(crate) struct CommitSctmResp {
    pub(crate) applied: usize,
    pub(crate) program_id: String,
}

pub(crate) async fn commit_sctm_changes(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CommitSctmReq>,
) -> AppResult<Json<CommitSctmResp>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ts = now_iso();
    let mut applied = 0usize;

    let tx = db.transaction()?;
    for ch in &req.changes {
        let val = ch.new_value.trim().to_string();
        match ch.sheet.as_str() {
            "SCTM" | "Controls" => {
                let col_sql = match ch.column.as_str() {
                    "baseline_status" => Some("baseline_status"),
                    "implementation_status" => Some("implementation_status"),
                    "assessment_status" => Some("assessment_status"),
                    "responsibility" => Some("responsibility"),
                    "owner" => Some("owner"),
                    "parameter_values" => Some("parameter_values"),
                    "narrative" => Some("narrative"),
                    _ => None,
                };
                if let Some(col) = col_sql {
                    let sql = format!(
                        "UPDATE controls SET {col} = ?1, updated_at = ?2 WHERE id = ?3 AND program_id = ?4"
                    );
                    let n = tx.execute(&sql, params![val, ts, ch.row_id, program_id])?;
                    applied += n;
                }
            }
            "Requirements" => {
                if ch.column == "control_codes" {
                    let codes: Vec<String> = val
                        .split(|c: char| c == ',' || c.is_whitespace())
                        .map(|s| s.trim().to_uppercase())
                        .filter(|s| !s.is_empty())
                        .collect();
                    let json = serde_json::to_string(&codes).unwrap_or_else(|_| "[]".into());
                    let n = tx.execute(
                        "UPDATE requirements SET control_codes = ?1 WHERE id = ?2 AND program_id = ?3",
                        params![json, ch.row_id, program_id],
                    )?;
                    if n > 0 {
                        let existing_maps: Vec<(String, String)> = {
                            let mut st = tx.prepare(
                                "SELECT id, UPPER(control_code) FROM requirement_control_mappings WHERE requirement_id = ?1",
                            )?;
                            st.query_map([&ch.row_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
                                .collect::<rusqlite::Result<Vec<_>>>()?
                        };
                        for (mid, cc) in &existing_maps {
                            if !codes.contains(cc) {
                                tx.execute("DELETE FROM requirement_control_mappings WHERE id = ?1", [mid])?;
                            }
                        }
                        for cc in &codes {
                            let has_any: i64 = tx.query_row(
                                "SELECT COUNT(*) FROM requirement_control_mappings WHERE requirement_id = ?1 AND UPPER(control_code) = UPPER(?2)",
                                params![&ch.row_id, cc],
                                |r| r.get(0),
                            )?;
                            if has_any == 0 {
                                let mid = format!("{}-map-{cc}", ch.row_id);
                                tx.execute(
                                    "INSERT OR IGNORE INTO requirement_control_mappings (id, requirement_id, program_id, control_code, objective_id)
                                     VALUES (?1, ?2, ?3, ?4, '')",
                                    params![mid, ch.row_id, program_id, cc],
                                )?;
                            }
                        }
                    }
                    applied += n;
                } else if let Some(col) = match ch.column.as_str() {
                    "title" => Some("title"),
                    "status" => Some("status"),
                    "allocated_to" => Some("allocated_to"),
                    "owner" => Some("owner"),
                    "statement" => Some("statement"),
                    _ => None,
                } {
                    let sql = format!(
                        "UPDATE requirements SET {col} = ?1 WHERE id = ?2 AND program_id = ?3"
                    );
                    applied += tx.execute(&sql, params![val, ch.row_id, program_id])?;
                }
            }
            "Evidence" => {
                if let Some(col) = match ch.column.as_str() {
                    "title" => Some("title"),
                    "kind" => Some("kind"),
                    "status" => Some("status"),
                    "owner" => Some("owner"),
                    "control_code" => Some("control_code"),
                    "requirement_code" => Some("requirement_code"),
                    "renew_by" => Some("renew_by"),
                    _ => None,
                } {
                    let sql = format!(
                        "UPDATE evidence SET {col} = ?1 WHERE id = ?2 AND program_id = ?3"
                    );
                    applied += tx.execute(&sql, params![val, ch.row_id, program_id])?;
                }
            }
            "Findings" => {
                if let Some(col) = match ch.column.as_str() {
                    "title" => Some("title"),
                    "severity" => Some("severity"),
                    "status" => Some("status"),
                    "owner" => Some("owner"),
                    "due_date" => Some("due_date"),
                    "control_code" => Some("control_code"),
                    "asset" => Some("asset"),
                    _ => None,
                } {
                    let sql = format!(
                        "UPDATE findings SET {col} = ?1 WHERE id = ?2 AND program_id = ?3"
                    );
                    applied += tx.execute(&sql, params![val, ch.row_id, program_id])?;
                }
            }
            "Risks" => {
                if ch.column == "likelihood" || ch.column == "impact" {
                    let (cur_l, cur_i): (String, String) = tx.query_row(
                        "SELECT likelihood, impact FROM risks WHERE id = ?1 AND program_id = ?2",
                        params![ch.row_id, program_id],
                        |r| Ok((r.get(0)?, r.get(1)?)),
                    )?;
                    let (new_l, new_i) = if ch.column == "likelihood" {
                        (val.clone(), cur_i)
                    } else {
                        (cur_l, val.clone())
                    };
                    let new_sev = compute_risk_severity(&new_l, &new_i);
                    applied += tx.execute(
                        "UPDATE risks SET likelihood = ?1, impact = ?2, severity = ?3 WHERE id = ?4 AND program_id = ?5",
                        params![new_l, new_i, new_sev, ch.row_id, program_id],
                    )?;
                } else if let Some(col) = match ch.column.as_str() {
                    "title" => Some("title"),
                    "severity" => Some("severity"),
                    "status" => Some("status"),
                    "ao_decision" => Some("ao_decision"),
                    "owner" => Some("owner"),
                    "due_date" => Some("due_date"),
                    "control_code" => Some("control_code"),
                    _ => None,
                } {
                    let sql = format!(
                        "UPDATE risks SET {col} = ?1 WHERE id = ?2 AND program_id = ?3"
                    );
                    applied += tx.execute(&sql, params![val, ch.row_id, program_id])?;
                }
            }
            _ => {}
        }
    }

    if applied > 0 {
        record_audit(
            &tx,
            &actor,
            "sctm.commit",
            "program",
            &program_id,
            Some(&program_id),
            &format!("Committed {applied} staged SCTM workbook edits"),
        )?;
    }
    tx.commit()?;
    recalculate_program_control_statuses(&db, &program_id)?;

    Ok(Json(CommitSctmResp {
        applied,
        program_id,
    }))
}
