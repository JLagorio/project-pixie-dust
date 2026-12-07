use std::collections::{HashMap, HashSet};

use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::Response,
    routing::{delete, get, patch, post},
    Json, Router,
};
use rusqlite::params;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::error::{AppError, AppResult};
use crate::models::{
    Assessment, AssignProgramRoleReq, AuditEvent, Comment, CreateCommentReq, CreateTaskReq,
    CreateUserReq, DashboardData, ProgramRole, SearchResult, SetPrefReq, SspSection, Task,
    UpdateTaskReq, UpdateUserReq, User, WorkspaceHealth,
};
use crate::routes::catalog::{map_component, map_product, map_supplier};
use crate::services::assurance::{
    csv_cell, load_program_summaries, map_audit, map_control, map_evidence, map_finding,
    map_gate, map_poam, map_program, map_requirement, map_risk, map_stig, map_system,
    natural_control_sort_key, search_workspace,
};
use crate::state::{actor_from_headers, now_iso, record_audit, today_plus_days, AppState};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/health", get(health))
        .route("/api/dashboard", get(dashboard))
        .route("/api/search", get(search))
        .route("/api/tasks", get(list_tasks).post(create_task))
        .route("/api/tasks/{id}", patch(update_task).delete(delete_task))
        .route("/api/comments", get(list_comments).post(create_comment))
        .route("/api/comments/{id}", delete(delete_comment))
        .route("/api/users", get(list_users).post(create_user))
        .route("/api/users/{id}", patch(update_user).delete(delete_user))
        .route(
            "/api/programs/{id}/roles",
            get(list_program_roles).post(assign_program_role),
        )
        .route("/api/program-roles/{id}", delete(remove_program_role))
        .route("/api/audit", get(list_audit))
        .route("/api/prefs/{key}", get(get_pref).put(set_pref))
        .route("/api/programs/{id}/export/{kind}", get(export_program_csv))
        .route("/api/export/workspace", get(export_workspace))
        .route("/api/reset", post(reset_workspace))
}

pub(crate) fn map_task(r: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
    Ok(Task {
        id: r.get(0)?,
        program_id: r.get(1)?,
        title: r.get(2)?,
        kind: r.get(3)?,
        status: r.get(4)?,
        priority: r.get(5)?,
        owner: r.get(6)?,
        due_date: r.get(7)?,
        source_type: r.get(8)?,
        source_id: r.get(9)?,
        notes: r.get(10)?,
        created_at: r.get(11)?,
    })
}

pub(crate) async fn health(State(state): State<AppState>) -> AppResult<Json<WorkspaceHealth>> {
    let db = state.db();
    let programs_count: i64 = db.query_row("SELECT COUNT(*) FROM programs WHERE archived=0", [], |r| r.get(0))?;
    let controls_count: i64 = db.query_row("SELECT COUNT(*) FROM controls", [], |r| r.get(0))?;
    let evidence_count: i64 = db.query_row("SELECT COUNT(*) FROM evidence", [], |r| r.get(0))?;
    let files_count: i64 = db.query_row("SELECT COUNT(*) FROM files", [], |r| r.get(0))?;
    let audit_count: i64 = db.query_row("SELECT COUNT(*) FROM audit_events", [], |r| r.get(0))?;
    Ok(Json(WorkspaceHealth {
        ok: true,
        db: state.db_path.display().to_string(),
        programs_count,
        controls_count,
        evidence_count,
        files_count,
        audit_count,
    }))
}

