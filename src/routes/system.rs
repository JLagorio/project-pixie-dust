use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::Response,
    routing::{delete, get, patch, post},
    Json, Router,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::models::{
    CommonProviderRecord, Finding, Interconnection, InventoryAsset, ItcscField, LruSoftwareArtifact,
    PpsmEntry, SbomPackage, SystemHubBundle,
};
use crate::services::assurance::{
    load_system_boundary_rollups, map_finding, map_system, sla_days_from_db,
};
use crate::state::{
    actor_from_headers, next_code_seq, now_iso, record_audit, today_plus_days, AppState,
};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/programs/{id}/system-hub", get(get_system_hub))
        .route("/api/programs/{id}/inventory", post(create_inventory_asset))
        .route("/api/inventory/{id}", patch(update_inventory_asset).delete(delete_inventory_asset))
        .route("/api/programs/{id}/software", post(create_software_artifact))
        .route(
            "/api/software/{id}",
            patch(update_software_artifact).delete(delete_software_artifact),
        )
        .route("/api/software/{id}/packages", post(add_sbom_package))
        .route("/api/software/{id}/generate-sbom", post(generate_software_sbom))
        .route("/api/software/{id}/sbom.cdx.json", get(export_software_sbom))
        .route("/api/systems/{id}/sbom.cdx.json", get(export_system_sbom))
        .route("/api/sbom-packages/{id}", delete(delete_sbom_package))
        .route(
            "/api/sbom-packages/{id}/promote-finding",
            post(promote_cve_to_finding),
        )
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

fn map_sbom_package(r: &rusqlite::Row<'_>) -> rusqlite::Result<SbomPackage> {
    Ok(SbomPackage {
        id: r.get(0)?,
        software_id: r.get(1)?,
        program_id: r.get(2)?,
        purl: r.get(3)?,
        package_name: r.get(4)?,
        version: r.get(5)?,
        fixed_version: r.get(6)?,
        license: r.get(7)?,
        cve_id: r.get(8)?,
        cve_severity: r.get(9)?,
        cvss_score: r.get(10)?,
        finding_id: r.get(11)?,
        status: r.get(12)?,
    })
}

fn map_software_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<LruSoftwareArtifact> {
    Ok(LruSoftwareArtifact {
        id: r.get(0)?,
        program_id: r.get(1)?,
        system_id: r.get(2)?,
        asset_id: r.get(3)?,
        code: r.get(4)?,
        name: r.get(5)?,
        artifact_kind: r.get(6)?,
        version: r.get(7)?,
        target_version: r.get(8)?,
        component_id: r.get(9)?,
        sha256: r.get(10)?,
        sbom_format: r.get(11)?,
        sbom_status: r.get(12)?,
        sbom_generated_at: r.get(13)?,
        supplier: r.get(14)?,
        updated_at: r.get(15)?,
        packages: vec![],
    })
}

