use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    routing::{get, patch, post},
    Json, Router,
};
use rusqlite::params;
use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::models::{
    AiAgentRecord, AiDraftRecord, AiOverviewBundle, AiRunRecord, ComponentRecord, DataCallRecord,
    FrameworkOverlay, IntegrationConnector, ProductRecord, ReportRecord, SupplierRecord,
};
use crate::state::{actor_from_headers, now_iso, record_audit, AppState};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/products", get(list_products).post(create_product))
        .route("/api/products/{id}", patch(update_product))
        .route("/api/components", get(list_components).post(create_component))
        .route("/api/components/{id}", patch(update_component))
        .route("/api/suppliers", get(list_suppliers).post(create_supplier))
        .route("/api/suppliers/{id}", patch(update_supplier))
        .route("/api/frameworks", get(list_frameworks).post(create_framework))
        .route("/api/frameworks/{id}", patch(update_framework))
        .route("/api/frameworks/{id}/apply", post(apply_framework))
        .route("/api/programs/{id}/offer-upstream", post(offer_upstream))
        .route("/api/integrations", get(list_integrations))
        .route("/api/integrations/{id}", patch(update_integration))
        .route("/api/integrations/{id}/sync", post(sync_integration))
        .route("/api/data-calls", get(list_data_calls).post(create_data_call))
        .route("/api/data-calls/{id}", patch(update_data_call))
        .route("/api/reports", get(list_reports).post(create_report))
        .route("/api/reports/{id}/generate", post(generate_report))
        .route("/api/ai/overview", get(ai_overview))
        .route("/api/ai/agents/{id}", patch(update_ai_agent))
        .route("/api/ai/agents/{id}/run", post(run_ai_agent))
        .route("/api/ai/drafts/{id}", patch(decide_ai_draft))
}

// ---------- Products ----------

pub(crate) fn map_product(r: &rusqlite::Row<'_>) -> rusqlite::Result<ProductRecord> {
    Ok(ProductRecord {
        id: r.get(0)?,
        code: r.get(1)?,
        name: r.get(2)?,
        business_line: r.get(3)?,
        owner: r.get(4)?,
        status: r.get(5)?,
        compliance_pct: r.get(6)?,
        description: r.get(7)?,
        updated_at: r.get(8)?,
    })
}

#[derive(Deserialize)]
pub struct CreateProductReq {
    pub code: String,
    pub name: String,
    pub business_line: Option<String>,
    pub owner: Option<String>,
    pub status: Option<String>,
    pub compliance_pct: Option<i64>,
    pub description: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateProductReq {
    pub name: Option<String>,
    pub business_line: Option<String>,
    pub owner: Option<String>,
    pub status: Option<String>,
    pub compliance_pct: Option<i64>,
    pub description: Option<String>,
}

async fn list_products(State(state): State<AppState>) -> AppResult<Json<Vec<ProductRecord>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, code, name, business_line, owner, status, compliance_pct, description, updated_at
         FROM products ORDER BY code ASC",
    )?;
    let rows = stmt.query_map([], map_product)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

pub(crate) async fn create_product(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateProductReq>,
) -> AppResult<(StatusCode, Json<ProductRecord>)> {
    let code = req.code.trim().to_uppercase();
    let name = req.name.trim().to_string();
    if code.is_empty() || name.is_empty() {
        return Err(AppError::BadRequest("Product code and name are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("prod");
    let bl = req.business_line.unwrap_or_else(|| "Mission Systems".into());
    let owner = req.owner.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| actor.clone());
    let status = req.status.unwrap_or_else(|| "Active".into());
    let pct = req.compliance_pct.unwrap_or(75);
    let desc = req.description.unwrap_or_default();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO products (id, code, name, business_line, owner, status, compliance_pct, description, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![id, code, name, bl, owner, status, pct, desc, ts],
    )?;
    record_audit(&tx, &actor, "product.create", "product", &id, None, &format!("Created product {code} · {name}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(ProductRecord {
            id,
            code,
            name,
            business_line: bl,
            owner,
            status,
            compliance_pct: pct,
            description: desc,
            updated_at: ts,
        }),
    ))
}

async fn update_product(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateProductReq>,
) -> AppResult<Json<ProductRecord>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let cur = db
        .query_row(
            "SELECT id, code, name, business_line, owner, status, compliance_pct, description, updated_at FROM products WHERE id = ?1",
            [&id],
            map_product,
        )
        .map_err(|_| AppError::NotFound("Product not found".into()))?;

    let name = req.name.unwrap_or(cur.name);
    let bl = req.business_line.unwrap_or(cur.business_line);
    let owner = req.owner.unwrap_or(cur.owner);
    let status = req.status.unwrap_or(cur.status);
    let pct = req.compliance_pct.unwrap_or(cur.compliance_pct);
    let desc = req.description.unwrap_or(cur.description);

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE products SET name=?1, business_line=?2, owner=?3, status=?4, compliance_pct=?5, description=?6, updated_at=?7 WHERE id=?8",
        params![name, bl, owner, status, pct, desc, ts, id],
    )?;
    record_audit(&tx, &actor, "product.update", "product", &id, None, &format!("Updated product {} ({status})", cur.code))?;
    tx.commit()?;

    Ok(Json(ProductRecord {
        id,
        code: cur.code,
        name,
        business_line: bl,
        owner,
        status,
        compliance_pct: pct,
        description: desc,
        updated_at: ts,
    }))
}

// ---------- Shared Components ----------

pub(crate) fn map_component(r: &rusqlite::Row<'_>) -> rusqlite::Result<ComponentRecord> {
    let raw_adopted: String = r.get(8)?;
    let adopted_programs: Vec<String> = serde_json::from_str(&raw_adopted).unwrap_or_default();
    Ok(ComponentRecord {
        id: r.get(0)?,
        code: r.get(1)?,
        name: r.get(2)?,
        kind: r.get(3)?,
        version: r.get(4)?,
        offered_version: r.get(5)?,
        owner: r.get(6)?,
        status: r.get(7)?,
        adopted_programs,
        description: r.get(9)?,
        updated_at: r.get(10)?,
    })
}