pub(crate) async fn dashboard(State(state): State<AppState>) -> AppResult<Json<DashboardData>> {
    let db = state.db();
    let rows = load_program_summaries(&db, false)?;

    let mut t_stmt = db.prepare(
        "SELECT id, program_id, title, kind, status, priority, owner, due_date, source_type, source_id, notes, created_at
         FROM tasks ORDER BY CASE status WHEN 'Blocked' THEN 0 WHEN 'Open' THEN 1 WHEN 'In progress' THEN 2 ELSE 3 END, due_date ASC LIMIT 25",
    )?;
    let my_tasks = t_stmt
        .query_map([], map_task)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut e_stmt = db.prepare(
        "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                source_system, external_id, external_url, content_preview, diagram_spec_json
         FROM evidence WHERE status IN ('Pending review', 'Needs revision') ORDER BY collected_at DESC LIMIT 12",
    )?;
    let pending_evidence = e_stmt
        .query_map([], map_evidence)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut f_stmt = db.prepare(
        "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, deactivated_reason, reactivate_on
         FROM findings WHERE status NOT IN ('Closed', 'Fixed', 'Deactivated') AND severity IN ('Critical', 'High')
         ORDER BY CASE severity WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 ELSE 2 END, due_date ASC LIMIT 20",
    )?;
    let critical_findings = f_stmt
        .query_map([], map_finding)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut g_stmt = db.prepare(
        "SELECT id, program_id, seq, code, name, phase, status, owner, due_date, decided_by, decided_at, decision_type, conditions, criteria_json
         FROM lifecycle_gates WHERE status != 'Approved' ORDER BY due_date ASC LIMIT 8",
    )?;
    let upcoming_gates = g_stmt
        .query_map([], map_gate)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut a_stmt = db.prepare(
        "SELECT id, actor, action, entity_type, entity_id, program_id, summary, created_at
         FROM audit_events ORDER BY id DESC LIMIT 15",
    )?;
    let recent_activity = a_stmt
        .query_map([], map_audit)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(Json(DashboardData {
        programs: rows,
        my_tasks,
        pending_evidence,
        critical_findings,
        upcoming_gates,
        recent_activity,
    }))
}

#[derive(Deserialize)]
pub(crate) struct SearchQuery {
    pub q: Option<String>,
}

pub(crate) async fn search(
    State(state): State<AppState>,
    Query(q): Query<SearchQuery>,
) -> AppResult<Json<Vec<SearchResult>>> {
    let db = state.db();
    Ok(Json(search_workspace(&db, q.q.as_deref().unwrap_or(""))?))
}

#[derive(Deserialize)]
pub(crate) struct TaskQuery {
    pub program_id: Option<String>,
    pub source_type: Option<String>,
    pub source_id: Option<String>,
}

pub(crate) async fn list_tasks(
    State(state): State<AppState>,
    Query(q): Query<TaskQuery>,
) -> AppResult<Json<Vec<Task>>> {
    let db = state.db();
    let rows = if let Some(pid) = q.program_id {
        let mut stmt = db.prepare(
            "SELECT id, program_id, title, kind, status, priority, owner, due_date, source_type, source_id, notes, created_at
             FROM tasks WHERE program_id = ?1 ORDER BY due_date ASC",
        )?;
        stmt.query_map([&pid], map_task)?
            .collect::<rusqlite::Result<Vec<_>>>()?
    } else {
        let mut stmt = db.prepare(
            "SELECT id, program_id, title, kind, status, priority, owner, due_date, source_type, source_id, notes, created_at
             FROM tasks ORDER BY due_date ASC",
        )?;
        stmt.query_map([], map_task)?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    let filtered = rows
        .into_iter()
        .filter(|t| {
            let st_ok = match q.source_type.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                Some(st) => t
                    .source_type
                    .as_deref()
                    .map(|v| v.eq_ignore_ascii_case(st))
                    .unwrap_or(false),
                None => true,
            };
            let sid_ok = match q.source_id.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                Some(sid) => t
                    .source_id
                    .as_deref()
                    .map(|v| v.eq_ignore_ascii_case(sid))
                    .unwrap_or(false),
                None => true,
            };
            st_ok && sid_ok
        })
        .collect();
    Ok(Json(filtered))
}