pub(crate) fn load_program_software_artifacts(
    conn: &Connection,
    program_id: &str,
) -> AppResult<Vec<LruSoftwareArtifact>> {
    let mut st = conn.prepare(
        "SELECT id, program_id, system_id, asset_id, code, name, artifact_kind, version, target_version,
                component_id, sha256, sbom_format, sbom_status, sbom_generated_at, supplier, updated_at
         FROM lru_software_artifacts WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let mut rows = st
        .query_map([program_id], map_software_row)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut pst = conn.prepare(
        "SELECT id, software_id, program_id, purl, package_name, version, fixed_version, license,
                cve_id, cve_severity, cvss_score, finding_id, status
         FROM sbom_packages WHERE program_id = ?1 ORDER BY CASE WHEN TRIM(cve_id) != '' THEN 0 ELSE 1 END, package_name ASC",
    )?;
    let pkgs = pst
        .query_map([program_id], map_sbom_package)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut by_sw: std::collections::HashMap<String, Vec<SbomPackage>> =
        std::collections::HashMap::new();
    for p in pkgs {
        by_sw.entry(p.software_id.clone()).or_default().push(p);
    }
    for row in &mut rows {
        if let Some(list) = by_sw.remove(&row.id) {
            row.packages = list;
        }
    }
    Ok(rows)
}

fn load_software_artifact(conn: &Connection, id: &str) -> AppResult<LruSoftwareArtifact> {
    let mut sw = conn
        .query_row(
            "SELECT id, program_id, system_id, asset_id, code, name, artifact_kind, version, target_version,
                    component_id, sha256, sbom_format, sbom_status, sbom_generated_at, supplier, updated_at
             FROM lru_software_artifacts WHERE id = ?1",
            [id],
            map_software_row,
        )
        .map_err(|_| AppError::NotFound(format!("Software artifact '{id}' not found")))?;
    let mut pst = conn.prepare(
        "SELECT id, software_id, program_id, purl, package_name, version, fixed_version, license,
                cve_id, cve_severity, cvss_score, finding_id, status
         FROM sbom_packages WHERE software_id = ?1 ORDER BY CASE WHEN TRIM(cve_id) != '' THEN 0 ELSE 1 END, package_name ASC",
    )?;
    sw.packages = pst
        .query_map([&sw.id], map_sbom_package)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(sw)
}

pub(crate) async fn get_system_hub(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<SystemHubBundle>> {
    let db = state.db();
    let mut s_stmt = db.prepare(
        "SELECT id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status
         FROM systems WHERE program_id = ?1 ORDER BY CASE WHEN parent_system_id='' THEN 0 ELSE 1 END, code ASC",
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

    let software_artifacts = load_program_software_artifacts(&db, &program_id)?;
    let system_rollups = load_system_boundary_rollups(&db, &program_id)?;

    Ok(Json(SystemHubBundle {
        systems,
        assets,
        interconnections,
        ppsm,
        itcsc,
        providers,
        software_artifacts,
        system_rollups,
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

// ---------- Software / Firmware Artifacts & Integrated CycloneDX SBOM ----------

#[derive(Deserialize)]
pub struct CreateSoftwareReq {
    pub asset_id: String,
    pub system_id: Option<String>,
    pub code: Option<String>,
    pub name: String,
    pub artifact_kind: Option<String>,
    pub version: Option<String>,
    pub target_version: Option<String>,
    pub supplier: Option<String>,
}

#[derive(Deserialize)]
pub struct UpdateSoftwareReq {
    pub code: Option<String>,
    pub name: Option<String>,
    pub artifact_kind: Option<String>,
    pub version: Option<String>,
    pub target_version: Option<String>,
    pub sbom_status: Option<String>,
    pub supplier: Option<String>,
}

#[derive(Deserialize)]
pub struct AddSbomPackageReq {
    pub package_name: String,
    pub version: String,
    pub fixed_version: Option<String>,
    pub purl: Option<String>,
    pub license: Option<String>,
    pub cve_id: Option<String>,
    pub cve_severity: Option<String>,
    pub cvss_score: Option<String>,
    pub status: Option<String>,
}

fn recompute_sbom_status(conn: &Connection, sw_id: &str) -> AppResult<String> {
    let target_ver: String = conn
        .query_row(
            "SELECT target_version FROM lru_software_artifacts WHERE id = ?1",
            [sw_id],
            |r| r.get(0),
        )
        .unwrap_or_default();
    let mut st = conn.prepare(
        "SELECT cve_id, status FROM sbom_packages WHERE software_id = ?1",
    )?;
    let rows = st
        .query_map([sw_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let has_vuln = rows.iter().any(|(cve, status)| {
        status.eq_ignore_ascii_case("Vulnerable")
            || (!cve.trim().is_empty()
                && !matches!(status.to_lowercase().as_str(), "clean" | "mitigated" | "patched"))
    });
    let next_status = if has_vuln {
        "Needs remediation"
    } else if !target_ver.trim().is_empty() {
        "Update offered"
    } else {
        "Verified"
    };
    Ok(next_status.to_string())
}

async fn create_software_artifact(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<CreateSoftwareReq>,
) -> AppResult<(StatusCode, Json<LruSoftwareArtifact>)> {
    let name = req.name.trim().to_string();
    if name.is_empty() {
        return Err(AppError::BadRequest("Software artifact name is required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let id = state.next_id("sw");
    let mut db = state.db();
    let (asset_sys_id, asset_vendor): (String, String) = db
        .query_row(
            "SELECT system_id, vendor FROM inventory_assets WHERE id = ?1 AND program_id = ?2",
            params![&req.asset_id, &program_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| AppError::NotFound("Owning hardware LRU asset not found".into()))?;
    let system_id = req
        .system_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(asset_sys_id);
    let kind = req.artifact_kind.unwrap_or_else(|| "Firmware".into());
    let version = req.version.unwrap_or_else(|| "1.0.0".into());
    let target_version = req.target_version.unwrap_or_default();
    let supplier = req
        .supplier
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(asset_vendor);
    let sbom_status: String = if !target_version.trim().is_empty() {
        "Update offered".into()
    } else {
        "Verified".into()
    };

    let tx = db.transaction()?;
    let code = match req.code.map(|s| s.trim().to_uppercase()).filter(|s| !s.is_empty()) {
        Some(c) => c,
        None => next_code_seq(&tx, "lru_software_artifacts", Some(&program_id), "SW", 1)?,
    };
    let sha = format!("sha256:{}", id.replace('-', ""));
    tx.execute(
        "INSERT INTO lru_software_artifacts
         (id, program_id, system_id, asset_id, code, name, artifact_kind, version, target_version, component_id, sha256, sbom_format, sbom_status, sbom_generated_at, supplier, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, '', ?10, 'CycloneDX 1.5', ?11, ?12, ?13, ?12)",
        params![
            id,
            program_id,
            system_id,
            req.asset_id,
            code,
            name,
            kind,
            version,
            target_version,
            sha,
            sbom_status,
            ts,
            supplier
        ],
    )?;
    record_audit(
        &tx,
        &actor,
        "software.create",
        "software",
        &id,
        Some(&program_id),
        &format!("Added software/firmware {code} · {name} ({version})"),
    )?;
    tx.commit()?;
    Ok((StatusCode::CREATED, Json(load_software_artifact(&db, &id)?)))
}

async fn update_software_artifact(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpdateSoftwareReq>,
) -> AppResult<Json<LruSoftwareArtifact>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let mut cur = load_software_artifact(&db, &id)?;
    if let Some(c) = req.code.filter(|s| !s.trim().is_empty()) {
        cur.code = c.trim().to_uppercase();
    }
    if let Some(n) = req.name.filter(|s| !s.trim().is_empty()) {
        cur.name = n.trim().to_string();
    }
    if let Some(k) = req.artifact_kind {
        cur.artifact_kind = k;
    }
    if let Some(v) = req.version {
        cur.version = v;
    }
    if let Some(tv) = req.target_version {
        cur.target_version = tv;
    }
    if let Some(st) = req.sbom_status {
        cur.sbom_status = st;
    }
    if let Some(sup) = req.supplier {
        cur.supplier = sup;
    }
    let tx = db.transaction()?;
    tx.execute(
        "UPDATE lru_software_artifacts
         SET code=?1, name=?2, artifact_kind=?3, version=?4, target_version=?5, sbom_status=?6, supplier=?7, updated_at=?8
         WHERE id=?9",
        params![
            cur.code,
            cur.name,
            cur.artifact_kind,
            cur.version,
            cur.target_version,
            cur.sbom_status,
            cur.supplier,
            ts,
            id
        ],
    )?;
    record_audit(
        &tx,
        &actor,
        "software.update",
        "software",
        &id,
        Some(&cur.program_id),
        &format!("Updated software artifact {} ({})", cur.code, cur.version),
    )?;
    tx.commit()?;
    Ok(Json(load_software_artifact(&db, &id)?))
}

async fn delete_software_artifact(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let cur = load_software_artifact(&db, &id)?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM lru_software_artifacts WHERE id = ?1", [&id])?;
    record_audit(
        &tx,
        &actor,
        "software.delete",
        "software",
        &id,
        Some(&cur.program_id),
        &format!("Removed software artifact {} · {}", cur.code, cur.name),
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

async fn add_sbom_package(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(sw_id): Path<String>,
    Json(req): Json<AddSbomPackageReq>,
) -> AppResult<(StatusCode, Json<LruSoftwareArtifact>)> {
    let pkg_name = req.package_name.trim().to_string();
    let pkg_ver = req.version.trim().to_string();
    if pkg_name.is_empty() || pkg_ver.is_empty() {
        return Err(AppError::BadRequest("Package name and version are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let sw = load_software_artifact(&db, &sw_id)?;
    let pkg_id = state.next_id("pkg");
    let cve_id = req.cve_id.unwrap_or_default().trim().to_uppercase();
    let cve_sev = req.cve_severity.unwrap_or_default();
    let cvss = req.cvss_score.unwrap_or_default();
    let fixed = req.fixed_version.unwrap_or_default();
    let license = req
        .license
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "Proprietary".into());
    let purl = req
        .purl
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("pkg:generic/{pkg_name}@{pkg_ver}"));
    let status = req.status.unwrap_or_else(|| {
        if cve_id.is_empty() {
            "Clean".into()
        } else {
            "Vulnerable".into()
        }
    });

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO sbom_packages
         (id, software_id, program_id, purl, package_name, version, fixed_version, license, cve_id, cve_severity, cvss_score, finding_id, status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, '', ?12)",
        params![
            pkg_id,
            sw.id,
            sw.program_id,
            purl,
            pkg_name,
            pkg_ver,
            fixed,
            license,
            cve_id,
            cve_sev,
            cvss,
            status
        ],
    )?;
    let next_sbom_status = recompute_sbom_status(&tx, &sw.id)?;
    tx.execute(
        "UPDATE lru_software_artifacts SET sbom_status = ?1, sbom_generated_at = ?2, updated_at = ?2 WHERE id = ?3",
        params![next_sbom_status, ts, sw.id],
    )?;
    tx.execute(
        "UPDATE inventory_assets SET sbom_status = ?1, updated_at = ?2 WHERE id = ?3",
        params![next_sbom_status, ts, sw.asset_id],
    )?;
    record_audit(
        &tx,
        &actor,
        "sbom.package.add",
        "software",
        &sw.id,
        Some(&sw.program_id),
        &format!("Added package {pkg_name}@{pkg_ver} to {} SBOM", sw.code),
    )?;
    tx.commit()?;
    Ok((StatusCode::CREATED, Json(load_software_artifact(&db, &sw_id)?)))
}

async fn delete_sbom_package(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<StatusCode> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let (sw_id, pid, pkg_name): (String, String, String) = db
        .query_row(
            "SELECT software_id, program_id, package_name FROM sbom_packages WHERE id = ?1",
            [&id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .map_err(|_| AppError::NotFound("SBOM package not found".into()))?;
    let tx = db.transaction()?;
    tx.execute("DELETE FROM sbom_packages WHERE id = ?1", [&id])?;
    let next_status = recompute_sbom_status(&tx, &sw_id)?;
    tx.execute(
        "UPDATE lru_software_artifacts SET sbom_status = ?1, updated_at = ?2 WHERE id = ?3",
        params![next_status, ts, sw_id],
    )?;
    record_audit(
        &tx,
        &actor,
        "sbom.package.delete",
        "software",
        &sw_id,
        Some(&pid),
        &format!("Removed package {pkg_name} from SBOM"),
    )?;
    tx.commit()?;
    Ok(StatusCode::NO_CONTENT)
}

async fn generate_software_sbom(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(sw_id): Path<String>,
) -> AppResult<Json<LruSoftwareArtifact>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let sw = load_software_artifact(&db, &sw_id)?;
    let next_status = recompute_sbom_status(&db, &sw_id)?;
    let digest = format!(
        "sha256:cdx15-{:08x}",
        sw.code
            .bytes()
            .chain(sw.version.bytes())
            .fold(0x811c9dc5u32, |acc, b| acc.wrapping_mul(0x01000193) ^ (b as u32))
    );
    let tx = db.transaction()?;
    tx.execute(
        "UPDATE lru_software_artifacts SET sbom_status = ?1, sbom_generated_at = ?2, sha256 = ?3, updated_at = ?2 WHERE id = ?4",
        params![next_status, ts, digest, sw_id],
    )?;
    tx.execute(
        "UPDATE inventory_assets SET sbom_status = ?1, sha256 = ?2, updated_at = ?3 WHERE id = ?4",
        params![next_status, digest, ts, sw.asset_id],
    )?;
    record_audit(
        &tx,
        &actor,
        "sbom.generate",
        "software",
        &sw_id,
        Some(&sw.program_id),
        &format!("Generated CycloneDX 1.5 SBOM for {} ({}) -> {}", sw.code, sw.version, next_status),
    )?;
    tx.commit()?;
    Ok(Json(load_software_artifact(&db, &sw_id)?))
}

fn build_cyclonedx_bom(
    title: &str,
    artifacts: &[LruSoftwareArtifact],
) -> serde_json::Value {
    let mut components = Vec::new();
    let mut vulnerabilities = Vec::new();
    for sw in artifacts {
        components.push(serde_json::json!({
            "type": if sw.artifact_kind.to_lowercase().contains("fw") || sw.artifact_kind.to_lowercase().contains("firmware") { "firmware" } else { "application" },
            "bom-ref": sw.id,
            "name": sw.name,
            "version": sw.version,
            "supplier": { "name": sw.supplier },
            "hashes": if sw.sha256.is_empty() { vec![] } else { vec![serde_json::json!({ "alg": "SHA-256", "content": sw.sha256.trim_start_matches("sha256:") })] },
        }));
        for pkg in &sw.packages {
            components.push(serde_json::json!({
                "type": "library",
                "bom-ref": pkg.id,
                "name": pkg.package_name,
                "version": pkg.version,
                "purl": pkg.purl,
                "licenses": [{ "license": { "id": pkg.license } }],
            }));
            if !pkg.cve_id.trim().is_empty() {
                vulnerabilities.push(serde_json::json!({
                    "id": pkg.cve_id,
                    "ratings": [{
                        "severity": pkg.cve_severity.to_lowercase(),
                        "score": pkg.cvss_score.parse::<f64>().ok(),
                    }],
                    "affects": [{ "ref": pkg.id }],
                    "analysis": {
                        "state": if pkg.status.eq_ignore_ascii_case("Vulnerable") { "exploitable" } else { "resolved_with_pedigree" },
                        "detail": if pkg.fixed_version.is_empty() { String::new() } else { format!("Fixed in {}", pkg.fixed_version) },
                    }
                }));
            }
        }
    }
    serde_json::json!({
        "bomFormat": "CycloneDX",
        "specVersion": "1.5",
        "serialNumber": format!("urn:uuid:ppd-sbom-{}", title.to_lowercase().replace(' ', "-")),
        "version": 1,
        "metadata": {
            "timestamp": now_iso(),
            "component": {
                "type": "platform",
                "name": title,
            }
        },
        "components": components,
        "vulnerabilities": vulnerabilities,
    })
}

async fn export_software_sbom(
    State(state): State<AppState>,
    Path(sw_id): Path<String>,
) -> AppResult<Response> {
    let db = state.db();
    let sw = load_software_artifact(&db, &sw_id)?;
    let bom = build_cyclonedx_bom(&format!("{} · {}", sw.code, sw.name), &[sw.clone()]);
    let body = serde_json::to_string_pretty(&bom).unwrap_or_default();
    Ok(Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/vnd.cyclonedx+json; charset=utf-8")
        .header(
            header::CONTENT_DISPOSITION,
            format!("attachment; filename=\"{}-sbom.cdx.json\"", sw.code),
        )
        .body(axum::body::Body::from(body))
        .unwrap())
}

async fn export_system_sbom(
    State(state): State<AppState>,
    Path(sys_id): Path<String>,
) -> AppResult<Response> {
    let db = state.db();
    let sys = db
        .query_row(
            "SELECT id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status
             FROM systems WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
            [&sys_id],
            map_system,
        )
        .map_err(|_| AppError::NotFound(format!("System '{sys_id}' not found")))?;

    let mut all_sys_ids: std::collections::HashSet<String> = std::collections::HashSet::new();
    all_sys_ids.insert(sys.id.clone());
    let mut s_stmt = db.prepare(
        "SELECT id, parent_system_id FROM systems WHERE program_id = ?1",
    )?;
    let links = s_stmt
        .query_map([&sys.program_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    loop {
        let before = all_sys_ids.len();
        for (id, pid) in &links {
            if all_sys_ids.contains(pid) {
                all_sys_ids.insert(id.clone());
            }
        }
        if all_sys_ids.len() == before {
            break;
        }
    }

    let asset_ids: std::collections::HashSet<String> = db
        .prepare("SELECT id, system_id FROM inventory_assets WHERE program_id = ?1")?
        .query_map([&sys.program_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
        .filter_map(|res| res.ok())
        .filter(|(_, sid)| all_sys_ids.contains(sid))
        .map(|(aid, _)| aid)
        .collect();

    let all_sw = load_program_software_artifacts(&db, &sys.program_id)?;
    let scoped: Vec<LruSoftwareArtifact> = all_sw
        .into_iter()
        .filter(|sw| all_sys_ids.contains(&sw.system_id) || asset_ids.contains(&sw.asset_id))
        .collect();

    let bom = build_cyclonedx_bom(&format!("{} · {}", sys.code, sys.name), &scoped);
    let body = serde_json::to_string_pretty(&bom).unwrap_or_default();
    Ok(Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/vnd.cyclonedx+json; charset=utf-8")
        .header(
            header::CONTENT_DISPOSITION,
            format!("attachment; filename=\"{}-system-sbom.cdx.json\"", sys.code),
        )
        .body(axum::body::Body::from(body))
        .unwrap())
}

async fn promote_cve_to_finding(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(pkg_id): Path<String>,
) -> AppResult<(StatusCode, Json<Finding>)> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();
    let pkg: SbomPackage = db
        .query_row(
            "SELECT id, software_id, program_id, purl, package_name, version, fixed_version, license, cve_id, cve_severity, cvss_score, finding_id, status
             FROM sbom_packages WHERE id = ?1",
            [&pkg_id],
            map_sbom_package,
        )
        .map_err(|_| AppError::NotFound("SBOM package not found".into()))?;

    if !pkg.finding_id.trim().is_empty()
        && let Ok(existing) = db.query_row(
            "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id
             FROM findings WHERE id = ?1",
            [&pkg.finding_id],
            map_finding,
        )
    {
        return Ok((StatusCode::OK, Json(existing)));
    }

    let sw = load_software_artifact(&db, &pkg.software_id)?;
    let (asset_code, asset_name, owner, sys_id): (String, String, String, String) = db
        .query_row(
            "SELECT code, name, owner, system_id FROM inventory_assets WHERE id = ?1",
            [&sw.asset_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .unwrap_or_else(|_| (sw.code.clone(), sw.name.clone(), actor.clone(), sw.system_id.clone()));

    let resolved_sys_id = if !sys_id.trim().is_empty() {
        db.query_row(
            "SELECT CASE WHEN parent_system_id != '' THEN parent_system_id ELSE id END FROM systems WHERE id = ?1",
            [&sys_id],
            |r| r.get::<_, String>(0),
        )
        .optional()?
        .unwrap_or(sys_id)
    } else {
        String::new()
    };

    let sev = if pkg.cve_severity.trim().is_empty() {
        "High".to_string()
    } else {
        pkg.cve_severity.clone()
    };
    let cve_label = if pkg.cve_id.trim().is_empty() {
        pkg.package_name.clone()
    } else {
        pkg.cve_id.clone()
    };
    let title = format!(
        "{cve_label} ({}@{}) on {asset_name} ({asset_code})",
        pkg.package_name, pkg.version
    );
    let asset_label = format!("{asset_name} ({asset_code})");
    let due_date = today_plus_days(sla_days_from_db(&db, &sev));
    let desc = format!(
        "CycloneDX SBOM ({}) detected {} in {} v{} (PURL: {}).{}",
        sw.code,
        cve_label,
        pkg.package_name,
        pkg.version,
        pkg.purl,
        if pkg.fixed_version.is_empty() {
            String::new()
        } else {
            format!(" Remediated in v{}.", pkg.fixed_version)
        }
    );
    let fnd_id = state.next_id("fnd");

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO findings (id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, system_id)
         VALUES (?1, ?2, NULL, ?3, 'Vulnerability / SBOM', ?4, 'RA-5', ?5, 'Open', ?6, ?7, ?8, ?9, ?10)",
        params![
            fnd_id,
            pkg.program_id,
            title,
            sev,
            asset_label,
            owner,
            due_date,
            desc,
            ts,
            resolved_sys_id
        ],
    )?;
    tx.execute(
        "UPDATE sbom_packages SET finding_id = ?1, status = 'Vulnerable' WHERE id = ?2",
        params![fnd_id, pkg.id],
    )?;
    tx.execute(
        "UPDATE lru_software_artifacts SET sbom_status = 'Needs remediation', updated_at = ?1 WHERE id = ?2",
        params![ts, sw.id],
    )?;
    record_audit(
        &tx,
        &actor,
        "sbom.cve.promote_finding",
        "finding",
        &fnd_id,
        Some(&pkg.program_id),
        &format!("Promoted SBOM vulnerability {cve_label} to Finding {fnd_id}"),
    )?;
    tx.commit()?;

    let created = db.query_row(
        "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id
         FROM findings WHERE id = ?1",
        [&fnd_id],
        map_finding,
    )?;
    Ok((StatusCode::CREATED, Json(created)))
}