#[derive(Deserialize)]
pub struct CreateComponentReq {
    pub code: String,
    pub name: String,
    pub kind: Option<String>,
    pub version: Option<String>,
    pub owner: Option<String>,
    pub description: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateComponentReq {
    pub action: Option<String>, // "offer" | "adopt" | "update"
    pub offered_version: Option<String>,
    pub version: Option<String>,
    pub status: Option<String>,
    pub program_id: Option<String>,
    pub description: Option<String>,
}

async fn list_components(State(state): State<AppState>) -> AppResult<Json<Vec<ComponentRecord>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, code, name, kind, version, offered_version, owner, status, adopted_programs, description, updated_at
         FROM components ORDER BY code ASC",
    )?;
    let rows = stmt.query_map([], map_component)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn create_component(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateComponentReq>,
) -> AppResult<(StatusCode, Json<ComponentRecord>)> {
    let code = req.code.trim().to_uppercase();
    let name = req.name.trim().to_string();
    if code.is_empty() || name.is_empty() {
        return Err(AppError::BadRequest("Component code and name are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("cmp");
    let kind = req.kind.unwrap_or_else(|| "Software".into());
    let version = req.version.unwrap_or_else(|| "1.0.0".into());
    let owner = req.owner.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| actor.clone());
    let desc = req.description.unwrap_or_default();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO components (id, code, name, kind, version, offered_version, owner, status, adopted_programs, description, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, '', ?6, 'Active', '[\"PRG-1090\"]', ?7, ?8)",
        params![id, code, name, kind, version, owner, desc, ts],
    )?;
    record_audit(&tx, &actor, "component.create", "component", &id, None, &format!("Registered shared component {code} v{version}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(ComponentRecord {
            id,
            code,
            name,
            kind,
            version,
            offered_version: String::new(),
            owner,
            status: "Active".into(),
            adopted_programs: vec!["PRG-1090".into()],
            description: desc,
            updated_at: ts,
        }),
    ))
}

pub(crate) async fn update_component(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateComponentReq>,
) -> AppResult<Json<ComponentRecord>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let cur = db
        .query_row(
            "SELECT id, code, name, kind, version, offered_version, owner, status, adopted_programs, description, updated_at
             FROM components WHERE id = ?1",
            [&id],
            map_component,
        )
        .map_err(|_| AppError::NotFound("Component not found".into()))?;

    let mut version = req.version.unwrap_or(cur.version.clone());
    let mut offered = req.offered_version.unwrap_or(cur.offered_version.clone());
    let mut status = req.status.unwrap_or(cur.status.clone());
    let mut adopted = cur.adopted_programs.clone();
    let desc = req.description.unwrap_or(cur.description);
    let action = req.action.as_deref().unwrap_or("update");

    let summary = match action {
        "offer" => {
            if offered.trim().is_empty() {
                return Err(AppError::BadRequest("Offered version string is required".into()));
            }
            status = "Offer pending".into();
            format!("Offered version {} for component {}", offered, cur.code)
        }
        "adopt" => {
            if !offered.trim().is_empty() {
                version = offered.clone();
                offered.clear();
            }
            if let Some(pid) = req.program_id.as_ref()
                && !adopted.contains(pid)
            {
                adopted.push(pid.clone());
            }
            status = "Adopted".into();
            format!("Adopted version {} for component {}", version, cur.code)
        }
        _ => format!("Updated component {} ({status})", cur.code),
    };

    let adopted_json = serde_json::to_string(&adopted).unwrap_or_else(|_| "[]".into());
    let tx = db.transaction()?;
    tx.execute(
        "UPDATE components SET version=?1, offered_version=?2, status=?3, adopted_programs=?4, description=?5, updated_at=?6 WHERE id=?7",
        params![version, offered, status, adopted_json, desc, ts, id],
    )?;
    if action == "adopt"
        && let Some(pid) = req.program_id.as_deref()
    {
        let claimed_json: String = tx
            .query_row(
                "SELECT COALESCE(claimed_controls_json, '[]') FROM components WHERE id = ?1",
                [&id],
                |r| r.get(0),
            )
            .unwrap_or_else(|_| "[]".into());
        let exists_adp: i64 = tx
            .query_row(
                "SELECT COUNT(*) FROM program_adoptions WHERE program_id = ?1 AND source_kind = 'component' AND source_id = ?2",
                params![pid, &id],
                |r| r.get(0),
            )
            .unwrap_or(0);
        if exists_adp == 0 {
            let adp_id = format!("adp-{pid}-cmp-{id}");
            tx.execute(
                "INSERT OR IGNORE INTO program_adoptions (id, program_id, source_kind, source_id, source_code, source_name, version, delta_status, modified_note, claimed_controls_json, adopted_at)
                 VALUES (?1, ?2, 'component', ?3, ?4, ?5, ?6, 'Inherited', '', ?7, ?8)",
                params![adp_id, pid, id, cur.code, cur.name, version, claimed_json, ts],
            )?;
        }
        let chg_id = state.next_id("chg");
        let chg_code = format!("CHG-CMP-{}", cur.code);
        let ctls_json = serde_json::json!(["CM-2", "SI-2", "SA-10"]).to_string();
        tx.execute(
            "INSERT OR IGNORE INTO change_impacts (id, program_id, code, title, change_type, impact_level, affected_controls, sia_status, analyst, decision_note, reported_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, 'Component Adoption', 'Minor', ?5, 'Pending SIA', ?6, ?7, ?8, ?9)",
            params![
                chg_id,
                pid,
                chg_code,
                format!("Adopted {} v{}", cur.code, version),
                ctls_json,
                actor,
                format!("Baseline component {} updated to {}", cur.name, version),
                &ts[..10],
                ts
            ],
        )?;
    }
    record_audit(&tx, &actor, "component.update", "component", &id, None, &summary)?;
    tx.commit()?;

    Ok(Json(ComponentRecord {
        id,
        code: cur.code,
        name: cur.name,
        kind: cur.kind,
        version,
        offered_version: offered,
        owner: cur.owner,
        status,
        adopted_programs: adopted,
        description: desc,
        updated_at: ts,
    }))
}

// ---------- Suppliers ----------

pub(crate) fn map_supplier(r: &rusqlite::Row<'_>) -> rusqlite::Result<SupplierRecord> {
    Ok(SupplierRecord {
        id: r.get(0)?,
        code: r.get(1)?,
        name: r.get(2)?,
        cmmc_level: r.get(3)?,
        nist_171_score: r.get(4)?,
        scrm_status: r.get(5)?,
        risk_level: r.get(6)?,
        contact: r.get(7)?,
        notes: r.get(8)?,
        updated_at: r.get(9)?,
    })
}