pub(crate) async fn create_task(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateTaskReq>,
) -> AppResult<(StatusCode, Json<Task>)> {
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::BadRequest("Task title is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let id = state.next_id("tsk");
    let pid = req.program_id.unwrap_or_else(|| "PRG-1090".into());
    let kind = req.kind.unwrap_or_else(|| "Task".into());
    let priority = req.priority.unwrap_or_else(|| "Medium".into());
    let owner = req
        .owner
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| actor.clone());
    let due_date = req
        .due_date
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| today_plus_days(14));
    let source_type = req
        .source_type
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let source_id = req
        .source_id
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let notes = req.notes.unwrap_or_default();
    let ts = now_iso();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO tasks (id, program_id, title, kind, status, priority, owner, due_date, source_type, source_id, notes, created_at)
         VALUES (?1, ?2, ?3, ?4, 'Open', ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![id, pid, title, kind, priority, owner, due_date, source_type, source_id, notes, ts],
    )?;
    let audit_summary = match (&source_type, &source_id) {
        (Some(st), Some(sid)) => format!("Created task \"{title}\" on {st} {sid}"),
        _ => format!("Created task: {title}"),
    };
    record_audit(
        &tx,
        &actor,
        "task.create",
        "task",
        &id,
        Some(&pid),
        &audit_summary,
    )?;
    tx.commit()?;

    let created = db.query_row(
        "SELECT id, program_id, title, kind, status, priority, owner, due_date, source_type, source_id, notes, created_at FROM tasks WHERE id = ?1",
        [&id],
        map_task,
    )?;
    Ok((StatusCode::CREATED, Json(created)))
}

pub(crate) async fn update_task(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateTaskReq>,
) -> AppResult<Json<Task>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ex = db.query_row(
        "SELECT id, program_id, title, kind, status, priority, owner, due_date, source_type, source_id, notes, created_at FROM tasks WHERE id = ?1",
        [&id],
        map_task,
    )?;
    let title = req
        .title
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or(ex.title);
    let status = req.status.unwrap_or(ex.status);
    let priority = req.priority.unwrap_or(ex.priority);
    let owner = req.owner.unwrap_or(ex.owner);
    let due_date = req.due_date.unwrap_or(ex.due_date);
    let notes = req.notes.unwrap_or(ex.notes);

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE tasks SET title=?1, status=?2, priority=?3, owner=?4, due_date=?5, notes=?6 WHERE id=?7",
        params![title, status, priority, owner, due_date, notes, id],
    )?;
    record_audit(
        &tx,
        &actor,
        "task.update",
        "task",
        &id,
        Some(&ex.program_id),
        &format!("Task \"{}\" -> {}", title, status),
    )?;
    tx.commit()?;

    let updated = db.query_row(
        "SELECT id, program_id, title, kind, status, priority, owner, due_date, source_type, source_id, notes, created_at FROM tasks WHERE id = ?1",
        [&id],
        map_task,
    )?;
    Ok(Json(updated))
}

