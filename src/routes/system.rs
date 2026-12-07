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
    CommonProviderRecord, Interconnection, InventoryAsset, ItcscField, PpsmEntry, SystemHubBundle,
};
use crate::services::assurance::map_system;
use crate::state::{actor_from_headers, next_code_seq, now_iso, record_audit, AppState};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/programs/{id}/system-hub", get(get_system_hub))
        .route("/api/programs/{id}/inventory", post(create_inventory_asset))
        .route("/api/inventory/{id}", patch(update_inventory_asset).delete(delete_inventory_asset))
        .route("/api/programs/{id}/interconnections", post(create_interconnection))
        .route("/api/interconnections/{id}", patch(update_interconnection).delete(delete_interconnection))
        .route("/api/programs/{id}/ppsm", post(create_ppsm))
        .route("/api/ppsm/{id}", patch(update_ppsm).delete(delete_ppsm))
        .route("/api/itcsc/{id}", patch(update_itcsc))
        .route("/api/programs/{id}/boundary/review", post(review_boundary))
}

pub(crate) fn map_asset(r: &rusqlite::Row<'_>) -> rusqlite::Result<InventoryAsset> {
    Ok(InventoryAsset {
        id: r.get(0)?,
        program_id: r.get(1)?,
        code: r.get(2)?,
        name: r.get(3)?,
        asset_type: r.get(4)?,
        vendor: r.get(5)?,
        version: r.get(6)?,
        enclave: r.get(7)?,
        sbom_status: r.get(8)?,
        owner: r.get(9)?,
        status: r.get(10)?,
        updated_at: r.get(11)?,
        system_id: r.get(12)?,
        sha256: r.get(13)?,
    })
}

pub(crate) fn map_interconnection(r: &rusqlite::Row<'_>) -> rusqlite::Result<Interconnection> {
    Ok(Interconnection {
        id: r.get(0)?,
        program_id: r.get(1)?,
        code: r.get(2)?,
        partner_system: r.get(3)?,
        agreement_type: r.get(4)?,
        direction: r.get(5)?,
        classification: r.get(6)?,
        status: r.get(7)?,
        expires_on: r.get(8)?,
        owner: r.get(9)?,
        notes: r.get(10)?,
        updated_at: r.get(11)?,
    })
}

pub(crate) fn map_ppsm(r: &rusqlite::Row<'_>) -> rusqlite::Result<PpsmEntry> {
    Ok(PpsmEntry {
        id: r.get(0)?,
        program_id: r.get(1)?,
        port: r.get(2)?,
        protocol: r.get(3)?,
        service_name: r.get(4)?,
        direction: r.get(5)?,
        source_zone: r.get(6)?,
        dest_zone: r.get(7)?,
        justification: r.get(8)?,
        status: r.get(9)?,
        updated_at: r.get(10)?,
        cal_level: r.get(11)?,
    })
}

pub(crate) fn map_itcsc(r: &rusqlite::Row<'_>) -> rusqlite::Result<ItcscField> {
    Ok(ItcscField {
        id: r.get(0)?,
        program_id: r.get(1)?,
        section_key: r.get(2)?,
        label: r.get(3)?,
        value: r.get(4)?,
        status: r.get(5)?,
        updated_at: r.get(6)?,
    })
}

pub(crate) fn map_provider(r: &rusqlite::Row<'_>) -> rusqlite::Result<CommonProviderRecord> {
    let raw: String = r.get(4)?;
    let inherited_controls: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
    Ok(CommonProviderRecord {
        id: r.get(0)?,
        code: r.get(1)?,
        name: r.get(2)?,
        provider_type: r.get(3)?,
        inherited_controls,
        status: r.get(5)?,
        ato_expires: r.get(6)?,
        owner: r.get(7)?,
        notes: r.get(8)?,
        updated_at: r.get(9)?,
    })
}