#[derive(Deserialize)]
pub struct CreateSupplierReq {
    pub code: String,
    pub name: String,
    pub cmmc_level: Option<String>,
    pub nist_171_score: Option<i64>,
    pub scrm_status: Option<String>,
    pub risk_level: Option<String>,
    pub contact: Option<String>,
    pub notes: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateSupplierReq {
    pub cmmc_level: Option<String>,
    pub nist_171_score: Option<i64>,
    pub scrm_status: Option<String>,
    pub risk_level: Option<String>,
    pub contact: Option<String>,
    pub notes: Option<String>,
}

async fn list_suppliers(State(state): State<AppState>) -> AppResult<Json<Vec<SupplierRecord>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, code, name, cmmc_level, nist_171_score, scrm_status, risk_level, contact, notes, updated_at
         FROM suppliers ORDER BY code ASC",
    )?;
    let rows = stmt.query_map([], map_supplier)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn create_supplier(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateSupplierReq>,
) -> AppResult<(StatusCode, Json<SupplierRecord>)> {
    let code = req.code.trim().to_uppercase();
    let name = req.name.trim().to_string();
    if code.is_empty() || name.is_empty() {
        return Err(AppError::BadRequest("Supplier code and name are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("sup");
    let cmmc = req.cmmc_level.unwrap_or_else(|| "CMMC Level 2".into());
    let score = req.nist_171_score.unwrap_or(105);
    let scrm = req.scrm_status.unwrap_or_else(|| "Cleared".into());
    let risk = req.risk_level.unwrap_or_else(|| "Low".into());
    let contact = req.contact.unwrap_or_default();
    let notes = req.notes.unwrap_or_default();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO suppliers (id, code, name, cmmc_level, nist_171_score, scrm_status, risk_level, contact, notes, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
        params![id, code, name, cmmc, score, scrm, risk, contact, notes, ts],
    )?;
    record_audit(&tx, &actor, "supplier.create", "supplier", &id, None, &format!("Added supplier {code} · {name}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(SupplierRecord {
            id,
            code,
            name,
            cmmc_level: cmmc,
            nist_171_score: score,
            scrm_status: scrm,
            risk_level: risk,
            contact,
            notes,
            updated_at: ts,
        }),
    ))
}

async fn update_supplier(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateSupplierReq>,
) -> AppResult<Json<SupplierRecord>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let cur = db
        .query_row(
            "SELECT id, code, name, cmmc_level, nist_171_score, scrm_status, risk_level, contact, notes, updated_at FROM suppliers WHERE id = ?1",
            [&id],
            map_supplier,
        )
        .map_err(|_| AppError::NotFound("Supplier not found".into()))?;

    let cmmc = req.cmmc_level.unwrap_or(cur.cmmc_level);
    let score = req.nist_171_score.unwrap_or(cur.nist_171_score);
    let scrm = req.scrm_status.unwrap_or(cur.scrm_status);
    let risk = req.risk_level.unwrap_or(cur.risk_level);
    let contact = req.contact.unwrap_or(cur.contact);
    let notes = req.notes.unwrap_or(cur.notes);

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE suppliers SET cmmc_level=?1, nist_171_score=?2, scrm_status=?3, risk_level=?4, contact=?5, notes=?6, updated_at=?7 WHERE id=?8",
        params![cmmc, score, scrm, risk, contact, notes, ts, id],
    )?;
    record_audit(&tx, &actor, "supplier.update", "supplier", &id, None, &format!("Updated supplier {} SCRM posture ({scrm})", cur.code))?;
    tx.commit()?;

    Ok(Json(SupplierRecord {
        id,
        code: cur.code,
        name: cur.name,
        cmmc_level: cmmc,
        nist_171_score: score,
        scrm_status: scrm,
        risk_level: risk,
        contact,
        notes,
        updated_at: ts,
    }))
}

// ---------- Frameworks & Overlays ----------

pub(crate) fn map_framework(r: &rusqlite::Row<'_>) -> rusqlite::Result<FrameworkOverlay> {
    let raw_applied: String = r.get(6)?;
    let applied_programs: Vec<String> = serde_json::from_str(&raw_applied).unwrap_or_default();
    Ok(FrameworkOverlay {
        id: r.get(0)?,
        code: r.get(1)?,
        name: r.get(2)?,
        kind: r.get(3)?,
        control_count: r.get(4)?,
        status: r.get(5)?,
        applied_programs,
        description: r.get(7)?,
        updated_at: r.get(8)?,
    })
}

#[derive(Deserialize)]
pub struct CreateFrameworkReq {
    pub code: String,
    pub name: String,
    pub kind: Option<String>,
    pub control_count: Option<i64>,
    pub status: Option<String>,
    pub description: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateFrameworkReq {
    pub status: Option<String>,
    pub control_count: Option<i64>,
    pub description: Option<String>,
}

#[derive(Deserialize)]
pub struct ApplyFrameworkReq {
    pub program_id: String,
}

async fn list_frameworks(State(state): State<AppState>) -> AppResult<Json<Vec<FrameworkOverlay>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, code, name, kind, control_count, status, applied_programs, description, updated_at
         FROM frameworks_overlays ORDER BY kind ASC, code ASC",
    )?;
    let rows = stmt.query_map([], map_framework)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

pub(crate) async fn create_framework(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateFrameworkReq>,
) -> AppResult<(StatusCode, Json<FrameworkOverlay>)> {
    let code = req.code.trim().to_uppercase();
    let name = req.name.trim().to_string();
    if code.is_empty() || name.is_empty() {
        return Err(AppError::BadRequest("Framework/overlay code and name are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("fw");
    let kind = req.kind.unwrap_or_else(|| "Overlay".into());
    let control_count = req.control_count.unwrap_or(18);
    let status = req.status.unwrap_or_else(|| "Published".into());
    let desc = req.description.unwrap_or_default();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO frameworks_overlays (id, code, name, kind, control_count, status, applied_programs, description, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, '[]', ?7, ?8)",
        params![id, code, name, kind, control_count, status, desc, ts],
    )?;
    record_audit(&tx, &actor, "framework.create", "framework", &id, None, &format!("Created {kind} {code} · {name}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(FrameworkOverlay {
            id,
            code,
            name,
            kind,
            control_count,
            status,
            applied_programs: vec![],
            description: desc,
            updated_at: ts,
        }),
    ))
}

async fn update_framework(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateFrameworkReq>,
) -> AppResult<Json<FrameworkOverlay>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let cur = db
        .query_row(
            "SELECT id, code, name, kind, control_count, status, applied_programs, description, updated_at FROM frameworks_overlays WHERE id = ?1",
            [&id],
            map_framework,
        )
        .map_err(|_| AppError::NotFound("Framework not found".into()))?;

    let status = req.status.unwrap_or(cur.status);
    let control_count = req.control_count.unwrap_or(cur.control_count);
    let desc = req.description.unwrap_or(cur.description);

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE frameworks_overlays SET status=?1, control_count=?2, description=?3, updated_at=?4 WHERE id=?5",
        params![status, control_count, desc, ts, id],
    )?;
    record_audit(&tx, &actor, "framework.update", "framework", &id, None, &format!("Updated {} ({status})", cur.code))?;
    tx.commit()?;

    Ok(Json(FrameworkOverlay {
        id,
        code: cur.code,
        name: cur.name,
        kind: cur.kind,
        control_count,
        status,
        applied_programs: cur.applied_programs,
        description: desc,
        updated_at: ts,
    }))
}

