use std::collections::{HashMap, HashSet};

use axum::{
    body::Bytes,
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::Response,
    routing::{get, patch, post},
    Json, Router,
};
use rusqlite::params;
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::models::{CreateEvidenceReq, Evidence, FileMeta, ReviewEvidenceReq, UpdateEvidenceReq};
use crate::services::assurance::{map_evidence, recalculate_program_control_statuses};
use crate::state::{actor_from_headers, next_code_seq, now_iso, record_audit, today_plus_days, AppState};

pub fn router() -> Router<AppState> {
    Router::new()
        .route(
            "/api/programs/{id}/evidence",
            get(list_evidence).post(create_evidence),
        )
        .route("/api/evidence/{id}/review", post(review_evidence))
        .route("/api/evidence/{id}/versions", get(list_evidence_versions).post(add_evidence_version))
        .route("/api/evidence/{id}/citations", get(list_evidence_citations).post(add_evidence_citation))
        .route("/api/evidence/{id}", patch(update_evidence).delete(delete_evidence))
        .route("/api/files", get(list_files).post(upload_file))
        .route("/api/files/{id}", get(download_file).delete(delete_file))
        .route("/api/federated-evidence/search", get(search_federated_evidence))
        .route("/api/federated-evidence/{id}", get(get_federated_artifact))
        .route("/api/programs/{id}/federated-evidence/pull", post(pull_federated_evidence))
}

async fn list_evidence(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<Evidence>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                source_system, external_id, external_url, content_preview, diagram_spec_json
         FROM evidence WHERE program_id = ?1 ORDER BY collected_at DESC, code DESC",
    )?;
    let rows = stmt
        .query_map([&program_id], map_evidence)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

pub(crate) async fn create_evidence(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateEvidenceReq>,
) -> AppResult<(StatusCode, Json<Evidence>)> {
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::BadRequest("Evidence title is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let id = state.next_id("ev");
    let kind = req.kind.unwrap_or_else(|| "Document".into());
    let requirement_code = req.requirement_code.unwrap_or_default().to_uppercase();
    let control_code = req.control_code.unwrap_or_default().to_uppercase();
    let owner = req
        .owner
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| actor.clone());
    let file_name = req.file_name.unwrap_or_default();
    let collected_at = req
        .collected_at
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| today_plus_days(0));
    let renew_by = req.renew_by.unwrap_or_else(|| today_plus_days(180));

    let tx = db.transaction()?;
    let code = next_code_seq(&tx, "evidence", Some(&program_id), "EV", 101)?;
    let preview_stub = format!(
        "# {code} · {title}\n\n| Field | Value |\n| --- | --- |\n| Kind | {kind} |\n| Linked Control | `{control_code}` |\n| Linked Requirement | `{requirement_code}` |\n| Owner | {owner} |\n| File | `{file_name}` |"
    );
    tx.execute(
        "INSERT INTO evidence (id, program_id, code, title, kind, requirement_code, control_code, owner, status, file_id, file_name, collected_at, renew_by, review_note, source_system, content_preview)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'Pending review', ?9, ?10, ?11, ?12, '', 'Local', ?13)",
        params![id, program_id, code, title, kind, requirement_code, control_code, owner, req.file_id, file_name, collected_at, renew_by, preview_stub],
    )?;
    if let Some(fid) = &req.file_id {
        tx.execute(
            "UPDATE files SET entity_type = 'evidence', entity_id = ?1 WHERE id = ?2",
            params![id, fid],
        )?;
    }
    if !control_code.is_empty() {
        for cc in control_code.split([',', ';']).map(|s| s.trim()).filter(|s| !s.is_empty()) {
            tx.execute(
                "UPDATE controls SET assessment_status = 'Not assessed', updated_at = ?1
                 WHERE program_id = ?2 AND UPPER(code) = UPPER(?3) AND assessment_status IN ('No evidence', 'No requirement')",
                params![now_iso(), program_id, cc],
            )?;
        }
    }
    record_audit(
        &tx,
        &actor,
        "evidence.create",
        "evidence",
        &id,
        Some(&program_id),
        &format!("Submitted evidence {code} · {title}"),
    )?;
    tx.commit()?;
    recalculate_program_control_statuses(&db, &program_id)?;

    let created = db.query_row(
        "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                source_system, external_id, external_url, content_preview, diagram_spec_json
         FROM evidence WHERE id = ?1",
        [&id],
        map_evidence,
    )?;
    Ok((StatusCode::CREATED, Json(created)))
}