pub(crate) async fn get_system_hub(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<SystemHubBundle>> {
    let db = state.db();
    let mut s_stmt = db.prepare(
        "SELECT id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status
         FROM systems WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let systems = s_stmt.query_map([&program_id], map_system)?.collect::<rusqlite::Result<Vec<_>>>()?;

    let mut a_stmt = db.prepare(
        "SELECT id, program_id, code, name, asset_type, vendor, version, enclave, sbom_status, owner, status, updated_at, system_id, sha256
         FROM inventory_assets WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let assets = a_stmt.query_map([&program_id], map_asset)?.collect::<rusqlite::Result<Vec<_>>>()?;

    let mut i_stmt = db.prepare(
        "SELECT id, program_id, code, partner_system, agreement_type, direction, classification, status, expires_on, owner, notes, updated_at
         FROM interconnections WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let interconnections = i_stmt.query_map([&program_id], map_interconnection)?.collect::<rusqlite::Result<Vec<_>>>()?;

    let mut p_stmt = db.prepare(
        "SELECT id, program_id, port, protocol, service_name, direction, source_zone, dest_zone, justification, status, updated_at, cal_level
         FROM ppsm_entries WHERE program_id = ?1 ORDER BY CAST(port AS INTEGER) ASC",
    )?;
    let ppsm = p_stmt.query_map([&program_id], map_ppsm)?.collect::<rusqlite::Result<Vec<_>>>()?;

    let mut it_stmt = db.prepare(
        "SELECT id, program_id, section_key, label, value, status, updated_at
         FROM itcsc_fields WHERE program_id = ?1 ORDER BY section_key ASC",
    )?;
    let itcsc = it_stmt.query_map([&program_id], map_itcsc)?.collect::<rusqlite::Result<Vec<_>>>()?;

    let mut pr_stmt = db.prepare(
        "SELECT id, code, name, provider_type, inherited_controls, status, ato_expires, owner, notes, updated_at
         FROM common_providers ORDER BY code ASC",
    )?;
    let providers = pr_stmt.query_map([], map_provider)?.collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(Json(SystemHubBundle {
        systems,
        assets,
        interconnections,
        ppsm,
        itcsc,
        providers,
    }))
}

// ---------- Inventory Assets ----------

#[derive(Deserialize)]
pub struct CreateAssetReq {
    pub code: Option<String>,
    pub name: String,
    pub asset_type: Option<String>,
    pub vendor: Option<String>,
    pub version: Option<String>,
    pub enclave: Option<String>,
    pub sbom_status: Option<String>,
    pub owner: Option<String>,
    pub system_id: Option<String>,
    pub sha256: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateAssetReq {
    pub code: Option<String>,
    pub name: Option<String>,
    pub asset_type: Option<String>,
    pub vendor: Option<String>,
    pub version: Option<String>,
    pub enclave: Option<String>,
    pub sbom_status: Option<String>,
    pub status: Option<String>,
    pub owner: Option<String>,
    pub system_id: Option<String>,
    pub sha256: Option<String>,
}

pub(crate) async fn create_inventory_asset(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateAssetReq>,
) -> AppResult<(StatusCode, Json<InventoryAsset>)> {
    let name = req.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::BadRequest("Asset name is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("ast");
    let mut db = state.db();
    let prog_host: String = db
        .query_row("SELECT host FROM programs WHERE id = ?1", [&program_id], |r| r.get(0))
        .unwrap_or_else(|_| "Program Enclave".into());
    let asset_type = req.asset_type.unwrap_or_else(|| "Hardware LRU".into());
    let vendor = req.vendor.unwrap_or_default();
    let version = req.version.unwrap_or_else(|| "1.0.0".into());
    let enclave = req
        .enclave
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(prog_host);
    let sbom_status = req.sbom_status.unwrap_or_else(|| "Verified".into());
    let owner = req.owner.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| actor.clone());
    let system_id = req.system_id.unwrap_or_default();
    let sha256 = req.sha256.unwrap_or_default();

    let tx = db.transaction()?;
    let code = match req.code.map(|s| s.trim().to_uppercase()).filter(|s| !s.is_empty()) {
        Some(c) => c,
        None => next_code_seq(&tx, "inventory_assets", Some(&program_id), "LRU", 1)?,
    };
    tx.execute(
        "INSERT INTO inventory_assets (id, program_id, code, name, asset_type, vendor, version, enclave, sbom_status, owner, status, updated_at, system_id, sha256)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'Active', ?11, ?12, ?13)",
        params![id, program_id, code, name, asset_type, vendor, version, enclave, sbom_status, owner, ts, system_id, sha256],
    )?;
    record_audit(&tx, &actor, "inventory.create", "inventory_asset", &id, Some(&program_id), &format!("Added boundary asset {code} · {name}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(InventoryAsset {
            id,
            program_id,
            code,
            name,
            asset_type,
            vendor,
            version,
            enclave,
            sbom_status,
            owner,
            status: "Active".into(),
            updated_at: ts,
            system_id,
            sha256,
        }),
    ))
}

async fn update_inventory_asset(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateAssetReq>,
) -> AppResult<Json<InventoryAsset>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, program_id, code, name, asset_type, vendor, version, enclave, sbom_status, owner, status, updated_at, system_id, sha256 FROM inventory_assets WHERE id = ?1",
            [&id],
            map_asset,
        )
        .map_err(|_| AppError::NotFound("Inventory asset not found".into()))?;
    if let Some(c) = req.code.filter(|s| !s.trim().is_empty()) { cur.code = c.trim().to_uppercase(); }
    if let Some(n) = req.name.filter(|s| !s.trim().is_empty()) { cur.name = n.trim().to_string(); }
    if let Some(at) = req.asset_type { cur.asset_type = at; }
    if let Some(vn) = req.vendor { cur.vendor = vn; }
    if let Some(v) = req.version { cur.version = v; }
    if let Some(e) = req.enclave { cur.enclave = e; }
    if let Some(sb) = req.sbom_status { cur.sbom_status = sb; }
    if let Some(st) = req.status { cur.status = st; }
    if let Some(ow) = req.owner { cur.owner = ow; }
    if let Some(sid) = req.system_id { cur.system_id = sid; }
    if let Some(sh) = req.sha256 { cur.sha256 = sh; }
    cur.updated_at = ts.clone();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE inventory_assets SET code=?1, name=?2, asset_type=?3, vendor=?4, version=?5, enclave=?6, sbom_status=?7, status=?8, owner=?9, system_id=?10, sha256=?11, updated_at=?12 WHERE id=?13",
        params![cur.code, cur.name, cur.asset_type, cur.vendor, cur.version, cur.enclave, cur.sbom_status, cur.status, cur.owner, cur.system_id, cur.sha256, ts, id],
    )?;
    record_audit(&tx, &actor, "inventory.update", "inventory_asset", &id, Some(&cur.program_id), &format!("Updated asset {} (SBOM: {})", cur.code, cur.sbom_status))?;
    tx.commit()?;
    Ok(Json(cur))
}