async fn apply_framework(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<ApplyFrameworkReq>,
) -> AppResult<Json<FrameworkOverlay>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, code, name, kind, control_count, status, applied_programs, description, updated_at FROM frameworks_overlays WHERE id = ?1",
            [&id],
            map_framework,
        )
        .map_err(|_| AppError::NotFound("Framework not found".into()))?;

    if !cur.applied_programs.contains(&req.program_id) {
        cur.applied_programs.push(req.program_id.clone());
    }
    let applied_json = serde_json::to_string(&cur.applied_programs).unwrap_or_else(|_| "[]".into());
    let tx = db.transaction()?;
    tx.execute(
        "UPDATE frameworks_overlays SET applied_programs=?1, updated_at=?2 WHERE id=?3",
        params![applied_json, ts, id],
    )?;

    // Resolve matching baseline/overlay control set & tailor-in missing controls for program
    let upper_code = cur.code.to_uppercase();
    let profile_id = if upper_code.contains("CDS") {
        "overlay-cds"
    } else if upper_code.contains("SPACE") || upper_code.contains("MOSA") {
        "overlay-space"
    } else if upper_code.contains("CNSSI") || upper_code.contains("1253") {
        "cnssi-1253-classified"
    } else if upper_code.split(['-', '_', ' ']).any(|t| t == "AI") {
        "overlay-ai"
    } else if upper_code.contains("LOW") {
        "nist-low"
    } else if upper_code.contains("HIGH") {
        "nist-high"
    } else if upper_code.contains("PRIVACY")
        || upper_code.contains("PRIV")
        || upper_code.contains("GDPR")
        || upper_code.contains("EUROPE")
    {
        "nist-privacy"
    } else {
        "nist-moderate"
    };
    let profile_codes: Vec<String> = tx
        .query_row(
            "SELECT control_codes_json FROM ref_profiles WHERE id = ?1",
            [profile_id],
            |r| r.get::<_, String>(0),
        )
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| vec!["AC-4".into(), "CM-2".into(), "SC-7".into(), "SI-7".into()]);

    let lyr_id = format!("{}-lyr-fw-{}", req.program_id, id);
    tx.execute(
        "INSERT OR IGNORE INTO program_baseline_layers (id, program_id, profile_id, layer_order, applied_by, applied_at)
         VALUES (?1, ?2, ?3, 10, ?4, ?5)",
        params![lyr_id, &req.program_id, profile_id, &actor, &ts],
    )?;

    for ctl_code in &profile_codes {
        let up = ctl_code.trim().to_uppercase();
        let ref_title: Option<String> = tx
            .query_row(
                "SELECT title FROM ref_controls WHERE UPPER(code) = ?1 LIMIT 1",
                [&up],
                |r| r.get(0),
            )
            .ok();
        let ctitle = ref_title.unwrap_or_else(|| format!("{up} ({})", cur.code));
        let cfam = crate::services::assurance::canonical_control_family(&up);
        let safe = up.to_lowercase().replace(['(', ')', ' '], "_");
        let cid = format!("{}-ctl-{safe}", req.program_id);
        let skey = crate::services::assurance::natural_control_sort_key(&up);
        tx.execute(
            "INSERT OR IGNORE INTO controls (id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at, sort_key, tailoring_rationale)
             VALUES (?1, ?2, ?3, ?4, ?5, 'Tailored in', 'Planned', 'Not assessed', 'System-specific', ?6, '', '', ?7, ?8, ?9)",
            params![cid, &req.program_id, up, ctitle, cfam, &actor, &ts, skey, format!("Tailored in by overlay {}", cur.code)],
        )?;
    }

    record_audit(
        &tx,
        &actor,
        "framework.apply",
        "framework",
        &id,
        Some(&req.program_id),
        &format!("Applied {} ({} overlay controls) to program {}", cur.code, profile_codes.len(), req.program_id),
    )?;
    tx.commit()?;
    crate::services::assurance::recalculate_program_control_statuses(&db, &req.program_id)?;
    cur.updated_at = ts;
    Ok(Json(cur))
}

#[derive(Deserialize)]
struct OfferUpstreamReq {
    control_code: String,
    title: String,
    narrative: String,
}

async fn offer_upstream(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<OfferUpstreamReq>,
) -> AppResult<(StatusCode, Json<serde_json::Value>)> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let did = state.next_id("dft");
    let target_code = req.control_code.trim().to_uppercase();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT OR IGNORE INTO ai_agents (id, code, name, capability, model_name, description, enabled, runs_count)
         VALUES ('ai-upstream', 'AGT-UPSTREAM', 'Upstream Component Sync', 'Component Reuse & Upstream Offers', 'Deterministic Diff', 'Queues program-level control narrative improvements for upstream component maintainers.', 1, 0)",
        [],
    )?;
    let previous_text: String = tx
        .query_row(
            "SELECT narrative FROM controls WHERE program_id = ?1 AND UPPER(code) = UPPER(?2) LIMIT 1",
            params![&program_id, &target_code],
            |r| r.get(0),
        )
        .unwrap_or_default();
    let rationale = format!(
        "Upstream component narrative update offered by {actor} from program {program_id}."
    );
    tx.execute(
        "INSERT INTO ai_drafts (id, agent_id, program_id, target_type, target_code, title, proposed_text, rationale, status, created_at, previous_text)
         VALUES (?1, 'ai-upstream', ?2, 'control', ?3, ?4, ?5, ?6, 'Pending', ?7, ?8)",
        params![did, program_id, target_code, req.title, req.narrative, rationale, ts, previous_text],
    )?;
    record_audit(
        &tx,
        &actor,
        "component.offer_upstream",
        "ai_draft",
        &did,
        Some(&program_id),
        &format!("Offered upstream update for {}: {}", req.control_code, req.title),
    )?;
    tx.commit()?;
    Ok((StatusCode::CREATED, Json(serde_json::json!({ "id": did, "status": "Pending" }))))
}

// ---------- Integrations ----------

fn map_integration(r: &rusqlite::Row<'_>) -> rusqlite::Result<IntegrationConnector> {
    Ok(IntegrationConnector {
        id: r.get(0)?,
        code: r.get(1)?,
        name: r.get(2)?,
        category: r.get(3)?,
        status: r.get(4)?,
        endpoint: r.get(5)?,
        last_sync: r.get(6)?,
        synced_items: r.get(7)?,
        config_note: r.get(8)?,
        updated_at: r.get(9)?,
    })
}

#[derive(Deserialize)]
pub struct UpdateIntegrationReq {
    pub status: Option<String>,
    pub endpoint: Option<String>,
    pub config_note: Option<String>,
}