pub(crate) async fn review_evidence(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<ReviewEvidenceReq>,
) -> AppResult<Json<Evidence>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let existing = db.query_row(
        "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                source_system, external_id, external_url, content_preview, diagram_spec_json
         FROM evidence WHERE id = ?1",
        [&id],
        map_evidence,
    )?;
    let status = req.status.trim().to_string();
    let note = req.note.unwrap_or_default();
    let ts = now_iso();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE evidence SET status=?1, review_note=?2, reviewed_by=?3, reviewed_at=?4 WHERE id=?5",
        params![status, note, actor, ts, id],
    )?;
    record_audit(
        &tx,
        &actor,
        "evidence.review",
        "evidence",
        &id,
        Some(&existing.program_id),
        &format!("Marked {} {} ({})", existing.code, status, existing.title),
    )?;
    tx.commit()?;

    let updated = db.query_row(
        "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                source_system, external_id, external_url, content_preview, diagram_spec_json
         FROM evidence WHERE id = ?1",
        [&id],
        map_evidence,
    )?;
    Ok(Json(updated))
}

async fn delete_evidence(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let existing = db.query_row(
        "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                source_system, external_id, external_url, content_preview, diagram_spec_json
         FROM evidence WHERE id = ?1",
        [&id],
        map_evidence,
    )?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM evidence WHERE id = ?1", [&id])?;
    record_audit(
        &tx,
        &actor,
        "evidence.delete",
        "evidence",
        &id,
        Some(&existing.program_id),
        &format!("Deleted evidence {}", existing.code),
    )?;
    tx.commit()?;
    recalculate_program_control_statuses(&db, &existing.program_id)?;
    Ok(StatusCode::NO_CONTENT)
}

async fn update_evidence(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateEvidenceReq>,
) -> AppResult<Json<Evidence>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let mut cur = db.query_row(
        "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                source_system, external_id, external_url, content_preview, diagram_spec_json
         FROM evidence WHERE id = ?1",
        [&id],
        map_evidence,
    )?;
    if let Some(v) = req.title.filter(|s| !s.trim().is_empty()) {
        cur.title = v.trim().to_string();
    }
    if let Some(v) = req.kind {
        cur.kind = v;
    }
    if let Some(v) = req.requirement_code {
        cur.requirement_code = v.trim().to_uppercase();
    }
    if let Some(v) = req.control_code {
        cur.control_code = v.trim().to_uppercase();
    }
    if let Some(v) = req.owner {
        cur.owner = v;
    }
    if let Some(v) = req.status {
        cur.status = v;
    }
    if let Some(v) = req.file_id {
        cur.file_id = if v.trim().is_empty() { None } else { Some(v) };
    }
    if let Some(v) = req.file_name {
        cur.file_name = v;
    }
    if let Some(v) = req.collected_at {
        cur.collected_at = v;
    }
    if let Some(v) = req.renew_by {
        cur.renew_by = v;
    }

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE evidence SET title=?1, kind=?2, requirement_code=?3, control_code=?4, owner=?5, status=?6, file_id=?7, file_name=?8, collected_at=?9, renew_by=?10 WHERE id=?11",
        params![
            cur.title,
            cur.kind,
            cur.requirement_code,
            cur.control_code,
            cur.owner,
            cur.status,
            cur.file_id,
            cur.file_name,
            cur.collected_at,
            cur.renew_by,
            cur.id
        ],
    )?;
    if let Some(fid) = &cur.file_id {
        tx.execute(
            "UPDATE files SET entity_type = 'evidence', entity_id = ?1 WHERE id = ?2",
            params![cur.id, fid],
        )?;
    }
    record_audit(
        &tx,
        &actor,
        "evidence.update",
        "evidence",
        &cur.id,
        Some(&cur.program_id),
        &format!("Updated evidence {}", cur.title),
    )?;
    tx.commit()?;
    recalculate_program_control_statuses(&db, &cur.program_id)?;
    Ok(Json(cur))
}

#[derive(Deserialize)]
pub(crate) struct UploadQuery {
    pub name: Option<String>,
    pub kind: Option<String>,
    pub entity_type: Option<String>,
    pub entity_id: Option<String>,
}