async fn delete_inventory_asset(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let (pid, code): (String, String) = db
        .query_row("SELECT program_id, code FROM inventory_assets WHERE id = ?1", [&id], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|_| AppError::NotFound("Inventory asset not found".into()))?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM inventory_assets WHERE id = ?1", [&id])?;
    record_audit(&tx, &actor, "inventory.delete", "inventory_asset", &id, Some(&pid), &format!("Removed boundary asset {code}"))?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- Interconnections ----------

#[derive(Deserialize)]
pub struct CreateInterconnectionReq {
    pub code: Option<String>,
    pub partner_system: String,
    pub agreement_type: Option<String>,
    pub direction: Option<String>,
    pub classification: Option<String>,
    pub status: Option<String>,
    pub expires_on: Option<String>,
    pub owner: Option<String>,
    pub notes: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateInterconnectionReq {
    pub partner_system: Option<String>,
    pub agreement_type: Option<String>,
    pub direction: Option<String>,
    pub classification: Option<String>,
    pub status: Option<String>,
    pub expires_on: Option<String>,
    pub owner: Option<String>,
    pub notes: Option<String>,
}

async fn create_interconnection(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateInterconnectionReq>,
) -> AppResult<(StatusCode, Json<Interconnection>)> {
    let partner = req.partner_system.trim().to_string();
    if partner.is_empty() {
        return Err(AppError::BadRequest("Partner system is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("intc");
    let code = req.code.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| format!("ISA-{}", id.chars().rev().take(3).collect::<String>().to_uppercase()));
    let atype = req.agreement_type.unwrap_or_else(|| "ISA / MOU".into());
    let dir = req.direction.unwrap_or_else(|| "Bidirectional".into());
    let cls = req.classification.unwrap_or_else(|| "CUI".into());
    let status = req.status.unwrap_or_else(|| "Active".into());
    let expires_on = req.expires_on.unwrap_or_else(|| crate::state::today_plus_days(365));
    let owner = req.owner.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| actor.clone());
    let notes = req.notes.unwrap_or_default();

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO interconnections (id, program_id, code, partner_system, agreement_type, direction, classification, status, expires_on, owner, notes, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![id, program_id, code, partner, atype, dir, cls, status, expires_on, owner, notes, ts],
    )?;
    record_audit(&tx, &actor, "interconnection.create", "interconnection", &id, Some(&program_id), &format!("Added interconnection {code} <-> {partner}"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(Interconnection {
            id,
            program_id,
            code,
            partner_system: partner,
            agreement_type: atype,
            direction: dir,
            classification: cls,
            status,
            expires_on,
            owner,
            notes,
            updated_at: ts,
        }),
    ))
}

async fn update_interconnection(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateInterconnectionReq>,
) -> AppResult<Json<Interconnection>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, program_id, code, partner_system, agreement_type, direction, classification, status, expires_on, owner, notes, updated_at FROM interconnections WHERE id = ?1",
            [&id],
            map_interconnection,
        )
        .map_err(|_| AppError::NotFound("Interconnection not found".into()))?;
    if let Some(p) = req.partner_system.filter(|s| !s.trim().is_empty()) { cur.partner_system = p; }
    if let Some(at) = req.agreement_type { cur.agreement_type = at; }
    if let Some(d) = req.direction { cur.direction = d; }
    if let Some(cl) = req.classification { cur.classification = cl; }
    if let Some(st) = req.status { cur.status = st; }
    if let Some(ex) = req.expires_on { cur.expires_on = ex; }
    if let Some(ow) = req.owner { cur.owner = ow; }
    if let Some(n) = req.notes { cur.notes = n; }
    cur.updated_at = ts.clone();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE interconnections SET partner_system=?1, agreement_type=?2, direction=?3, classification=?4, status=?5, expires_on=?6, owner=?7, notes=?8, updated_at=?9 WHERE id=?10",
        params![cur.partner_system, cur.agreement_type, cur.direction, cur.classification, cur.status, cur.expires_on, cur.owner, cur.notes, ts, id],
    )?;
    record_audit(&tx, &actor, "interconnection.update", "interconnection", &id, Some(&cur.program_id), &format!("Updated interconnection {} ({})", cur.code, cur.status))?;
    tx.commit()?;
    Ok(Json(cur))
}