async fn list_integrations(State(state): State<AppState>) -> AppResult<Json<Vec<IntegrationConnector>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, code, name, category, status, endpoint, last_sync, synced_items, config_note, updated_at
         FROM integrations ORDER BY code ASC",
    )?;
    let rows = stmt.query_map([], map_integration)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn update_integration(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateIntegrationReq>,
) -> AppResult<Json<IntegrationConnector>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let cur = db
        .query_row(
            "SELECT id, code, name, category, status, endpoint, last_sync, synced_items, config_note, updated_at FROM integrations WHERE id = ?1",
            [&id],
            map_integration,
        )
        .map_err(|_| AppError::NotFound("Integration not found".into()))?;

    let status = req.status.unwrap_or(cur.status);
    let endpoint = req.endpoint.unwrap_or(cur.endpoint);
    let config_note = req.config_note.unwrap_or(cur.config_note);

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE integrations SET status=?1, endpoint=?2, config_note=?3, updated_at=?4 WHERE id=?5",
        params![status, endpoint, config_note, ts, id],
    )?;
    record_audit(&tx, &actor, "integration.update", "integration", &id, None, &format!("{} set to {status}", cur.name))?;
    tx.commit()?;

    Ok(Json(IntegrationConnector {
        id,
        code: cur.code,
        name: cur.name,
        category: cur.category,
        status,
        endpoint,
        last_sync: cur.last_sync,
        synced_items: cur.synced_items,
        config_note,
        updated_at: ts,
    }))
}

async fn sync_integration(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<Json<IntegrationConnector>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, code, name, category, status, endpoint, last_sync, synced_items, config_note, updated_at FROM integrations WHERE id = ?1",
            [&id],
            map_integration,
        )
        .map_err(|_| AppError::NotFound("Integration not found".into()))?;

    cur.status = "Connected".into();
    cur.last_sync = ts.clone();
    cur.synced_items += 6;
    cur.updated_at = ts.clone();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE integrations SET status=?1, last_sync=?2, synced_items=?3, updated_at=?4 WHERE id=?5",
        params![cur.status, cur.last_sync, cur.synced_items, cur.updated_at, id],
    )?;
    record_audit(&tx, &actor, "integration.sync", "integration", &id, None, &format!("Synced {} ({} items tracked)", cur.name, cur.synced_items))?;
    tx.commit()?;

    Ok(Json(cur))
}

// ---------- Data Calls ----------

fn map_data_call(r: &rusqlite::Row<'_>) -> rusqlite::Result<DataCallRecord> {
    Ok(DataCallRecord {
        id: r.get(0)?,
        code: r.get(1)?,
        requester: r.get(2)?,
        title: r.get(3)?,
        due_date: r.get(4)?,
        status: r.get(5)?,
        owner: r.get(6)?,
        questions_json: r.get(7)?,
        updated_at: r.get(8)?,
    })
}

#[derive(Deserialize)]
pub struct CreateDataCallReq {
    pub code: String,
    pub requester: String,
    pub title: String,
    pub due_date: Option<String>,
    pub owner: Option<String>,
    pub questions_json: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateDataCallReq {
    pub status: Option<String>,
    pub owner: Option<String>,
    pub due_date: Option<String>,
    pub questions_json: Option<String>,
}

async fn list_data_calls(State(state): State<AppState>) -> AppResult<Json<Vec<DataCallRecord>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, code, requester, title, due_date, status, owner, questions_json, updated_at
         FROM data_calls ORDER BY due_date ASC",
    )?;
    let rows = stmt.query_map([], map_data_call)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn create_data_call(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateDataCallReq>,
) -> AppResult<(StatusCode, Json<DataCallRecord>)> {
    let code = req.code.trim().to_uppercase();
    let title = req.title.trim().to_string();
    if code.is_empty() || title.is_empty() {
        return Err(AppError::BadRequest("Data call code and title are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("dc");
    let due_date = req.due_date.unwrap_or_else(|| crate::state::today_plus_days(14));
    let owner = req.owner.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| actor.clone());
    let qjson = req.questions_json.unwrap_or_else(|| {
        serde_json::json!([{"id": "q1", "question": "Confirm current ATO / IATT status and open Critical/High POA&M count.", "answer": "", "status": "Open"}]).to_string()
    });

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO data_calls (id, code, requester, title, due_date, status, owner, questions_json, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, 'In progress', ?6, ?7, ?8)",
        params![id, code, req.requester, title, due_date, owner, qjson, ts],
    )?;
    record_audit(&tx, &actor, "datacall.create", "data_call", &id, None, &format!("Created data call {code} · {title}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(DataCallRecord {
            id,
            code,
            requester: req.requester,
            title,
            due_date,
            status: "In progress".into(),
            owner,
            questions_json: qjson,
            updated_at: ts,
        }),
    ))
}

async fn update_data_call(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateDataCallReq>,
) -> AppResult<Json<DataCallRecord>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let cur = db
        .query_row(
            "SELECT id, code, requester, title, due_date, status, owner, questions_json, updated_at FROM data_calls WHERE id = ?1",
            [&id],
            map_data_call,
        )
        .map_err(|_| AppError::NotFound("Data call not found".into()))?;

    let status = req.status.unwrap_or(cur.status);
    let owner = req.owner.unwrap_or(cur.owner);
    let due_date = req.due_date.unwrap_or(cur.due_date);
    let questions_json = req.questions_json.unwrap_or(cur.questions_json);

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE data_calls SET status=?1, owner=?2, due_date=?3, questions_json=?4, updated_at=?5 WHERE id=?6",
        params![status, owner, due_date, questions_json, ts, id],
    )?;
    record_audit(&tx, &actor, "datacall.update", "data_call", &id, None, &format!("Updated data call {} ({status})", cur.code))?;
    tx.commit()?;

    Ok(Json(DataCallRecord {
        id,
        code: cur.code,
        requester: cur.requester,
        title: cur.title,
        due_date,
        status,
        owner,
        questions_json,
        updated_at: ts,
    }))
}

// ---------- Reports ----------

fn map_report(r: &rusqlite::Row<'_>) -> rusqlite::Result<ReportRecord> {
    Ok(ReportRecord {
        id: r.get(0)?,
        code: r.get(1)?,
        title: r.get(2)?,
        kind: r.get(3)?,
        format: r.get(4)?,
        schedule: r.get(5)?,
        last_generated: r.get(6)?,
        generated_by: r.get(7)?,
        program_id: r.get(8)?,
    })
}

#[derive(Deserialize)]
pub struct CreateReportReq {
    pub code: Option<String>,
    pub title: String,
    pub kind: Option<String>,
    pub format: Option<String>,
    pub schedule: Option<String>,
    pub program_id: Option<String>,
}