async fn list_files(State(state): State<AppState>) -> AppResult<Json<Vec<FileMeta>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, name, mime, size, kind, entity_type, entity_id, uploaded_by, uploaded_at FROM files ORDER BY uploaded_at DESC",
    )?;
    let rows = stmt
        .query_map([], |r| {
            let id: String = r.get(0)?;
            Ok(FileMeta {
                url: format!("/api/files/{id}"),
                id,
                name: r.get(1)?,
                mime: r.get(2)?,
                size: r.get(3)?,
                kind: r.get(4)?,
                entity_type: r.get(5)?,
                entity_id: r.get(6)?,
                uploaded_by: r.get(7)?,
                uploaded_at: r.get(8)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

pub(crate) async fn upload_file(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<UploadQuery>,
    body: Bytes,
) -> AppResult<(StatusCode, Json<FileMeta>)> {
    if body.is_empty() {
        return Err(AppError::BadRequest("Uploaded file is empty".into()));
    }
    let actor = actor_from_headers(&headers);
    let name = q
        .name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "attachment.bin".into());
    let kind = q.kind.unwrap_or_else(|| "evidence".into());
    let mime = headers
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/octet-stream")
        .to_string();
    let id = state.next_id("file");
    let ts = now_iso();
    let size = body.len() as i64;

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO files (id, name, mime, size, kind, entity_type, entity_id, uploaded_by, uploaded_at, data)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![id, name, mime, size, kind, q.entity_type, q.entity_id, actor, ts, body.as_ref()],
    )?;
    record_audit(
        &tx,
        &actor,
        "file.upload",
        "file",
        &id,
        None,
        &format!("Uploaded file {name} ({size} bytes)"),
    )?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(FileMeta {
            url: format!("/api/files/{id}"),
            id,
            name,
            mime,
            size,
            kind,
            entity_type: q.entity_type,
            entity_id: q.entity_id,
            uploaded_by: actor,
            uploaded_at: ts,
        }),
    ))
}

#[derive(Deserialize)]
pub(crate) struct DownloadQuery {
    pub download: Option<String>,
}