async fn delete_interconnection(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let (pid, code): (String, String) = db
        .query_row("SELECT program_id, code FROM interconnections WHERE id = ?1", [&id], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|_| AppError::NotFound("Interconnection not found".into()))?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM interconnections WHERE id = ?1", [&id])?;
    record_audit(&tx, &actor, "interconnection.delete", "interconnection", &id, Some(&pid), &format!("Removed interconnection {code}"))?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- PPSM ----------

#[derive(Deserialize)]
pub struct CreatePpsmReq {
    pub port: String,
    pub protocol: Option<String>,
    pub service_name: String,
    pub direction: Option<String>,
    pub source_zone: Option<String>,
    pub dest_zone: Option<String>,
    pub justification: Option<String>,
    pub status: Option<String>,
    pub cal_level: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdatePpsmReq {
    pub port: Option<String>,
    pub protocol: Option<String>,
    pub service_name: Option<String>,
    pub direction: Option<String>,
    pub source_zone: Option<String>,
    pub dest_zone: Option<String>,
    pub status: Option<String>,
    pub justification: Option<String>,
    pub cal_level: Option<String>,
}

pub(crate) async fn create_ppsm(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreatePpsmReq>,
) -> AppResult<(StatusCode, Json<PpsmEntry>)> {
    let port = req.port.trim().to_string();
    let service_name = req.service_name.trim().to_string();
    if port.is_empty() || service_name.is_empty() {
        return Err(AppError::BadRequest("Port and service name are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("ppsm");
    let protocol = req.protocol.unwrap_or_else(|| "TCP".into());
    let direction = req.direction.unwrap_or_else(|| "Inbound".into());
    let source_zone = req.source_zone.unwrap_or_else(|| "Maint VLAN".into());
    let dest_zone = req.dest_zone.unwrap_or_else(|| "Mission Enclave".into());
    let justification = req.justification.unwrap_or_default();
    let status = req.status.unwrap_or_else(|| "Approved".into());
    let cal_level = req.cal_level.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| "Green".into());

    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO ppsm_entries (id, program_id, port, protocol, service_name, direction, source_zone, dest_zone, justification, status, updated_at, cal_level)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        params![id, program_id, port, protocol, service_name, direction, source_zone, dest_zone, justification, status, ts, cal_level],
    )?;
    record_audit(&tx, &actor, "ppsm.create", "ppsm", &id, Some(&program_id), &format!("Added PPSM {protocol}/{port} ({service_name})"))?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(PpsmEntry {
            id,
            program_id,
            port,
            protocol,
            service_name,
            direction,
            source_zone,
            dest_zone,
            justification,
            status,
            updated_at: ts,
            cal_level,
        }),
    ))
}

async fn update_ppsm(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdatePpsmReq>,
) -> AppResult<Json<PpsmEntry>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, program_id, port, protocol, service_name, direction, source_zone, dest_zone, justification, status, updated_at, cal_level FROM ppsm_entries WHERE id = ?1",
            [&id],
            map_ppsm,
        )
        .map_err(|_| AppError::NotFound("PPSM entry not found".into()))?;
    if let Some(p) = req.port.filter(|s| !s.trim().is_empty()) { cur.port = p; }
    if let Some(pr) = req.protocol { cur.protocol = pr; }
    if let Some(sn) = req.service_name.filter(|s| !s.trim().is_empty()) { cur.service_name = sn; }
    if let Some(dr) = req.direction { cur.direction = dr; }
    if let Some(sz) = req.source_zone { cur.source_zone = sz; }
    if let Some(dz) = req.dest_zone { cur.dest_zone = dz; }
    if let Some(st) = req.status { cur.status = st; }
    if let Some(j) = req.justification { cur.justification = j; }
    if let Some(cl) = req.cal_level.filter(|s| !s.trim().is_empty()) { cur.cal_level = cl; }
    cur.updated_at = ts.clone();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE ppsm_entries SET port=?1, protocol=?2, service_name=?3, direction=?4, source_zone=?5, dest_zone=?6, status=?7, justification=?8, cal_level=?9, updated_at=?10 WHERE id=?11",
        params![cur.port, cur.protocol, cur.service_name, cur.direction, cur.source_zone, cur.dest_zone, cur.status, cur.justification, cur.cal_level, ts, id],
    )?;
    record_audit(&tx, &actor, "ppsm.update", "ppsm", &id, Some(&cur.program_id), &format!("Updated PPSM {}/{} ({})", cur.protocol, cur.port, cur.status))?;
    tx.commit()?;
    Ok(Json(cur))
}