async fn list_reports(State(state): State<AppState>) -> AppResult<Json<Vec<ReportRecord>>> {
    let db = state.db();
    let mut stmt = db.prepare(
        "SELECT id, code, title, kind, format, schedule, last_generated, generated_by, program_id FROM reports ORDER BY code ASC",
    )?;
    let rows = stmt.query_map([], map_report)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn create_report(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateReportReq>,
) -> AppResult<(StatusCode, Json<ReportRecord>)> {
    let title = req.title.trim().to_string();
    if title.is_empty() {
        return Err(AppError::BadRequest("Report title is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("rep");
    let code = req.code.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| format!("RPT-{}", id.chars().rev().take(4).collect::<String>().to_uppercase()));
    let kind = req.kind.unwrap_or_else(|| "Executive Posture".into());
    let format = req.format.unwrap_or_else(|| "JSON".into());
    let schedule = req.schedule.unwrap_or_else(|| "On demand".into());
    let program_id = req.program_id.unwrap_or_else(|| "PRG-1090".into());

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO reports (id, code, title, kind, format, schedule, last_generated, generated_by, program_id)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![id, code, title, kind, format, schedule, ts, actor, program_id],
    )?;
    record_audit(&tx, &actor, "report.create", "report", &id, Some(&program_id), &format!("Created report template {code}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(ReportRecord {
            id,
            code,
            title,
            kind,
            format,
            schedule,
            last_generated: ts,
            generated_by: actor,
            program_id,
        }),
    ))
}

async fn generate_report(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<Json<ReportRecord>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, code, title, kind, format, schedule, last_generated, generated_by, program_id FROM reports WHERE id = ?1",
            [&id],
            map_report,
        )
        .map_err(|_| AppError::NotFound("Report not found".into()))?;
    cur.last_generated = ts.clone();
    cur.generated_by = actor.clone();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE reports SET last_generated=?1, generated_by=?2 WHERE id=?3",
        params![ts, actor, id],
    )?;
    record_audit(&tx, &actor, "report.generate", "report", &id, Some(&cur.program_id), &format!("Generated {} ({})", cur.title, cur.format))?;
    tx.commit()?;
    Ok(Json(cur))
}

// ---------- AI Agents, Runs & Drafts ----------

fn map_ai_agent(r: &rusqlite::Row<'_>) -> rusqlite::Result<AiAgentRecord> {
    Ok(AiAgentRecord {
        id: r.get(0)?,
        code: r.get(1)?,
        name: r.get(2)?,
        capability: r.get(3)?,
        enabled: r.get::<_, i64>(4)? != 0,
        model_name: r.get(5)?,
        last_run_at: r.get(6)?,
        runs_count: r.get(7)?,
        description: r.get(8)?,
    })
}

fn map_ai_run(r: &rusqlite::Row<'_>) -> rusqlite::Result<AiRunRecord> {
    Ok(AiRunRecord {
        id: r.get(0)?,
        agent_id: r.get(1)?,
        program_id: r.get(2)?,
        trigger_note: r.get(3)?,
        status: r.get(4)?,
        items_drafted: r.get(5)?,
        started_at: r.get(6)?,
        finished_at: r.get(7)?,
    })
}

pub(crate) fn map_ai_draft(r: &rusqlite::Row<'_>) -> rusqlite::Result<AiDraftRecord> {
    Ok(AiDraftRecord {
        id: r.get(0)?,
        agent_id: r.get(1)?,
        program_id: r.get(2)?,
        target_type: r.get(3)?,
        target_code: r.get(4)?,
        title: r.get(5)?,
        proposed_text: r.get(6)?,
        previous_text: r.get(7)?,
        rationale: r.get(8)?,
        status: r.get(9)?,
        decided_by: r.get(10)?,
        decided_at: r.get(11)?,
        created_at: r.get(12)?,
    })
}

pub(crate) async fn ai_overview(State(state): State<AppState>) -> AppResult<Json<AiOverviewBundle>> {
    let db = state.db();
    let mut a_stmt = db.prepare(
        "SELECT id, code, name, capability, enabled, model_name, last_run_at, runs_count, description FROM ai_agents ORDER BY code ASC",
    )?;
    let agents = a_stmt.query_map([], map_ai_agent)?.collect::<rusqlite::Result<Vec<_>>>()?;

    let mut r_stmt = db.prepare(
        "SELECT id, agent_id, program_id, trigger_note, status, items_drafted, started_at, finished_at FROM ai_runs ORDER BY started_at DESC LIMIT 30",
    )?;
    let runs = r_stmt.query_map([], map_ai_run)?.collect::<rusqlite::Result<Vec<_>>>()?;

    let mut d_stmt = db.prepare(
        "SELECT id, agent_id, program_id, target_type, target_code, title, proposed_text, previous_text, rationale, status, decided_by, decided_at, created_at FROM ai_drafts ORDER BY CASE status WHEN 'Pending' THEN 0 ELSE 1 END, created_at DESC",
    )?;
    let drafts = d_stmt.query_map([], map_ai_draft)?.collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(Json(AiOverviewBundle { agents, runs, drafts }))
}

#[derive(Deserialize)]
pub struct UpdateAgentReq {
    pub enabled: bool,
}

async fn update_ai_agent(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateAgentReq>,
) -> AppResult<Json<AiAgentRecord>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, code, name, capability, enabled, model_name, last_run_at, runs_count, description FROM ai_agents WHERE id = ?1",
            [&id],
            map_ai_agent,
        )
        .map_err(|_| AppError::NotFound("AI agent not found".into()))?;
    cur.enabled = req.enabled;
    let tx = db.transaction()?;
    tx.execute(
        "UPDATE ai_agents SET enabled=?1 WHERE id=?2",
        params![if cur.enabled { 1 } else { 0 }, id],
    )?;
    record_audit(
        &tx,
        &actor,
        "ai.agent.toggle",
        "ai_agent",
        &id,
        None,
        &format!("{} {}", cur.name, if cur.enabled { "enabled" } else { "paused" }),
    )?;
    tx.commit()?;
    Ok(Json(cur))
}

#[derive(Deserialize)]
pub struct RunAgentReq {
    pub program_id: Option<String>,
    pub trigger_note: Option<String>,
}

