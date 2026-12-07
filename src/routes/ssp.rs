use axum::{
    extract::Path,
    extract::State,
    http::{header, HeaderMap, StatusCode},
    response::Response,
    routing::{get, patch, post},
    Json, Router,
};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::models::{
    CreateSspRevisionReq, SspRevision, SspSection, UpdateSspSectionReq,
};
use crate::services::assurance::{
    build_oscal_ssp_json, build_program_overview, map_control, natural_control_sort_key,
};
use crate::state::{actor_from_headers, now_iso, record_audit, AppState};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/programs/{id}/ssp", get(get_ssp))
        .route("/api/ssp/sections/{id}", patch(update_section))
        .route("/api/programs/{id}/ssp/revisions", post(create_revision))
        .route("/api/ssp/revisions/{id}/sign", post(sign_revision))
        .route("/api/ssp/revisions/{id}/snapshot", get(get_revision_snapshot))
        .route("/api/programs/{id}/ssp/comments", post(create_ssp_comment))
        .route("/api/ssp/comments/{id}", patch(toggle_ssp_comment))
        .route("/api/programs/{id}/ssp/draft-narrative", post(draft_ssp_narrative))
        .route("/api/programs/{id}/ssp/export/{fmt}", get(export_ssp))
}

#[derive(Serialize)]
pub(crate) struct SspSignoff {
    pub(crate) revision_id: String,
    pub(crate) issm_signed_by: String,
    pub(crate) issm_signed_at: String,
    pub(crate) ao_signed_by: String,
    pub(crate) ao_signed_at: String,
}

#[derive(Serialize)]
pub(crate) struct SspCommentRow {
    pub(crate) id: String,
    pub(crate) program_id: String,
    pub(crate) section_key: String,
    pub(crate) author: String,
    pub(crate) author_role: String,
    pub(crate) body: String,
    pub(crate) resolved: bool,
    pub(crate) created_at: String,
}

#[derive(Serialize)]
pub(crate) struct SspBundle {
    pub(crate) sections: Vec<SspSection>,
    pub(crate) revisions: Vec<SspRevision>,
    pub(crate) signoffs: Vec<SspSignoff>,
    pub(crate) comments: Vec<SspCommentRow>,
    pub(crate) live_data: serde_json::Value,
    pub(crate) readiness: serde_json::Value,
}

const STANDARD_13_SECTIONS: [(&str, &str); 13] = [
    ("s1", "1 · System Identification & Mission Purpose"),
    ("s2", "2 · Security Categorization (FIPS 199 / CNSSI 1253)"),
    ("s3", "3 · System Owner & Program Roles"),
    ("s4", "4 · Operational Status & Lifecycle Phase"),
    ("s5", "5 · Authorization Boundary & Architecture"),
    ("s6", "6 · System Environment & Hardware Baseline"),
    ("s7", "7 · System Interconnections & PPSM Ports"),
    ("s8", "8 · Common Control Inheritance & Providers"),
    ("s9", "9 · Continuous Monitoring (ConMon) Strategy"),
    ("s10", "10 · Applicable Laws, Directives & Policies"),
    ("s11", "11 · Control Implementation Statements (All Baseline Controls)"),
    ("s12", "12 · Plan Attachments, SAR & POA&M Cross-References"),
    ("s13", "13 · Executive Sign-Off & Authorization Transmittal"),
];