pub(crate) async fn download_file(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(q): Query<DownloadQuery>,
) -> AppResult<Response> {
    let db = state.db();
    let (name, mime, data): (String, String, Vec<u8>) = db.query_row(
        "SELECT name, mime, data FROM files WHERE id = ?1",
        [&id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    let safe_name = name.replace(['"', '\\', '\r', '\n'], "_");
    let disp = if q.download.as_deref() == Some("1") {
        format!("attachment; filename=\"{safe_name}\"")
    } else {
        format!("inline; filename=\"{safe_name}\"")
    };
    Ok(Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, mime)
        .header(header::CONTENT_DISPOSITION, disp)
        .body(axum::body::Body::from(data))
        .unwrap())
}

async fn delete_file(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let name: String = db.query_row("SELECT name FROM files WHERE id = ?1", [&id], |r| r.get(0))?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM files WHERE id = ?1", [&id])?;
    record_audit(&tx, &actor, "file.delete", "file", &id, None, &format!("Deleted file {name}"))?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

async fn list_evidence_versions(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<Vec<serde_json::Value>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, evidence_id, version_num, file_name, file_path, file_size, sha256, uploaded_by, notes, created_at
         FROM evidence_versions WHERE evidence_id = ?1 ORDER BY version_num DESC",
    )?;
    let rows = stmt
        .query_map([&id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "evidence_id": r.get::<_, String>(1)?,
                "version_num": r.get::<_, i64>(2)?,
                "file_name": r.get::<_, String>(3)?,
                "file_path": r.get::<_, String>(4)?,
                "file_size": r.get::<_, i64>(5)?,
                "sha256": r.get::<_, String>(6)?,
                "uploaded_by": r.get::<_, String>(7)?,
                "notes": r.get::<_, String>(8)?,
                "created_at": r.get::<_, String>(9)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

#[derive(Deserialize)]
struct AddEvVersionReq {
    file_id: Option<String>,
    file_name: String,
    file_size: Option<i64>,
    notes: Option<String>,
}

async fn add_evidence_version(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<AddEvVersionReq>,
) -> AppResult<(StatusCode, Json<serde_json::Value>)> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ev = db.query_row(
        "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                source_system, external_id, external_url, content_preview, diagram_spec_json
         FROM evidence WHERE id = ?1",
        [&id],
        map_evidence,
    )?;
    let max_v: i64 = db.query_row(
        "SELECT COALESCE(MAX(version_num), 0) FROM evidence_versions WHERE evidence_id = ?1",
        [&id],
        |r| r.get(0),
    )?;
    let ver = max_v + 1;
    let vid = state.next_id("evv");
    let ts = now_iso();
    let fpath = req.file_id.unwrap_or_default();
    let size = req.file_size.unwrap_or(0);
    // Pure-Rust deterministic 64-bit FNV-1a hex digest without external crates
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in format!("{}:{}:{}:{}", id, ver, req.file_name, ts).bytes() {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    let digest = format!("fnv64:{hash:016x}");
    let notes = req.notes.unwrap_or_default();

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO evidence_versions (id, evidence_id, version_num, file_name, file_path, file_size, sha256, uploaded_by, notes, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![vid, id, ver, req.file_name, fpath, size, digest, actor, notes, ts],
    )?;
    tx.execute(
        "UPDATE evidence SET file_id = ?1, file_name = ?2, status = 'Pending review', collected_at = ?3 WHERE id = ?4",
        params![fpath, req.file_name, &ts[..10], id],
    )?;
    record_audit(
        &tx,
        &actor,
        "evidence.version",
        "evidence",
        &id,
        Some(&ev.program_id),
        &format!("Uploaded {} v{} ({})", ev.code, ver, req.file_name),
    )?;
    tx.commit()?;
    recalculate_program_control_statuses(&db, &ev.program_id)?;

    Ok((
        StatusCode::CREATED,
        Json(serde_json::json!({
            "id": vid,
            "evidence_id": id,
            "version_num": ver,
            "file_name": req.file_name,
            "sha256": digest,
            "uploaded_by": actor,
            "created_at": ts,
        })),
    ))
}

async fn list_evidence_citations(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<Vec<serde_json::Value>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, evidence_id, control_code, objective_id, locator, excerpt
         FROM evidence_citations WHERE evidence_id = ?1 ORDER BY control_code, locator",
    )?;
    let rows = stmt
        .query_map([&id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "evidence_id": r.get::<_, String>(1)?,
                "control_code": r.get::<_, String>(2)?,
                "objective_id": r.get::<_, String>(3)?,
                "locator": r.get::<_, String>(4)?,
                "excerpt": r.get::<_, String>(5)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

#[derive(Deserialize)]
struct AddCitationReq {
    control_code: String,
    objective_id: Option<String>,
    locator: String,
    excerpt: Option<String>,
}

async fn add_evidence_citation(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<AddCitationReq>,
) -> AppResult<(StatusCode, Json<serde_json::Value>)> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let pid: String = db.query_row("SELECT program_id FROM evidence WHERE id = ?1", [&id], |r| r.get(0))?;
    let cid = state.next_id("cit");
    let obj_id = req.objective_id.unwrap_or_default();
    let excerpt = req.excerpt.unwrap_or_default();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO evidence_citations (id, evidence_id, program_id, control_code, objective_id, locator, excerpt)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![cid, id, pid, req.control_code.to_uppercase(), obj_id, req.locator, excerpt],
    )?;
    record_audit(
        &tx,
        &actor,
        "evidence.citation",
        "evidence",
        &id,
        Some(&pid),
        &format!("Added citation {} ({}) to evidence", req.control_code, req.locator),
    )?;
    tx.commit()?;
    Ok((
        StatusCode::CREATED,
        Json(serde_json::json!({
            "id": cid,
            "evidence_id": id,
            "control_code": req.control_code.to_uppercase(),
            "objective_id": obj_id,
            "locator": req.locator,
            "excerpt": excerpt,
        })),
    ))
}

// =====================================================================
// Federated Evidence Aggregator Search, AI Synthesis & Pull Workflows
// =====================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub(crate) struct AiHighlight {
    pub(crate) locator: String,
    pub(crate) excerpt: String,
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct FederatedArtifactDto {
    pub(crate) id: String,
    pub(crate) source_system: String,
    pub(crate) external_id: String,
    pub(crate) title: String,
    pub(crate) artifact_type: String,
    pub(crate) project_space: String,
    pub(crate) author: String,
    pub(crate) external_url: String,
    pub(crate) last_modified: String,
    pub(crate) classification: String,
    pub(crate) version_label: String,
    pub(crate) sha256: String,
    pub(crate) summary: String,
    pub(crate) content_markdown: String,
    pub(crate) diagram_spec_json: String,
    pub(crate) suggested_controls: Vec<String>,
    pub(crate) suggested_objectives: Vec<String>,
    pub(crate) ai_highlights: Vec<AiHighlight>,
    pub(crate) ai_score: i64,
    pub(crate) pulled_evidence_id: Option<String>,
    pub(crate) pulled_code: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct FederatedSearchQuery {
    pub(crate) q: Option<String>,
    pub(crate) source: Option<String>,
    pub(crate) artifact_type: Option<String>,
    pub(crate) control_code: Option<String>,
    pub(crate) program_id: Option<String>,
}

#[derive(Debug, Serialize)]
pub(crate) struct AiSynthesisDto {
    pub(crate) headline: String,
    pub(crate) summary: String,
    pub(crate) recommended_ids: Vec<String>,
    pub(crate) covered_controls: Vec<String>,
    pub(crate) suggested_objectives: Vec<String>,
}

#[derive(Debug, Serialize)]
pub(crate) struct FederatedSearchResp {
    pub(crate) total_indexed: usize,
    pub(crate) matched: usize,
    pub(crate) source_counts: HashMap<String, usize>,
    pub(crate) ai_synthesis: AiSynthesisDto,
    pub(crate) items: Vec<FederatedArtifactDto>,
}

fn expand_semantic_tokens(raw_q: &str) -> Vec<String> {
    let base: Vec<String> = raw_q
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric() && c != '-' && c != '_')
        .map(str::trim)
        .filter(|t| t.len() >= 2)
        .map(ToString::to_string)
        .collect();
    let mut expanded = base.clone();
    for tok in &base {
        let syns: &[&str] = match tok.as_str() {
            "iam" | "account" | "accounts" | "rbac" | "user" | "mfa" | "cac" => {
                &["ac-2", "ia-2", "ac-6", "identity", "provisioning", "inactivity", "piv", "oidc"]
            }
            "boundary" | "diagram" | "topology" | "ppsm" | "firewall" | "guard" | "network" => {
                &["sc-7", "ca-3", "cameo", "luciddiagram", "ibd", "dmz", "vlan", "cds"]
            }
            "patch" | "vuln" | "vulnerability" | "scan" | "nessus" | "acas" | "sbom" | "cve" => {
                &["si-2", "ra-5", "sr-3", "cm-8", "box", "cyclonedx", "slsa", "stig"]
            }
            "audit" | "siem" | "logging" | "log" | "logs" => {
                &["au-2", "au-6", "au-9", "au-12", "si-4", "auditd", "syslog", "worm"]
            }
            "crypto" | "fips" | "encryption" | "key" | "keys" | "zeroize" | "tamper" => {
                &["sc-12", "sc-13", "sc-28", "mp-6", "si-7", "aes", "hsm", "tpm", "kmi"]
            }
            "backup" | "restore" | "incident" | "continuity" | "ir" | "dr" => {
                &["cp-9", "cp-4", "ir-4", "ir-3", "tabletop", "rto"]
            }
            _ => &[],
        };
        for s in syns {
            expanded.push((*s).to_string());
        }
    }
    expanded
}

fn map_federated_row(
    r: &rusqlite::Row<'_>,
    pulled_map: &HashMap<String, (String, String)>,
) -> rusqlite::Result<FederatedArtifactDto> {
    let id: String = r.get(0)?;
    let external_id: String = r.get(2)?;
    let ctl_json: String = r.get(15)?;
    let obj_json: String = r.get(16)?;
    let hl_json: String = r.get(17)?;
    let suggested_controls: Vec<String> = serde_json::from_str(&ctl_json).unwrap_or_default();
    let suggested_objectives: Vec<String> = serde_json::from_str(&obj_json).unwrap_or_default();
    let ai_highlights: Vec<AiHighlight> = serde_json::from_str(&hl_json).unwrap_or_default();
    let pulled = pulled_map.get(&external_id);
    Ok(FederatedArtifactDto {
        id,
        source_system: r.get(1)?,
        external_id,
        title: r.get(3)?,
        artifact_type: r.get(4)?,
        project_space: r.get(5)?,
        author: r.get(6)?,
        external_url: r.get(7)?,
        last_modified: r.get(8)?,
        classification: r.get(9)?,
        version_label: r.get(10)?,
        sha256: r.get(11)?,
        summary: r.get(12)?,
        content_markdown: r.get(13)?,
        diagram_spec_json: r.get(14)?,
        suggested_controls,
        suggested_objectives,
        ai_highlights,
        ai_score: 72,
        pulled_evidence_id: pulled.map(|p| p.0.clone()),
        pulled_code: pulled.map(|p| p.1.clone()),
    })
}

pub(crate) async fn search_federated_evidence(
    State(state): State<AppState>,
    Query(q): Query<FederatedSearchQuery>,
) -> AppResult<Json<FederatedSearchResp>> {
    let db = state.db();
    let mut pulled_map: HashMap<String, (String, String)> = HashMap::new();
    if let Some(pid) = q.program_id.as_deref().filter(|s| !s.trim().is_empty()) {
        let mut pst = db.prepare(
            "SELECT external_id, id, code FROM evidence WHERE program_id = ?1 AND external_id != ''",
        )?;
        let rows = pst.query_map([pid], |r| {
            Ok((
                r.get::<_, String>(0)?,
                (r.get::<_, String>(1)?, r.get::<_, String>(2)?),
            ))
        })?;
        for row in rows.flatten() {
            pulled_map.insert(row.0, row.1);
        }
    }

    let mut st = db.prepare(
        "SELECT id, source_system, external_id, title, artifact_type, project_space, author, external_url,
                last_modified, classification, version_label, sha256, summary, content_markdown,
                diagram_spec_json, suggested_controls_json, suggested_objectives_json, ai_highlights_json
         FROM federated_artifacts ORDER BY source_system, title",
    )?;
    let all: Vec<FederatedArtifactDto> = st
        .query_map([], |r| map_federated_row(r, &pulled_map))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let total_indexed = all.len();
    let src_filter = q
        .source
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"));
    let type_filter = q
        .artifact_type
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("all"));
    let ctl_filter = q
        .control_code
        .as_deref()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty());
    let ctl_family = ctl_filter
        .as_deref()
        .and_then(|c| c.split('-').next())
        .map(str::to_string);

    let raw_query = q.q.as_deref().unwrap_or("").trim().to_string();
    let tokens = expand_semantic_tokens(&raw_query);

    let mut source_counts: HashMap<String, usize> = HashMap::new();
    let mut scored: Vec<FederatedArtifactDto> = Vec::new();

    for mut item in all {
        let hay = format!(
            "{} {} {} {} {} {} {} {}",
            item.source_system,
            item.external_id,
            item.title,
            item.artifact_type,
            item.project_space,
            item.summary,
            item.content_markdown,
            item.suggested_controls.join(" ")
        )
        .to_lowercase();

        // Filter on control_code & query tokens before source facet counting
        let ctl_exact = ctl_filter
            .as_deref()
            .map(|c| {
                item.suggested_controls.iter().any(|sc| sc.eq_ignore_ascii_case(c))
                    || hay.contains(&c.to_lowercase())
            })
            .unwrap_or(true);
        let ctl_fam_match = ctl_family
            .as_deref()
            .map(|f| {
                item.suggested_controls
                    .iter()
                    .any(|sc| sc.to_uppercase().starts_with(&format!("{f}-")))
            })
            .unwrap_or(false);

        if ctl_filter.is_some() && !ctl_exact && !ctl_fam_match {
            continue;
        }
        if let Some(tf) = type_filter
            && !item.artifact_type.to_lowercase().contains(&tf.to_lowercase())
        {
            continue;
        }

        let mut token_hits = 0i64;
        if !tokens.is_empty() {
            for t in &tokens {
                if hay.contains(t.as_str()) {
                    token_hits += if raw_query.to_lowercase().contains(t.as_str()) {
                        12
                    } else {
                        6
                    };
                }
            }
            if token_hits == 0 {
                continue;
            }
        }

        let mut score = 64i64 + token_hits.min(28);
        if ctl_exact && ctl_filter.is_some() {
            score = (score + 25).min(99);
        } else if ctl_fam_match && ctl_filter.is_some() {
            score = (score + 10).min(95);
        }
        if !item.diagram_spec_json.is_empty() {
            score = (score + 3).min(99);
        }
        item.ai_score = score.clamp(50, 99);

        *source_counts.entry(item.source_system.clone()).or_insert(0) += 1;

        if let Some(sf) = src_filter
            && !item.source_system.eq_ignore_ascii_case(sf)
        {
            continue;
        }
        scored.push(item);
    }

    scored.sort_by(|a, b| {
        b.ai_score
            .cmp(&a.ai_score)
            .then_with(|| a.source_system.cmp(&b.source_system))
            .then_with(|| a.title.cmp(&b.title))
    });

    let recommended_ids: Vec<String> = scored
        .iter()
        .filter(|i| i.pulled_evidence_id.is_none())
        .take(3)
        .map(|i| i.id.clone())
        .collect();
    let mut covered_set: Vec<String> = Vec::new();
    let mut obj_set: Vec<String> = Vec::new();
    for item in scored.iter().take(5) {
        for c in &item.suggested_controls {
            if !covered_set.contains(c) {
                covered_set.push(c.clone());
            }
        }
        for o in &item.suggested_objectives {
            if !obj_set.contains(o) {
                obj_set.push(o.clone());
            }
        }
    }

    let headline = if let Some(c) = ctl_filter.as_deref() {
        format!(
            "AI identified {} cross-system artifact(s) substantiating {}",
            scored.len(),
            c
        )
    } else if !raw_query.is_empty() {
        format!(
            "AI synthesized {} match(es) across {} connected sources for \"{}\"",
            scored.len(),
            source_counts.len(),
            raw_query
        )
    } else {
        format!(
            "{} indexed engineering artifacts ready across Jama, Cameo, SharePoint, Confluence, Box, Quip & LucidDiagram",
            scored.len()
        )
    };
    let summary = if scored.is_empty() {
        "No federated artifacts matched the current filter combination. Clear a source or widen search keywords.".to_string()
    } else {
        let top_sources: Vec<String> = scored
            .iter()
            .take(4)
            .map(|i| format!("{} ({})", i.source_system, i.external_id))
            .collect();
        format!(
            "Top evidence candidates: {}. Covering {} controls and {} SP 800-53A objectives.",
            top_sources.join(", "),
            covered_set.len(),
            obj_set.len()
        )
    };

    let matched = scored.len();
    Ok(Json(FederatedSearchResp {
        total_indexed,
        matched,
        source_counts,
        ai_synthesis: AiSynthesisDto {
            headline,
            summary,
            recommended_ids,
            covered_controls: covered_set,
            suggested_objectives: obj_set,
        },
        items: scored,
    }))
}

async fn get_federated_artifact(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<FederatedArtifactDto>> {
    let db = state.db();
    let empty_map = HashMap::new();
    let row = db
        .query_row(
            "SELECT id, source_system, external_id, title, artifact_type, project_space, author, external_url,
                    last_modified, classification, version_label, sha256, summary, content_markdown,
                    diagram_spec_json, suggested_controls_json, suggested_objectives_json, ai_highlights_json
             FROM federated_artifacts WHERE id = ?1 OR external_id = ?1 LIMIT 1",
            [&id],
            |r| map_federated_row(r, &empty_map),
        )
        .map_err(|_| AppError::NotFound(format!("Federated artifact '{id}' not found")))?;
    Ok(Json(row))
}

#[derive(Debug, Deserialize)]
pub(crate) struct PullFederatedItem {
    pub(crate) federated_id: String,
    pub(crate) control_codes: Vec<String>,
    pub(crate) objective_ids: Option<Vec<String>>,
    pub(crate) requirement_code: Option<String>,
    pub(crate) also_create_requirement: Option<bool>,
    pub(crate) citation_locator: Option<String>,
    pub(crate) citation_excerpt: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct PullFederatedReq {
    pub(crate) items: Vec<PullFederatedItem>,
}

pub(crate) async fn pull_federated_evidence(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<PullFederatedReq>,
) -> AppResult<(StatusCode, Json<serde_json::Value>)> {
    if req.items.is_empty() {
        return Err(AppError::BadRequest("Select at least one artifact to pull".into()));
    }
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ts = now_iso();
    let renew_by = today_plus_days(180);
    let empty_map = HashMap::new();
    let mut pulled_evidence_ids = Vec::new();
    let mut created_req_ids = Vec::new();
    let mut touched_controls: HashSet<String> = HashSet::new();

    let tx = db.transaction()?;

    for item in &req.items {
        let fed = tx
            .query_row(
                "SELECT id, source_system, external_id, title, artifact_type, project_space, author, external_url,
                        last_modified, classification, version_label, sha256, summary, content_markdown,
                        diagram_spec_json, suggested_controls_json, suggested_objectives_json, ai_highlights_json
                 FROM federated_artifacts WHERE id = ?1 OR external_id = ?1 LIMIT 1",
                [&item.federated_id],
                |r| map_federated_row(r, &empty_map),
            )
            .map_err(|_| AppError::NotFound(format!("Federated artifact '{}' not found", item.federated_id)))?;

        let mut ctl_list: Vec<String> = item
            .control_codes
            .iter()
            .map(|c| c.trim().to_uppercase())
            .filter(|c| !c.is_empty())
            .collect();
        if ctl_list.is_empty() {
            ctl_list = fed.suggested_controls.clone();
        }
        for c in &ctl_list {
            touched_controls.insert(c.clone());
        }
        let primary_ctl = ctl_list.first().cloned().unwrap_or_default();
        let ctl_csv = ctl_list.join(", ");

        let mut req_code = item
            .requirement_code
            .as_deref()
            .unwrap_or("")
            .trim()
            .to_uppercase();

        if item.also_create_requirement == Some(true) {
            let new_req_id = state.next_id("req");
            let new_req_code = next_code_seq(&tx, "requirements", Some(&program_id), "REQ", 110)?;
            let ctls_json = serde_json::to_string(&ctl_list).unwrap_or_else(|_| "[]".into());
            tx.execute(
                "INSERT INTO requirements (id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, 'System Enclave', ?6, ?7, 'Approved', ?8)",
                params![new_req_id, program_id, new_req_code, fed.title, fed.summary, ctls_json, actor, ts],
            )?;
            for cc in &ctl_list {
                let mid = format!("{new_req_id}-map-{cc}");
                tx.execute(
                    "INSERT OR IGNORE INTO requirement_control_mappings (id, requirement_id, program_id, control_code, objective_id)
                     VALUES (?1, ?2, ?3, ?4, '')",
                    params![mid, new_req_id, program_id, cc],
                )?;
            }
            req_code = new_req_code;
            created_req_ids.push(new_req_id);
        }

        // Create backing file snapshot of the pulled artifact content
        let file_id = state.next_id("file");
        let file_name = format!(
            "{}-{}.md",
            fed.source_system.to_lowercase(),
            fed.external_id.to_lowercase()
        );
        let file_bytes = fed.content_markdown.as_bytes();
        let file_size = file_bytes.len() as i64;
        tx.execute(
            "INSERT INTO files (id, name, mime, size, kind, entity_type, entity_id, data, uploaded_by, uploaded_at)
             VALUES (?1, ?2, 'text/markdown; charset=utf-8', ?3, 'evidence', 'federated', ?4, ?5, ?6, ?7)",
            params![file_id, file_name, file_size, fed.external_id, file_bytes, actor, ts],
        )?;

        let existing_ev_id: Option<String> = tx
            .query_row(
                "SELECT id FROM evidence WHERE program_id = ?1 AND external_id = ?2 LIMIT 1",
                params![&program_id, &fed.external_id],
                |r| r.get(0),
            )
            .ok();

        let ev_id = if let Some(eid) = existing_ev_id {
            tx.execute(
                "UPDATE evidence SET control_code = ?1, requirement_code = COALESCE(NULLIF(?2, ''), requirement_code),
                        file_id = ?3, file_name = ?4, collected_at = ?5, content_preview = ?6, diagram_spec_json = ?7,
                        external_url = ?8, source_system = ?9
                 WHERE id = ?10",
                params![
                    primary_ctl,
                    req_code,
                    file_id,
                    file_name,
                    &ts[..10],
                    fed.content_markdown,
                    fed.diagram_spec_json,
                    fed.external_url,
                    fed.source_system,
                    eid
                ],
            )?;
            eid
        } else {
            let nid = state.next_id("ev");
            let code = next_code_seq(&tx, "evidence", Some(&program_id), "EV", 101)?;
            tx.execute(
                "INSERT INTO evidence (id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                                       file_id, file_name, collected_at, renew_by, review_note, source_system, external_id,
                                       external_url, content_preview, diagram_spec_json)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'Pending review', ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)",
                params![
                    nid,
                    program_id,
                    code,
                    fed.title,
                    fed.artifact_type,
                    req_code,
                    primary_ctl,
                    actor,
                    file_id,
                    file_name,
                    &ts[..10],
                    renew_by,
                    format!("Pulled from {} ({} · {})", fed.source_system, fed.external_id, fed.version_label),
                    fed.source_system,
                    fed.external_id,
                    fed.external_url,
                    fed.content_markdown,
                    fed.diagram_spec_json,
                ],
            )?;
            nid
        };

        tx.execute(
            "UPDATE files SET entity_type = 'evidence', entity_id = ?1 WHERE id = ?2",
            params![ev_id, file_id],
        )?;

        let max_v: i64 = tx.query_row(
            "SELECT COALESCE(MAX(version_num), 0) FROM evidence_versions WHERE evidence_id = ?1",
            [&ev_id],
            |r| r.get(0),
        )?;
        let vid = state.next_id("evv");
        tx.execute(
            "INSERT INTO evidence_versions (id, evidence_id, version_num, file_name, file_path, file_size, sha256, uploaded_by, notes, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![
                vid,
                ev_id,
                max_v + 1,
                file_name,
                file_id,
                file_size,
                fed.sha256,
                actor,
                format!("Synced from {} {}", fed.source_system, fed.version_label),
                ts
            ],
        )?;

        let default_loc = fed
            .ai_highlights
            .first()
            .map(|h| h.locator.clone())
            .unwrap_or_else(|| format!("{} {}", fed.source_system, fed.version_label));
        let default_exc = fed
            .ai_highlights
            .first()
            .map(|h| h.excerpt.clone())
            .unwrap_or_else(|| fed.summary.clone());
        let locator = item
            .citation_locator
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(&default_loc)
            .to_string();
        let excerpt = item
            .citation_excerpt
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .unwrap_or(&default_exc)
            .to_string();

        let obj_ids = item
            .objective_ids
            .clone()
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| vec![fed.suggested_objectives.first().cloned().unwrap_or_default()]);
        for cc in &ctl_list {
            for oid in &obj_ids {
                let exists_cit: i64 = tx
                    .query_row(
                        "SELECT COUNT(*) FROM evidence_citations WHERE evidence_id = ?1 AND UPPER(control_code) = UPPER(?2) AND objective_id = ?3",
                        params![&ev_id, cc, oid],
                        |r| r.get(0),
                    )
                    .unwrap_or(0);
                if exists_cit == 0 {
                    let cid = state.next_id("cit");
                    tx.execute(
                        "INSERT INTO evidence_citations (id, evidence_id, program_id, control_code, objective_id, locator, excerpt)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                        params![cid, ev_id, program_id, cc, oid, locator, excerpt],
                    )?;
                }
            }
            tx.execute(
                "UPDATE controls SET assessment_status = 'Not assessed', updated_at = ?1
                 WHERE program_id = ?2 AND UPPER(code) = UPPER(?3) AND assessment_status IN ('No evidence', 'No requirement')",
                params![ts, program_id, cc],
            )?;
        }

        record_audit(
            &tx,
            &actor,
            "evidence.federated_pull",
            "evidence",
            &ev_id,
            Some(&program_id),
            &format!("Pulled {} artifact {} ({}) -> {}", fed.source_system, fed.external_id, fed.title, ctl_csv),
        )?;
        pulled_evidence_ids.push(ev_id);
    }

    tx.commit()?;

    if !touched_controls.is_empty() {
        recalculate_program_control_statuses(&db, &program_id)?;
    }

    Ok((
        StatusCode::CREATED,
        Json(serde_json::json!({
            "pulled_count": pulled_evidence_ids.len(),
            "evidence_ids": pulled_evidence_ids,
            "requirement_ids": created_req_ids,
        })),
    ))
}