async fn run_ai_agent(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<RunAgentReq>,
) -> AppResult<(StatusCode, Json<AiRunRecord>)> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let agent = db
        .query_row(
            "SELECT id, code, name, capability, enabled, model_name, last_run_at, runs_count, description FROM ai_agents WHERE id = ?1",
            [&id],
            map_ai_agent,
        )
        .map_err(|_| AppError::NotFound("AI agent not found".into()))?;
    if !agent.enabled {
        return Err(AppError::BadRequest("Agent is currently paused".into()));
    }

    let program_id = req.program_id.unwrap_or_else(|| "PRG-1090".into());
    let trigger_note = req.trigger_note.unwrap_or_else(|| "Operator-initiated assurance scan".into());
    let run_id = state.next_id("run");
    let draft_id = state.next_id("dft");

    let (prog_code, prog_name): (String, String) = db
        .query_row(
            "SELECT code, name FROM programs WHERE id = ?1",
            [&program_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap_or_else(|_| (program_id.clone(), program_id.clone()));

    let (target_type, target_code, draft_title, proposed_text, rationale, previous_text) =
        match agent.code.as_str() {
            "AGT-SIA" => {
                let pending_chg: Option<(String, String, String)> = db
                    .query_row(
                        "SELECT code, title, affected_controls FROM change_impacts WHERE program_id = ?1 ORDER BY CASE sia_status WHEN 'Pending SIA' THEN 0 ELSE 1 END, reported_at DESC LIMIT 1",
                        [&program_id],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                    )
                    .ok();
                let conmon_cnt: i64 = db
                    .query_row(
                        "SELECT COUNT(*) FROM conmon_checks WHERE program_id = ?1",
                        [&program_id],
                        |r| r.get(0),
                    )
                    .unwrap_or(0);
                let ppsm_cnt: i64 = db
                    .query_row(
                        "SELECT COUNT(*) FROM ppsm_entries WHERE program_id = ?1",
                        [&program_id],
                        |r| r.get(0),
                    )
                    .unwrap_or(0);
                let first_affected = pending_chg
                    .as_ref()
                    .and_then(|(_, _, raw)| serde_json::from_str::<Vec<String>>(raw).ok())
                    .and_then(|v| v.into_iter().next())
                    .unwrap_or_else(|| "CM-2".into());
                let (ctl_code, prev_narr): (String, String) = db
                    .query_row(
                        "SELECT code, narrative FROM controls WHERE program_id = ?1 AND UPPER(code) = UPPER(?2) LIMIT 1",
                        params![&program_id, &first_affected],
                        |r| Ok((r.get(0)?, r.get(1)?)),
                    )
                    .or_else(|_| {
                        db.query_row(
                            "SELECT code, narrative FROM controls WHERE program_id = ?1 ORDER BY CASE WHEN TRIM(narrative) = '' THEN 0 ELSE 1 END, code ASC LIMIT 1",
                            [&program_id],
                            |r| Ok((r.get(0)?, r.get(1)?)),
                        )
                    })
                    .unwrap_or_else(|_| ("CM-2".into(), String::new()));
                let (title, proposed, rat) = if let Some((chg_code, chg_title, _)) = pending_chg {
                    (
                        format!("Assess {chg_code} security impact on {ctl_code} ({prog_code})"),
                        format!(
                            "Configuration baseline {ctl_code} for {prog_code} ({prog_name}) updated to account for {chg_code} ({chg_title}) alongside {conmon_cnt} ConMon check(s) and {ppsm_cnt} PPSM port rule(s)."
                        ),
                        format!(
                            "Synthesized from change impact {chg_code}, {conmon_cnt} ConMon checks, and {ppsm_cnt} PPSM entries in {prog_code}."
                        ),
                    )
                } else {
                    (
                        format!("Record baseline delta attestation for {ctl_code} in {prog_code}"),
                        format!(
                            "Configuration baseline {ctl_code} for {prog_code} ({prog_name}) verified against {conmon_cnt} ConMon check(s) and {ppsm_cnt} PPSM boundary entry(ies)."
                        ),
                        format!(
                            "Generated from {conmon_cnt} ConMon checks and {ppsm_cnt} PPSM entries for {prog_code}."
                        ),
                    )
                };
                ("control", ctl_code, title, proposed, rat, prev_narr)
            }
            "AGT-TRACE" => {
                let (ctl_code, ctl_title, ctl_asmt, prev_narr): (String, String, String, String) = db
                    .query_row(
                        "SELECT code, title, assessment_status, narrative FROM controls
                         WHERE program_id = ?1
                         ORDER BY CASE assessment_status WHEN 'No evidence' THEN 0 WHEN 'No requirement' THEN 1 WHEN 'Not assessed' THEN 2 ELSE 3 END, code ASC
                         LIMIT 1",
                        [&program_id],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                    )
                    .unwrap_or_else(|_| ("RA-5".into(), "Vulnerability Monitoring and Scanning".into(), "Not assessed".into(), String::new()));
                let open_findings: i64 = db
                    .query_row(
                        "SELECT COUNT(*) FROM findings WHERE program_id = ?1 AND status NOT IN ('Closed', 'Fixed', 'Deactivated')",
                        [&program_id],
                        |r| r.get(0),
                    )
                    .unwrap_or(0);
                let top_finding: Option<String> = db
                    .query_row(
                        "SELECT title FROM findings WHERE program_id = ?1 AND UPPER(control_code) = UPPER(?2) AND status NOT IN ('Closed', 'Fixed', 'Deactivated') ORDER BY created_at DESC LIMIT 1",
                        params![&program_id, &ctl_code],
                        |r| r.get(0),
                    )
                    .ok();
                let ev_count: i64 = db
                    .query_row(
                        "SELECT COUNT(*) FROM evidence WHERE program_id = ?1 AND UPPER(control_code) = UPPER(?2)",
                        params![&program_id, &ctl_code],
                        |r| r.get(0),
                    )
                    .unwrap_or(0);
                let finding_note = top_finding
                    .map(|t| format!(" Active finding tracked: \"{t}\"."))
                    .unwrap_or_default();
                (
                    "control",
                    ctl_code.clone(),
                    format!("Close traceability gap on {ctl_code} ({ctl_title}) in {prog_code}"),
                    format!(
                        "{prog_code} ({prog_name}) implements {ctl_code} ({ctl_title}) with {ev_count} linked evidence artifact(s) and {open_findings} open program finding(s).{finding_note}"
                    ),
                    format!(
                        "Selected {ctl_code} (current status: {ctl_asmt}, {ev_count} evidence artifact(s)) from live {prog_code} traceability register."
                    ),
                    prev_narr,
                )
            }
            _ => {
                let (skey, stitle, sstatus, prev_content): (String, String, String, String) = db
                    .query_row(
                        "SELECT section_key, title, status, content FROM ssp_sections
                         WHERE program_id = ?1
                         ORDER BY CASE status WHEN 'Draft' THEN 0 WHEN 'In progress' THEN 1 ELSE 2 END, section_key ASC
                         LIMIT 1",
                        [&program_id],
                        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                    )
                    .unwrap_or_else(|_| ("s4".into(), "4 · Operational Status & Lifecycle Phase".into(), "Draft".into(), String::new()));
                let (ctl_total, ctl_impl): (i64, i64) = db
                    .query_row(
                        "SELECT COUNT(*), COALESCE(SUM(CASE WHEN implementation_status = 'Implemented' THEN 1 ELSE 0 END), 0) FROM controls WHERE program_id = ?1",
                        [&program_id],
                        |r| Ok((r.get(0)?, r.get(1)?)),
                    )
                    .unwrap_or((0, 0));
                let open_findings: i64 = db
                    .query_row(
                        "SELECT COUNT(*) FROM findings WHERE program_id = ?1 AND status NOT IN ('Closed', 'Fixed', 'Deactivated')",
                        [&program_id],
                        |r| r.get(0),
                    )
                    .unwrap_or(0);
                let stig_open: i64 = db
                    .query_row(
                        "SELECT COUNT(*) FROM stig_rules WHERE program_id = ?1 AND status = 'Open'",
                        [&program_id],
                        |r| r.get(0),
                    )
                    .unwrap_or(0);
                (
                    "ssp",
                    skey.clone(),
                    format!("Draft SSP {stitle} for {prog_code}"),
                    format!(
                        "{prog_code} ({prog_name}) currently tracks {ctl_impl}/{ctl_total} implemented controls, {open_findings} open finding(s), and {stig_open} open STIG check(s) under {stitle}."
                    ),
                    format!(
                        "Synthesized from {prog_code} SSP section {skey} ({sstatus}), {ctl_impl}/{ctl_total} implemented controls, and {stig_open} open STIG rules."
                    ),
                    prev_content,
                )
            }
        };

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE ai_agents SET last_run_at=?1, runs_count=runs_count+1 WHERE id=?2",
        params![ts, id],
    )?;
    tx.execute(
        "INSERT INTO ai_runs (id, agent_id, program_id, trigger_note, status, items_drafted, started_at, finished_at)
         VALUES (?1, ?2, ?3, ?4, 'Completed', 1, ?5, ?5)",
        params![run_id, id, program_id, trigger_note, ts],
    )?;
    tx.execute(
        "INSERT INTO ai_drafts (id, agent_id, program_id, target_type, target_code, title, proposed_text, previous_text, rationale, status, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'Pending', ?10)",
        params![draft_id, id, program_id, target_type, target_code, draft_title, proposed_text, previous_text, rationale, ts],
    )?;
    record_audit(&tx, &actor, "ai.run", "ai_agent", &id, Some(&program_id), &format!("Ran {} -> drafted 1 proposal for {target_code}", agent.name))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(AiRunRecord {
            id: run_id,
            agent_id: id,
            program_id,
            trigger_note,
            status: "Completed".into(),
            items_drafted: 1,
            started_at: ts.clone(),
            finished_at: ts,
        }),
    ))
}