async fn delete_task(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ex = db.query_row(
        "SELECT id, program_id, title, kind, status, priority, owner, due_date, source_type, source_id, notes, created_at FROM tasks WHERE id = ?1",
        [&id],
        map_task,
    )?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM tasks WHERE id = ?1", [&id])?;
    record_audit(
        &tx,
        &actor,
        "task.delete",
        "task",
        &id,
        Some(&ex.program_id),
        &format!("Removed task \"{}\"", ex.title),
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
struct CommentQuery {
    entity_type: String,
    entity_id: String,
}

async fn list_comments(
    State(state): State<AppState>,
    Query(q): Query<CommentQuery>,
) -> AppResult<Json<Vec<Comment>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, entity_type, entity_id, author, author_role, visibility, body, created_at
         FROM comments WHERE entity_type = ?1 AND entity_id = ?2 ORDER BY created_at ASC",
    )?;
    let rows = stmt
        .query_map(params![q.entity_type, q.entity_id], |r| {
            Ok(Comment {
                id: r.get(0)?,
                entity_type: r.get(1)?,
                entity_id: r.get(2)?,
                author: r.get(3)?,
                author_role: r.get(4)?,
                visibility: r.get(5)?,
                body: r.get(6)?,
                created_at: r.get(7)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

pub(crate) async fn create_comment(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateCommentReq>,
) -> AppResult<(StatusCode, Json<Comment>)> {
    let body = req.body.trim().to_string();
    if body.is_empty() {
        return Err(AppError::BadRequest("Comment text cannot be empty".into()));
    }
    let actor = actor_from_headers(&headers);
    let id = state.next_id("cmt");
    let role = req.author_role.unwrap_or_else(|| "Team Member".into());
    let vis = req.visibility.unwrap_or_else(|| "Internal".into());
    let ts = now_iso();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO comments (id, entity_type, entity_id, author, author_role, visibility, body, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![id, req.entity_type, req.entity_id, actor, role, vis, body, ts],
    )?;
    let vis_label = if vis.eq_ignore_ascii_case("Assessor") {
        "assessor-visible note"
    } else {
        "internal note"
    };
    record_audit(
        &tx,
        &actor,
        "comment.create",
        &req.entity_type,
        &req.entity_id,
        req.program_id.as_deref().filter(|s| !s.trim().is_empty()),
        &format!("Added {vis_label} on {} {}", req.entity_type, req.entity_id),
    )?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(Comment {
            id,
            entity_type: req.entity_type,
            entity_id: req.entity_id,
            author: actor,
            author_role: role,
            visibility: vis,
            body,
            created_at: ts,
        }),
    ))
}

pub(crate) async fn delete_comment(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let (entity_type, entity_id): (String, String) = db
        .query_row(
            "SELECT entity_type, entity_id FROM comments WHERE id = ?1",
            [&id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| AppError::NotFound("Comment not found".into()))?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM comments WHERE id = ?1", [&id])?;
    record_audit(
        &tx,
        &actor,
        "comment.delete",
        &entity_type,
        &entity_id,
        None,
        &format!("Removed note on {} {}", entity_type, entity_id),
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

async fn list_users(State(state): State<AppState>) -> AppResult<Json<Vec<User>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, name, email, workspace_role, title, dod_8140_role, qualified, created_at
         FROM users ORDER BY created_at ASC, name ASC",
    )?;
    let rows = stmt
        .query_map([], |r| {
            Ok(User {
                id: r.get(0)?,
                name: r.get(1)?,
                email: r.get(2)?,
                workspace_role: r.get(3)?,
                title: r.get(4)?,
                dod_8140_role: r.get(5)?,
                qualified: r.get::<_, i64>(6)? != 0,
                created_at: r.get(7)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

pub(crate) async fn create_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateUserReq>,
) -> AppResult<(StatusCode, Json<User>)> {
    let name = req.name.trim().to_string();
    let email = req.email.trim().to_string();
    if name.is_empty() || email.is_empty() {
        return Err(AppError::BadRequest("Name and email are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let dup: i64 = db.query_row(
        "SELECT COUNT(*) FROM users WHERE LOWER(name) = LOWER(?1) OR LOWER(email) = LOWER(?2)",
        params![name, email],
        |r| r.get(0),
    )?;
    if dup > 0 {
        return Err(AppError::Conflict("A member with that name or email already exists".into()));
    }
    let id = state.next_id("usr");
    let role = req.workspace_role.unwrap_or_else(|| "editor".into());
    let title = req.title.unwrap_or_else(|| "Assurance Specialist".into());
    let dod = req.dod_8140_role.unwrap_or_else(|| "612 · Security Control Assessor".into());
    let qual = req.qualified.unwrap_or(true);
    let ts = now_iso();

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO users (id, name, email, workspace_role, title, dod_8140_role, qualified, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        params![id, name, email, role, title, dod, if qual { 1i64 } else { 0i64 }, ts],
    )?;
    record_audit(
        &tx,
        &actor,
        "user.invite",
        "user",
        &id,
        None,
        &format!("Invited {name} ({email}) as {role}"),
    )?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(User {
            id,
            name,
            email,
            workspace_role: role,
            title,
            dod_8140_role: dod,
            qualified: qual,
            created_at: ts,
        }),
    ))
}

async fn update_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateUserReq>,
) -> AppResult<Json<User>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let ex: User = db.query_row(
        "SELECT id, name, email, workspace_role, title, dod_8140_role, qualified, created_at FROM users WHERE id = ?1",
        [&id],
        |r| {
            Ok(User {
                id: r.get(0)?,
                name: r.get(1)?,
                email: r.get(2)?,
                workspace_role: r.get(3)?,
                title: r.get(4)?,
                dod_8140_role: r.get(5)?,
                qualified: r.get::<_, i64>(6)? != 0,
                created_at: r.get(7)?,
            })
        },
    )?;
    let email = req.email.unwrap_or(ex.email);
    let role = req.workspace_role.unwrap_or(ex.workspace_role);
    let title = req.title.unwrap_or(ex.title);
    let dod_8140_role = req.dod_8140_role.unwrap_or(ex.dod_8140_role);
    let qual = req.qualified.unwrap_or(ex.qualified);

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE users SET email=?1, workspace_role=?2, title=?3, dod_8140_role=?4, qualified=?5 WHERE id=?6",
        params![email, role, title, dod_8140_role, if qual { 1i64 } else { 0i64 }, id],
    )?;
    record_audit(
        &tx,
        &actor,
        "user.update",
        "user",
        &id,
        None,
        &format!("Updated workspace member {} ({role})", ex.name),
    )?;
    tx.commit()?;

    Ok(Json(User {
        id: ex.id,
        name: ex.name,
        email,
        workspace_role: role,
        title,
        dod_8140_role,
        qualified: qual,
        created_at: ex.created_at,
    }))
}

async fn delete_user(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let name: String = db
        .query_row("SELECT name FROM users WHERE id = ?1", [&id], |r| r.get(0))
        .map_err(|_| AppError::NotFound("User not found".into()))?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM users WHERE id = ?1", [&id])?;
    record_audit(&tx, &actor, "user.delete", "user", &id, None, &format!("Removed workspace member {name}"))?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

async fn list_program_roles(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<Vec<ProgramRole>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, program_id, user_name, rmf_role, assigned_at FROM program_roles WHERE program_id = ?1 ORDER BY assigned_at DESC",
    )?;
    let rows = stmt
        .query_map([&program_id], |r| {
            Ok(ProgramRole {
                id: r.get(0)?,
                program_id: r.get(1)?,
                user_name: r.get(2)?,
                rmf_role: r.get(3)?,
                assigned_at: r.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn assign_program_role(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<AssignProgramRoleReq>,
) -> AppResult<(StatusCode, Json<ProgramRole>)> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let dup: i64 = db.query_row(
        "SELECT COUNT(*) FROM program_roles WHERE program_id = ?1 AND LOWER(user_name) = LOWER(?2) AND LOWER(rmf_role) = LOWER(?3)",
        params![program_id, req.user_name, req.rmf_role],
        |r| r.get(0),
    )?;
    if dup > 0 {
        return Err(AppError::Conflict(format!("{} already holds role {}", req.user_name, req.rmf_role)));
    }
    let id = state.next_id("pr");
    let at = today_plus_days(0);
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO program_roles (id, program_id, user_name, rmf_role, assigned_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![id, program_id, req.user_name, req.rmf_role, at],
    )?;
    record_audit(
        &tx,
        &actor,
        "role.assign",
        "program_role",
        &id,
        Some(&program_id),
        &format!("Assigned {} as {}", req.user_name, req.rmf_role),
    )?;
    tx.commit()?;
    Ok((
        StatusCode::CREATED,
        Json(ProgramRole {
            id,
            program_id,
            user_name: req.user_name,
            rmf_role: req.rmf_role,
            assigned_at: at,
        }),
    ))
}

async fn remove_program_role(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let (pid, uname, rname): (String, String, String) = db.query_row(
        "SELECT program_id, user_name, rmf_role FROM program_roles WHERE id = ?1",
        [&id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM program_roles WHERE id = ?1", [&id])?;
    record_audit(
        &tx,
        &actor,
        "role.remove",
        "program_role",
        &id,
        Some(&pid),
        &format!("Removed {uname} from {rname}"),
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
pub(crate) struct AuditQuery {
    pub limit: Option<usize>,
}

pub(crate) async fn list_audit(
    State(state): State<AppState>,
    Query(q): Query<AuditQuery>,
) -> AppResult<Json<Vec<AuditEvent>>> {
    let db = state.db();
    let limit = q.limit.unwrap_or(200).clamp(1, 1000) as i64;
    let mut stmt = db.prepare(
        "SELECT id, actor, action, entity_type, entity_id, program_id, summary, created_at
         FROM audit_events ORDER BY id DESC LIMIT ?1",
    )?;
    let rows = stmt
        .query_map([limit], map_audit)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn get_pref(
    State(state): State<AppState>,
    Path(key): Path<String>,
) -> AppResult<Json<Value>> {
    let db = state.db();
    let raw: Option<String> = db
        .query_row(
            "SELECT value_json FROM workspace_prefs WHERE key = ?1",
            [&key],
            |r| r.get(0),
        )
        .ok();
    let value = raw
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or(Value::Null);
    Ok(Json(json!({ "key": key, "value": value })))
}

async fn set_pref(
    State(state): State<AppState>,
    Path(key): Path<String>,
    Json(req): Json<SetPrefReq>,
) -> AppResult<Json<Value>> {
    let db = state.db();
    let serialized = serde_json::to_string(&req.value).map_err(AppError::internal)?;
    db.execute(
        "INSERT INTO workspace_prefs (key, value_json, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at",
        params![key, serialized, now_iso()],
    )?;
    Ok(Json(json!({ "key": key, "value": req.value })))
}

async fn export_program_csv(
    State(state): State<AppState>,
    Path((program_id, kind)): Path<(String, String)>,
) -> AppResult<Response> {
    let db = state.db();
    let mut lines = Vec::new();
    match kind.as_str() {
        "controls" => {
            lines.push("Code,Title,Family,Baseline,Implementation,Assessment,Owner".to_string());
            let mut stmt = db.prepare(
                "SELECT code, title, family, baseline_status, implementation_status, assessment_status, owner FROM controls WHERE program_id = ?1 ORDER BY code ASC",
            )?;
            for row in stmt.query_map([&program_id], |r| {
                Ok([
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                ])
            })? {
                let cols = row?;
                lines.push(cols.iter().map(|s| csv_cell(s)).collect::<Vec<_>>().join(","));
            }
        }
        "poam" => {
            lines.push("Code,Title,Control,Severity,Status,Owner,Due Date".to_string());
            let mut stmt = db.prepare(
                "SELECT code, title, control_code, severity, status, owner, due_date FROM poam_items WHERE program_id = ?1 ORDER BY code ASC",
            )?;
            for row in stmt.query_map([&program_id], |r| {
                Ok([
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                    r.get::<_, String>(3)?,
                    r.get::<_, String>(4)?,
                    r.get::<_, String>(5)?,
                    r.get::<_, String>(6)?,
                ])
            })? {
                let cols = row?;
                lines.push(cols.iter().map(|s| csv_cell(s)).collect::<Vec<_>>().join(","));
            }
        }
        "sctm" => {
            lines.push(
                "Control,Title,Family,Baseline,Responsibility,Implementation,Assessment,Requirements,Evidence,Open Findings,Owner,Parameters,Narrative"
                    .to_string(),
            );
            let mut ctl_stmt = db.prepare(
                "SELECT id, program_id, code, title, family, baseline_status, implementation_status,
                        assessment_status, responsibility, owner, narrative, parameter_values, updated_at
                 FROM controls WHERE program_id = ?1",
            )?;
            let mut controls = ctl_stmt
                .query_map([&program_id], map_control)?
                .collect::<rusqlite::Result<Vec<_>>>()?;
            controls.sort_by_key(|c| natural_control_sort_key(&c.code));

            let mut reqs_by_ctl: HashMap<String, Vec<String>> = HashMap::new();
            let mut req_seen: HashMap<String, HashSet<String>> = HashMap::new();
            {
                let mut r_stmt = db.prepare(
                    "SELECT code, control_codes FROM requirements WHERE program_id = ?1 ORDER BY code ASC",
                )?;
                for row in r_stmt.query_map([&program_id], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                })? {
                    let (rcode, raw) = row?;
                    if let Ok(list) = serde_json::from_str::<Vec<String>>(&raw) {
                        for cc in list {
                            let up = cc.trim().to_uppercase();
                            if !up.is_empty()
                                && req_seen.entry(up.clone()).or_default().insert(rcode.clone())
                            {
                                reqs_by_ctl.entry(up).or_default().push(rcode.clone());
                            }
                        }
                    }
                }
                let mut rm_stmt = db.prepare(
                    "SELECT r.code, UPPER(m.control_code)
                     FROM requirement_control_mappings m
                     JOIN requirements r ON r.id = m.requirement_id
                     WHERE m.program_id = ?1
                     ORDER BY r.code ASC",
                )?;
                for row in rm_stmt.query_map([&program_id], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                })? {
                    let (rcode, up) = row?;
                    if !up.is_empty()
                        && req_seen.entry(up.clone()).or_default().insert(rcode.clone())
                    {
                        reqs_by_ctl.entry(up).or_default().push(rcode);
                    }
                }
            }

            let mut ev_by_ctl: HashMap<String, Vec<String>> = HashMap::new();
            let mut ev_seen: HashMap<String, HashSet<String>> = HashMap::new();
            {
                let mut e_stmt = db.prepare(
                    "SELECT code, control_code FROM evidence WHERE program_id = ?1 ORDER BY code ASC",
                )?;
                for row in e_stmt.query_map([&program_id], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                })? {
                    let (ecode, ctl_raw) = row?;
                    for part in ctl_raw.split([',', ';']) {
                        let up = part.trim().to_uppercase();
                        if !up.is_empty()
                            && ev_seen.entry(up.clone()).or_default().insert(ecode.clone())
                        {
                            ev_by_ctl.entry(up).or_default().push(ecode.clone());
                        }
                    }
                }
                let mut ec_stmt = db.prepare(
                    "SELECT e.code, UPPER(ec.control_code)
                     FROM evidence_citations ec
                     JOIN evidence e ON e.id = ec.evidence_id
                     WHERE ec.program_id = ?1
                     ORDER BY e.code ASC",
                )?;
                for row in ec_stmt.query_map([&program_id], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                })? {
                    let (ecode, up) = row?;
                    if !up.is_empty()
                        && ev_seen.entry(up.clone()).or_default().insert(ecode.clone())
                    {
                        ev_by_ctl.entry(up).or_default().push(ecode);
                    }
                }
            }

            let mut open_fnd_by_ctl: HashMap<String, i64> = HashMap::new();
            {
                let mut f_stmt = db.prepare(
                    "SELECT UPPER(control_code), COUNT(*)
                     FROM findings
                     WHERE program_id = ?1 AND status NOT IN ('Closed', 'Fixed', 'Deactivated')
                     GROUP BY UPPER(control_code)",
                )?;
                for row in f_stmt.query_map([&program_id], |r| {
                    Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
                })? {
                    let (up, cnt) = row?;
                    open_fnd_by_ctl.insert(up, cnt);
                }
            }

            for c in controls {
                let up = c.code.trim().to_uppercase();
                let reqs = reqs_by_ctl.get(&up).map(|v| v.join(", ")).unwrap_or_default();
                let evs = ev_by_ctl.get(&up).map(|v| v.join(", ")).unwrap_or_default();
                let open_fnd = open_fnd_by_ctl.get(&up).copied().unwrap_or(0).to_string();
                lines.push(
                    [
                        c.code,
                        c.title,
                        c.family,
                        c.baseline_status,
                        c.responsibility,
                        c.implementation_status,
                        c.assessment_status,
                        reqs,
                        evs,
                        open_fnd,
                        c.owner,
                        c.parameter_values,
                        c.narrative,
                    ]
                    .iter()
                    .map(|s| csv_cell(s))
                    .collect::<Vec<_>>()
                    .join(","),
                );
            }
        }
        "risks" => {
            lines.push("Title,Control,Severity,Status,Owner,Due Date,AO Decision".to_string());
            let mut stmt = db.prepare(
                "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code, finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until FROM risks WHERE program_id = ?1 ORDER BY created_at DESC",
            )?;
            for row in stmt.query_map([&program_id], map_risk)? {
                let r = row?;
                lines.push(
                    [
                        r.title,
                        r.control_code,
                        r.severity,
                        r.status,
                        r.owner,
                        r.due_date,
                        r.ao_decision.unwrap_or_default(),
                    ]
                    .iter()
                    .map(|s| csv_cell(s))
                    .collect::<Vec<_>>()
                    .join(","),
                );
            }
        }
        _ => {
            return Err(AppError::BadRequest(format!("Unknown export kind: {kind}")));
        }
    }

    Ok(Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "text/csv; charset=utf-8")
        .header(
            header::CONTENT_DISPOSITION,
            format!("attachment; filename=\"{program_id}-{kind}.csv\""),
        )
        .body(axum::body::Body::from(lines.join("\n")))
        .unwrap())
}

async fn export_workspace(State(state): State<AppState>) -> AppResult<Response> {
    let db = state.db();
    let programs = db
        .prepare("SELECT id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at, business_line, sponsor, start_date, target_date FROM programs")?
        .query_map([], map_program)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let systems = db
        .prepare("SELECT id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status FROM systems")?
        .query_map([], map_system)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let controls = db
        .prepare("SELECT id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at FROM controls")?
        .query_map([], map_control)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let requirements = db
        .prepare("SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin FROM requirements")?
        .query_map([], map_requirement)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let evidence = db
        .prepare("SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status, file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at, source_system, external_id, external_url, content_preview, diagram_spec_json FROM evidence")?
        .query_map([], map_evidence)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let assessments = db
        .prepare("SELECT id, program_id, title, kind, lead_assessor, status, window_start, window_end, summary, created_at FROM assessments")?
        .query_map([], |r| {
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

    let findings = db
        .prepare("SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id FROM findings")?
        .query_map([], map_finding)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let risks = db
        .prepare("SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code, finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until FROM risks")?
        .query_map([], map_risk)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let poam_items = db
        .prepare("SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner, due_date, milestones, resources, created_at FROM poam_items")?
        .query_map([], map_poam)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let ssp_sections = db
        .prepare("SELECT id, program_id, section_key, title, content, status, updated_by, updated_at FROM ssp_sections")?
        .query_map([], |r| {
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

    let stig_rules = db
        .prepare("SELECT id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status, finding_details, comments, updated_at FROM stig_rules")?
        .query_map([], map_stig)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let products = db
        .prepare("SELECT id, code, name, business_line, owner, status, compliance_pct, description, updated_at FROM products")?
        .query_map([], map_product)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let components = db
        .prepare("SELECT id, code, name, kind, version, offered_version, owner, status, adopted_programs, description, updated_at FROM components")?
        .query_map([], map_component)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let suppliers = db
        .prepare("SELECT id, code, name, cmmc_level, nist_171_score, scrm_status, risk_level, contact, notes, updated_at FROM suppliers")?
        .query_map([], map_supplier)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let users = db
        .prepare("SELECT id, name, email, workspace_role, title, dod_8140_role, qualified, created_at FROM users")?
        .query_map([], |r| {
            Ok(User {
                id: r.get(0)?,
                name: r.get(1)?,
                email: r.get(2)?,
                workspace_role: r.get(3)?,
                title: r.get(4)?,
                dod_8140_role: r.get(5)?,
                qualified: r.get::<_, i64>(6)? != 0,
                created_at: r.get(7)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let program_roles = db
        .prepare("SELECT id, program_id, user_name, rmf_role, assigned_at FROM program_roles")?
        .query_map([], |r| {
            Ok(ProgramRole {
                id: r.get(0)?,
                program_id: r.get(1)?,
                user_name: r.get(2)?,
                rmf_role: r.get(3)?,
                assigned_at: r.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let audit = db
        .prepare("SELECT id, actor, action, entity_type, entity_id, program_id, summary, created_at FROM audit_events ORDER BY id DESC LIMIT 500")?
        .query_map([], map_audit)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let payload = json!({
        "exported_at": now_iso(),
        "programs": programs,
        "systems": systems,
        "controls": controls,
        "requirements": requirements,
        "evidence": evidence,
        "assessments": assessments,
        "findings": findings,
        "risks": risks,
        "poam_items": poam_items,
        "ssp_sections": ssp_sections,
        "stig_rules": stig_rules,
        "products": products,
        "components": components,
        "suppliers": suppliers,
        "users": users,
        "program_roles": program_roles,
        "audit_events": audit,
    });
    let body = serde_json::to_string_pretty(&payload).map_err(AppError::internal)?;
    Ok(Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/json; charset=utf-8")
        .header(
            header::CONTENT_DISPOSITION,
            "attachment; filename=\"project-pixie-dust-workspace.json\"",
        )
        .body(axum::body::Body::from(body))
        .unwrap())
}

pub(crate) async fn reset_workspace(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    crate::db::reseed_workspace(&mut db)?;
    let tx = db.transaction()?;
    record_audit(
        &tx,
        &actor,
        "workspace.reset",
        "workspace",
        "default",
        None,
        "Reset SQLite workspace to clean seed baseline",
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}