async fn delete_ppsm(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let (pid, port, proto): (String, String, String) = db
        .query_row("SELECT program_id, port, protocol FROM ppsm_entries WHERE id = ?1", [&id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .map_err(|_| AppError::NotFound("PPSM entry not found".into()))?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM ppsm_entries WHERE id = ?1", [&id])?;
    record_audit(&tx, &actor, "ppsm.delete", "ppsm", &id, Some(&pid), &format!("Removed PPSM {proto}/{port}"))?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

// ---------- ITCSC Fields ----------

#[derive(Deserialize)]
pub struct UpdateItcscReq {
    pub value: Option<String>,
    pub status: Option<String>,
}

async fn update_itcsc(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateItcscReq>,
) -> AppResult<Json<ItcscField>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = db
        .query_row(
            "SELECT id, program_id, section_key, label, value, status, updated_at FROM itcsc_fields WHERE id = ?1",
            [&id],
            map_itcsc,
        )
        .map_err(|_| AppError::NotFound("ITCSC field not found".into()))?;
    if let Some(v) = req.value { cur.value = v; }
    if let Some(st) = req.status { cur.status = st; }
    cur.updated_at = ts.clone();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE itcsc_fields SET value=?1, status=?2, updated_at=?3 WHERE id=?4",
        params![cur.value, cur.status, ts, id],
    )?;
    record_audit(&tx, &actor, "itcsc.update", "itcsc", &id, Some(&cur.program_id), &format!("Updated ITCSC '{}' ({})", cur.label, cur.status))?;
    tx.commit()?;
    Ok(Json(cur))
}

async fn review_boundary(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let tx = db.transaction()?;
    tx.execute(
        "UPDATE systems SET boundary_status = 'SCA Approved' WHERE program_id = ?1",
        [&program_id],
    )?;
    tx.execute(
        "UPDATE itcsc_fields SET status = 'Verified', updated_at = ?1 WHERE program_id = ?2",
        params![ts, program_id],
    )?;
    record_audit(
        &tx,
        &actor,
        "boundary.sca_review",
        "program",
        &program_id,
        Some(&program_id),
        "Completed SCA authorization boundary review and verified ITCSC scope",
    )?;
    tx.commit()?;
    Ok(Json(serde_json::json!({ "program_id": program_id, "boundary_status": "SCA Approved", "reviewed_by": actor })))
}