#[derive(Deserialize)]
pub struct DecideDraftReq {
    pub status: String, // "Approved" | "Rejected" | "Pending" (undo)
}

pub(crate) async fn decide_ai_draft(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<DecideDraftReq>,
) -> AppResult<Json<AiDraftRecord>> {
    if !matches!(req.status.as_str(), "Approved" | "Rejected" | "Pending") {
        return Err(AppError::BadRequest("Draft status must be Approved, Rejected, or Pending".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, agent_id, program_id, target_type, target_code, title, proposed_text, previous_text, rationale, status, decided_by, decided_at, created_at
             FROM ai_drafts WHERE id = ?1",
            [&id],
            map_ai_draft,
        )
        .map_err(|_| AppError::NotFound("AI draft not found".into()))?;

    let tx = db.transaction()?;
    if req.status == "Pending" {
        // Restore prior text if this draft had been Approved and applied
        if cur.status == "Approved" && !cur.previous_text.is_empty() {
            if cur.target_type == "control" {
                tx.execute(
                    "UPDATE controls SET narrative=?1, updated_at=?2 WHERE program_id=?3 AND code=?4",
                    params![cur.previous_text, ts, cur.program_id, cur.target_code],
                )?;
            } else if cur.target_type == "ssp" {
                tx.execute(
                    "UPDATE ssp_sections SET content=?1, updated_by=?2, updated_at=?3 WHERE program_id=?4 AND section_key=?5",
                    params![cur.previous_text, actor, ts, cur.program_id, cur.target_code],
                )?;
            }
        }
        cur.status = "Pending".into();
        cur.decided_by = None;
        cur.decided_at = None;
        tx.execute(
            "UPDATE ai_drafts SET status='Pending', decided_by=NULL, decided_at=NULL WHERE id=?1",
            [&id],
        )?;
        record_audit(&tx, &actor, "ai.draft.undo", "ai_draft", &id, Some(&cur.program_id), &format!("Reverted AI draft decision: {}", cur.title))?;
    } else {
        cur.status = req.status.clone();
        cur.decided_by = Some(actor.clone());
        cur.decided_at = Some(ts.clone());
        if req.status == "Approved" {
            let prev: String = if cur.target_type == "control" {
                tx.query_row(
                    "SELECT narrative FROM controls WHERE program_id=?1 AND code=?2",
                    params![cur.program_id, cur.target_code],
                    |r| r.get(0),
                )
                .unwrap_or_default()
            } else if cur.target_type == "ssp" {
                tx.query_row(
                    "SELECT content FROM ssp_sections WHERE program_id=?1 AND section_key=?2",
                    params![cur.program_id, cur.target_code],
                    |r| r.get(0),
                )
                .unwrap_or_default()
            } else {
                String::new()
            };
            cur.previous_text = prev;
            if cur.target_type == "control" {
                tx.execute(
                    "UPDATE controls SET narrative=?1, updated_at=?2 WHERE program_id=?3 AND code=?4",
                    params![cur.proposed_text, ts, cur.program_id, cur.target_code],
                )?;
            } else if cur.target_type == "ssp" {
                tx.execute(
                    "UPDATE ssp_sections SET content=?1, status='In review', updated_by=?2, updated_at=?3 WHERE program_id=?4 AND section_key=?5",
                    params![cur.proposed_text, actor, ts, cur.program_id, cur.target_code],
                )?;
            }
        }
        tx.execute(
            "UPDATE ai_drafts SET status=?1, previous_text=?2, decided_by=?3, decided_at=?4 WHERE id=?5",
            params![cur.status, cur.previous_text, cur.decided_by, cur.decided_at, id],
        )?;
        record_audit(
            &tx,
            &actor,
            "ai.draft.decide",
            "ai_draft",
            &id,
            Some(&cur.program_id),
            &format!("{} AI draft ({} {}): {}", cur.status, cur.target_type, cur.target_code, cur.title),
        )?;
    }
    tx.commit()?;
    Ok(Json(cur))
}