pub(crate) async fn get_ssp(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<SspBundle>> {
    let mut db = state.db();
    let prog_exists: i64 = db.query_row(
        "SELECT COUNT(*) FROM programs WHERE id = ?1",
        [&program_id],
        |r| r.get(0),
    )?;
    if prog_exists == 0 {
        return Err(AppError::NotFound("Program not found".into()));
    }
    let ts = now_iso();
    {
        let tx = db.transaction()?;
        for (skey, stitle) in STANDARD_13_SECTIONS {
            let exists: i64 = tx.query_row(
                "SELECT COUNT(*) FROM ssp_sections WHERE program_id = ?1 AND section_key = ?2",
                params![&program_id, skey],
                |r| r.get(0),
            )?;
            if exists == 0 {
                let sid = format!("{program_id}-ssp-{skey}");
                let default_body = match skey {
                    "s7" => "Live bound interconnection and PPSM port schedule attached below.",
                    "s8" => "Inherited and hybrid controls mapped to Common Control Providers.",
                    "s9" => "Ongoing ConMon automation checks and scan cadence defined in live table below.",
                    "s10" => "Governed by DoDI 8500.01, DoDI 8510.01 (RMF), NIST SP 800-53 Rev 5, and program policies.",
                    "s11" => "All tailored baseline control implementation statements, ODPs, and @component narratives render dynamically from the live control register below.",
                    "s12" => "Supplemental security plans, SAR results, and active POA&Ms tracked across program registers.",
                    "s13" => "Requires dual sign-off (ISSM technical certification followed by AO approval) on the active SSP revision.",
                    _ => "Section authored for program authorization package.",
                };
                tx.execute(
                    "INSERT OR IGNORE INTO ssp_sections (id, program_id, section_key, title, content, status, updated_by, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, 'Draft', 'System', ?6)",
                    params![sid, &program_id, skey, stitle, default_body, ts],
                )?;
            }
        }
        tx.commit()?;
    }

    let mut s_stmt = db.prepare(
        "SELECT id, program_id, section_key, title, content, status, updated_by, updated_at
         FROM ssp_sections WHERE program_id = ?1",
    )?;
    let mut sections = s_stmt
        .query_map([&program_id], |r| {
            Ok(SspSection {
                id: r.get(0)?,
                program_id: r.get(1)?,
                section_key: r.get(2)?,
                title: r.get(3)?,
                content: r.get(4)?,
                status: r.get(5)?,
                updated_by: r.get(6)?,
                updated_at: r.get(7)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    sections.sort_by_key(|s| {
        s.section_key
            .trim_start_matches('s')
            .parse::<i64>()
            .unwrap_or(99)
    });

    let mut r_stmt = db.prepare(
        "SELECT id, program_id, rev_number, title, status, created_by, summary, created_at
         FROM ssp_revisions WHERE program_id = ?1 ORDER BY rev_number DESC",
    )?;
    let revisions = r_stmt
        .query_map([&program_id], |r| {
            Ok(SspRevision {
                id: r.get(0)?,
                program_id: r.get(1)?,
                rev_number: r.get(2)?,
                title: r.get(3)?,
                status: r.get(4)?,
                created_by: r.get(5)?,
                summary: r.get(6)?,
                created_at: r.get(7)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut so_stmt = db.prepare(
        "SELECT revision_id, issm_signed_by, issm_signed_at, ao_signed_by, ao_signed_at
         FROM ssp_revision_snapshots WHERE program_id = ?1",
    )?;
    let signoffs = so_stmt
        .query_map([&program_id], |r| {
            Ok(SspSignoff {
                revision_id: r.get(0)?,
                issm_signed_by: r.get(1)?,
                issm_signed_at: r.get(2)?,
                ao_signed_by: r.get(3)?,
                ao_signed_at: r.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut cm_stmt = db.prepare(
        "SELECT id, program_id, section_key, author, author_role, body, resolved, created_at
         FROM ssp_comments WHERE program_id = ?1 ORDER BY created_at DESC",
    )?;
    let comments = cm_stmt
        .query_map([&program_id], |r| {
            Ok(SspCommentRow {
                id: r.get(0)?,
                program_id: r.get(1)?,
                section_key: r.get(2)?,
                author: r.get(3)?,
                author_role: r.get(4)?,
                body: r.get(5)?,
                resolved: r.get::<_, i64>(6)? != 0,
                created_at: r.get(7)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let overview = build_program_overview(&db, &program_id)?;

    let roles: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT user_name, rmf_role FROM program_roles WHERE program_id = ?1 ORDER BY rmf_role",
        )?;
        st.query_map([&program_id], |r| {
            Ok(serde_json::json!({ "user_name": r.get::<_, String>(0)?, "rmf_role": r.get::<_, String>(1)? }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let systems: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT id, code, name, kind, status, owner FROM systems WHERE program_id = ?1 ORDER BY code",
        )?;
        st.query_map([&program_id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?, "code": r.get::<_, String>(1)?,
                "name": r.get::<_, String>(2)?, "kind": r.get::<_, String>(3)?,
                "status": r.get::<_, String>(4)?, "owner": r.get::<_, String>(5)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let interconnections: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT code, partner_system, agreement_type, direction, classification, status FROM interconnections WHERE program_id = ?1 ORDER BY code",
        )?;
        st.query_map([&program_id], |r| {
            Ok(serde_json::json!({
                "code": r.get::<_, String>(0)?, "partner_system": r.get::<_, String>(1)?,
                "agreement_type": r.get::<_, String>(2)?, "direction": r.get::<_, String>(3)?,
                "classification": r.get::<_, String>(4)?, "status": r.get::<_, String>(5)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let ppsm: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT port, protocol, service_name, source_zone || ' → ' || dest_zone, status, cal_level FROM ppsm_entries WHERE program_id = ?1 ORDER BY port",
        )?;
        st.query_map([&program_id], |r| {
            Ok(serde_json::json!({
                "port": r.get::<_, String>(0)?, "protocol": r.get::<_, String>(1)?,
                "service": r.get::<_, String>(2)?, "boundary": r.get::<_, String>(3)?,
                "approval_status": r.get::<_, String>(4)?, "cal_level": r.get::<_, String>(5)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let conmon: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT code, title, frequency, control_code, result, next_due FROM conmon_checks WHERE program_id = ?1 ORDER BY code",
        )?;
        st.query_map([&program_id], |r| {
            Ok(serde_json::json!({
                "code": r.get::<_, String>(0)?, "title": r.get::<_, String>(1)?,
                "frequency": r.get::<_, String>(2)?, "control_code": r.get::<_, String>(3)?,
                "result": r.get::<_, String>(4)?, "next_due": r.get::<_, String>(5)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let policies: Vec<serde_json::Value> = {
        let mut st = db.prepare(
            "SELECT code, title, category, status, next_review FROM policies WHERE program_id = ?1 ORDER BY code",
        )?;
        st.query_map([&program_id], |r| {
            Ok(serde_json::json!({
                "code": r.get::<_, String>(0)?, "title": r.get::<_, String>(1)?,
                "category": r.get::<_, String>(2)?, "status": r.get::<_, String>(3)?,
                "next_review": r.get::<_, String>(4)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };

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

    let approved_secs = sections
        .iter()
        .filter(|s| matches!(s.status.as_str(), "Approved" | "Reviewed"))
        .count();
    let with_narrative = controls
        .iter()
        .filter(|c| !c.narrative.trim().is_empty())
        .count();
    let sec_pct = if sections.is_empty() {
        0
    } else {
        (approved_secs * 100) / sections.len()
    };
    let narr_pct = if controls.is_empty() {
        0
    } else {
        (with_narrative * 100) / controls.len()
    };
    let overall_readiness = (sec_pct + narr_pct) / 2;

    let live_data = serde_json::json!({
        "program": overview.program,
        "posture": overview.posture,
        "roles": roles,
        "systems": systems,
        "interconnections": interconnections,
        "ppsm": ppsm,
        "conmon": conmon,
        "policies": policies,
        "controls": controls,
    });
    let readiness = serde_json::json!({
        "overall_pct": overall_readiness,
        "sections_ready": approved_secs,
        "sections_total": sections.len(),
        "narratives_complete": with_narrative,
        "controls_total": controls.len(),
        "unresolved_comments": comments.iter().filter(|c| !c.resolved).count(),
    });

    Ok(Json(SspBundle {
        sections,
        revisions,
        signoffs,
        comments,
        live_data,
        readiness,
    }))
}

pub(crate) async fn update_section(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateSspSectionReq>,
) -> AppResult<Json<SspSection>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ex: SspSection = db.query_row(
        "SELECT id, program_id, section_key, title, content, status, updated_by, updated_at FROM ssp_sections WHERE id = ?1",
        [&id],
        |r| {
            Ok(SspSection {
                id: r.get(0)?,
                program_id: r.get(1)?,
                section_key: r.get(2)?,
                title: r.get(3)?,
                content: r.get(4)?,
                status: r.get(5)?,
                updated_by: r.get(6)?,
                updated_at: r.get(7)?,
            })
        },
    )?;
    let status = req.status.unwrap_or(ex.status);
    let ts = now_iso();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE ssp_sections SET content=?1, status=?2, updated_by=?3, updated_at=?4 WHERE id=?5",
        params![req.content, status, actor, ts, id],
    )?;
    record_audit(
        &tx,
        &actor,
        "ssp.edit",
        "ssp_section",
        &id,
        Some(&ex.program_id),
        &format!("Updated SSP {}", ex.title),
    )?;
    tx.commit()?;

    let updated = db.query_row(
        "SELECT id, program_id, section_key, title, content, status, updated_by, updated_at FROM ssp_sections WHERE id = ?1",
        [&id],
        |r| {
            Ok(SspSection {
                id: r.get(0)?,
                program_id: r.get(1)?,
                section_key: r.get(2)?,
                title: r.get(3)?,
                content: r.get(4)?,
                status: r.get(5)?,
                updated_by: r.get(6)?,
                updated_at: r.get(7)?,
            })
        },
    )?;
    Ok(Json(updated))
}

pub(crate) async fn create_revision(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateSspRevisionReq>,
) -> AppResult<(StatusCode, Json<SspRevision>)> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let max_rev: i64 = db.query_row(
        "SELECT COALESCE(MAX(rev_number), 0) FROM ssp_revisions WHERE program_id = ?1",
        [&program_id],
        |r| r.get(0),
    )?;
    let rev_num = max_rev + 1;
    let id = state.next_id("ssp-rev");
    let title = req
        .title
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("Revision {rev_num} · Program Snapshot"));
    let status = req.status.unwrap_or_else(|| "Draft".into());
    let summary = req
        .summary
        .unwrap_or_else(|| format!("Created Revision {rev_num} snapshot"));
    let ts = now_iso();

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO ssp_revisions (id, program_id, rev_number, title, status, created_by, summary, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![id, program_id, rev_num, title, status, actor, summary, ts],
    )?;

    // Capture immutable snapshot of sections & controls
    let snap_sections: Vec<serde_json::Value> = {
        let mut st = tx.prepare(
            "SELECT section_key, title, status, content FROM ssp_sections WHERE program_id = ?1 ORDER BY section_key",
        )?;
        st.query_map([&program_id], |r| {
            Ok(serde_json::json!({
                "section_key": r.get::<_, String>(0)?,
                "title": r.get::<_, String>(1)?,
                "status": r.get::<_, String>(2)?,
                "content": r.get::<_, String>(3)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let snap_controls: Vec<serde_json::Value> = {
        let mut st = tx.prepare(
            "SELECT code, implementation_status, assessment_status, narrative FROM controls WHERE program_id = ?1 ORDER BY code",
        )?;
        st.query_map([&program_id], |r| {
            Ok(serde_json::json!({
                "code": r.get::<_, String>(0)?,
                "implementation_status": r.get::<_, String>(1)?,
                "assessment_status": r.get::<_, String>(2)?,
                "narrative": r.get::<_, String>(3)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let snapshot_json = serde_json::json!({
        "rev_number": rev_num,
        "title": title,
        "captured_at": ts,
        "sections": snap_sections,
        "controls": snap_controls,
    })
    .to_string();
    tx.execute(
        "INSERT OR REPLACE INTO ssp_revision_snapshots (revision_id, program_id, snapshot_json, issm_signed_by, issm_signed_at, ao_signed_by, ao_signed_at)
         VALUES (?1, ?2, ?3, '', '', '', '')",
        params![id, program_id, snapshot_json],
    )?;

    record_audit(
        &tx,
        &actor,
        "ssp.revision",
        "ssp_revision",
        &id,
        Some(&program_id),
        &format!("Created SSP {title} ({status})"),
    )?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(SspRevision {
            id,
            program_id,
            rev_number: rev_num,
            title,
            status,
            created_by: actor,
            summary,
            created_at: ts,
        }),
    ))
}

#[derive(Deserialize)]
pub(crate) struct SignSspReq {
    pub(crate) role: String,
}

pub(crate) async fn sign_revision(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<SignSspReq>,
) -> AppResult<Json<SspSignoff>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let rev: SspRevision = db.query_row(
        "SELECT id, program_id, rev_number, title, status, created_by, summary, created_at FROM ssp_revisions WHERE id = ?1",
        [&id],
        |r| {
            Ok(SspRevision {
                id: r.get(0)?,
                program_id: r.get(1)?,
                rev_number: r.get(2)?,
                title: r.get(3)?,
                status: r.get(4)?,
                created_by: r.get(5)?,
                summary: r.get(6)?,
                created_at: r.get(7)?,
            })
        },
    )?;
    let ts = now_iso();
    let is_ao = req.role.eq_ignore_ascii_case("AO");
    let tx = db.transaction()?;
    tx.execute(
        "INSERT OR IGNORE INTO ssp_revision_snapshots (revision_id, program_id, snapshot_json, issm_signed_by, issm_signed_at, ao_signed_by, ao_signed_at)
         VALUES (?1, ?2, '{}', '', '', '', '')",
        params![id, rev.program_id],
    )?;
    if is_ao {
        tx.execute(
            "UPDATE ssp_revision_snapshots SET ao_signed_by = ?1, ao_signed_at = ?2 WHERE revision_id = ?3",
            params![actor, ts, id],
        )?;
    } else {
        tx.execute(
            "UPDATE ssp_revision_snapshots SET issm_signed_by = ?1, issm_signed_at = ?2 WHERE revision_id = ?3",
            params![actor, ts, id],
        )?;
    }
    let signoff = tx.query_row(
        "SELECT revision_id, issm_signed_by, issm_signed_at, ao_signed_by, ao_signed_at FROM ssp_revision_snapshots WHERE revision_id = ?1",
        [&id],
        |r| {
            Ok(SspSignoff {
                revision_id: r.get(0)?,
                issm_signed_by: r.get(1)?,
                issm_signed_at: r.get(2)?,
                ao_signed_by: r.get(3)?,
                ao_signed_at: r.get(4)?,
            })
        },
    )?;
    if !signoff.issm_signed_by.is_empty() && !signoff.ao_signed_by.is_empty() {
        tx.execute(
            "UPDATE ssp_revisions SET status = 'Published' WHERE id = ?1",
            [&id],
        )?;
    }
    record_audit(
        &tx,
        &actor,
        "ssp.sign",
        "ssp_revision",
        &id,
        Some(&rev.program_id),
        &format!("Signed SSP {} as {}", rev.title, if is_ao { "AO" } else { "ISSM" }),
    )?;
    tx.commit()?;
    Ok(Json(signoff))
}

async fn get_revision_snapshot(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db();
    let raw: Option<String> = db
        .query_row(
            "SELECT snapshot_json FROM ssp_revision_snapshots WHERE revision_id = ?1",
            [&id],
            |r| r.get(0),
        )
        .optional()?;
    let val = raw
        .and_then(|s| serde_json::from_str::<serde_json::Value>(&s).ok())
        .unwrap_or_else(|| serde_json::json!({ "sections": [], "controls": [] }));
    Ok(Json(val))
}

#[derive(Deserialize)]
struct CreateSspCommentReq {
    section_key: String,
    body: String,
    author_role: Option<String>,
}

async fn create_ssp_comment(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateSspCommentReq>,
) -> AppResult<(StatusCode, Json<SspCommentRow>)> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let id = state.next_id("sspc");
    let ts = now_iso();
    let role = req.author_role.unwrap_or_else(|| "ISSM".into());
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO ssp_comments (id, program_id, section_key, author, author_role, body, resolved, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0, ?7)",
        params![id, program_id, req.section_key, actor, role, req.body, ts],
    )?;
    record_audit(
        &tx,
        &actor,
        "ssp.comment.create",
        "ssp_comment",
        &id,
        Some(&program_id),
        &format!("Added SSP comment on section {}", req.section_key),
    )?;
    tx.commit()?;
    Ok((
        StatusCode::CREATED,
        Json(SspCommentRow {
            id,
            program_id,
            section_key: req.section_key,
            author: actor,
            author_role: role,
            body: req.body,
            resolved: false,
            created_at: ts,
        }),
    ))
}

#[derive(Deserialize)]
struct ToggleCommentReq {
    resolved: bool,
}

async fn toggle_ssp_comment(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<ToggleCommentReq>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let (program_id, section_key): (String, String) = db
        .query_row(
            "SELECT program_id, section_key FROM ssp_comments WHERE id = ?1",
            [&id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?
        .ok_or_else(|| AppError::NotFound("SSP comment not found".into()))?;
    let tx = db.transaction()?;
    let rows = tx.execute(
        "UPDATE ssp_comments SET resolved = ?1 WHERE id = ?2",
        params![if req.resolved { 1 } else { 0 }, id],
    )?;
    if rows == 0 {
        return Err(AppError::NotFound("SSP comment not found".into()));
    }
    record_audit(
        &tx,
        &actor,
        "ssp.comment.toggle",
        "ssp_comment",
        &id,
        Some(&program_id),
        &format!(
            "{} SSP comment on section {}",
            if req.resolved { "Resolved" } else { "Reopened" },
            section_key
        ),
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct DraftNarrativeReq {
    section_key: Option<String>,
    control_code: Option<String>,
}

async fn draft_ssp_narrative(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
    Json(req): Json<DraftNarrativeReq>,
) -> AppResult<Json<serde_json::Value>> {
    let db = state.db();
    let ov = build_program_overview(&db, &program_id)?;
    let draft = if let Some(code) = req.control_code.as_deref().filter(|s| !s.trim().is_empty()) {
        let up = code.trim().to_uppercase();
        let req_count: i64 = db.query_row(
            "SELECT COUNT(*) FROM requirement_control_mappings WHERE program_id = ?1 AND UPPER(control_code) = ?2",
            params![&program_id, &up],
            |r| r.get(0),
        )?;
        let ev_titles: Vec<String> = {
            let mut st = db.prepare(
                "SELECT code || ': ' || title FROM evidence WHERE program_id = ?1 AND UPPER(control_code) = ?2 LIMIT 4",
            )?;
            st.query_map(params![&program_id, &up], |r| r.get(0))?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        let ev_text = if ev_titles.is_empty() {
            "Pending verification artifact upload.".to_string()
        } else {
            format!("Verified by {}.", ev_titles.join("; "))
        };
        format!(
            "{} enforces {} ({}) across {} allocated boundaries with {} mapped requirement(s). {}",
            ov.program.code, up, ov.program.name, ov.systems.len(), req_count, ev_text
        )
    } else {
        let skey = req.section_key.unwrap_or_else(|| "s1".into());
        format!(
            "Section {skey}: {} ({}) operates under FIPS 199 Confidentiality {}, Integrity {}, and Availability {} on host '{}'. Current RMF step is {} with {}/{} controls implemented ({} satisfied across {} subsystems).",
            ov.program.code,
            ov.program.name,
            ov.program.confidentiality,
            ov.program.integrity,
            ov.program.availability,
            ov.program.host,
            ov.program.rmf_step,
            ov.posture.implemented,
            ov.posture.total,
            ov.posture.satisfied,
            ov.systems.len()
        )
    };
    Ok(Json(serde_json::json!({ "draft": draft })))
}

fn html_escape(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

pub(crate) async fn export_ssp(
    State(state): State<AppState>,
    Path((program_id, fmt)): Path<(String, String)>,
) -> AppResult<Response> {
    let db = state.db();
    if fmt.eq_ignore_ascii_case("oscal") || fmt.eq_ignore_ascii_case("json") {
        let oscal = build_oscal_ssp_json(&db, &program_id)?;
        let body = serde_json::to_string_pretty(&oscal).map_err(crate::error::AppError::internal)?;
        return Ok(Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
            .header(
                header::CONTENT_DISPOSITION,
                format!("attachment; filename=\"{program_id}-oscal-ssp.json\""),
            )
            .body(axum::body::Body::from(body))
            .unwrap());
    }

    let overview = build_program_overview(&db, &program_id)?;
    let mut s_stmt = db.prepare(
        "SELECT title, status, updated_by, updated_at, content FROM ssp_sections WHERE program_id = ?1 ORDER BY section_key ASC",
    )?;
    let sections = s_stmt
        .query_map([&overview.program.id], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut c_stmt = db.prepare(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let mut controls = c_stmt
        .query_map([&overview.program.id], map_control)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    controls.sort_by_key(|a| natural_control_sort_key(&a.code));

    if fmt.eq_ignore_ascii_case("html") || fmt.eq_ignore_ascii_case("doc") {
        let mut html = format!(
            "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><title>{} · SSP</title>\
             <style>body{{font-family:system-ui,-apple-system,sans-serif;max-width:900px;margin:40px auto;line-height:1.5;color:#1f2128}}\
             h1,h2,h3{{color:#0f172a}}table{{width:100%;border-collapse:collapse;margin:12px 0}}\
             td,th{{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;font-size:13px}}</style></head><body>\
             <h1>{} · {} System Security Plan</h1>\
             <p><strong>Categorization:</strong> C-{} / I-{} / A-{} &middot; <strong>RMF Step:</strong> {}</p>",
            html_escape(&overview.program.code),
            html_escape(&overview.program.code),
            html_escape(&overview.program.name),
            html_escape(&overview.program.confidentiality),
            html_escape(&overview.program.integrity),
            html_escape(&overview.program.availability),
            html_escape(&overview.program.rmf_step)
        );
        for (title, status, by, at, content) in &sections {
            html.push_str(&format!(
                "<h2>{}</h2><p><em>{} · Updated by {} ({})</em></p><p>{}</p>",
                html_escape(title),
                html_escape(status),
                html_escape(by),
                html_escape(at),
                html_escape(content).replace('\n', "<br/>")
            ));
        }
        html.push_str("<h2>Section 11 · Controls</h2><table><tr><th>Code</th><th>Title</th><th>Implementation</th><th>Assessment</th><th>Narrative</th></tr>");
        for c in &controls {
            html.push_str(&format!(
                "<tr><td><strong>{}</strong></td><td>{}</td><td>{}</td><td>{}</td><td>{}</td></tr>",
                html_escape(&c.code),
                html_escape(&c.title),
                html_escape(&c.implementation_status),
                html_escape(&c.assessment_status),
                html_escape(&c.narrative)
            ));
        }
        html.push_str("</table></body></html>");
        return Ok(Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
            .header(
                header::CONTENT_DISPOSITION,
                format!("attachment; filename=\"{}-ssp.html\"", overview.program.code),
            )
            .body(axum::body::Body::from(html))
            .unwrap());
    }

    let mut md = format!(
        "# {} · {} System Security Plan\n\n- **Host:** {}\n- **Categorization (FIPS 199):** Confidentiality {} / Integrity {} / Availability {}\n- **Phase / RMF Step:** {} · {}\n\n",
        overview.program.code,
        overview.program.name,
        overview.program.host,
        overview.program.confidentiality,
        overview.program.integrity,
        overview.program.availability,
        overview.program.acq_phase,
        overview.program.rmf_step,
    );
    for (title, status, by, at, content) in sections {
        md.push_str(&format!(
            "## {title}\n*Status: {status} · Updated by {by} ({at})*\n\n{content}\n\n"
        ));
    }
    md.push_str("## Control Implementation Narratives\n\n");
    for c in controls {
        md.push_str(&format!(
            "### {} · {}\n- **Implementation:** {} | **Assessment:** {} | **Owner:** {}\n\n{}\n\n",
            c.code, c.title, c.implementation_status, c.assessment_status, c.owner, c.narrative
        ));
    }

    Ok(Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "text/markdown; charset=utf-8")
        .header(
            header::CONTENT_DISPOSITION,
            format!("attachment; filename=\"{}-ssp.md\"", overview.program.code),
        )
        .body(axum::body::Body::from(md))
        .unwrap())
}
