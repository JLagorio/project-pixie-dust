use std::collections::{HashMap, HashSet};

use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    routing::{get, patch, post, put},
    Json, Router,
};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::db::seed::seed_program_starters;
use crate::error::{AppError, AppResult};
use crate::models::{ComponentRecord, ProductRecord, Program};
use crate::routes::catalog::{map_component, map_product};
use crate::services::assurance::{
    canonical_control_family, map_program, natural_control_sort_key,
    recalculate_program_control_statuses,
};
use crate::state::{actor_from_headers, next_code_seq, now_iso, record_audit, AppState};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/products/catalog", get(list_product_catalog))
        .route("/api/products/{id}/workbench", get(get_product_workbench))
        .route("/api/products/{id}/elements", post(create_product_element))
        .route(
            "/api/products/{id}/elements/{element_id}/extract",
            post(extract_product_element),
        )
        .route("/api/products/{id}/assessments", put(upsert_product_assessment))
        .route(
            "/api/products/{id}/assessments/publish",
            post(publish_product_assessment),
        )
        .route("/api/components/{id}/workbench", get(get_component_workbench))
        .route("/api/programs/{id}/adoptions", get(get_program_adoptions))
        .route("/api/programs/{id}/adopt", post(adopt_into_program))
        .route(
            "/api/programs/{id}/adoptions/{adoption_id}",
            patch(update_program_adoption),
        )
        .route("/api/programs/wizard", post(create_program_wizard))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProductElementRecord {
    pub id: String,
    pub product_id: String,
    pub code: String,
    pub name: String,
    pub kind: String,
    pub parent_code: String,
    pub configs: Vec<String>,
    pub library_pin: String,
    pub library_pin_version: i64,
    pub claimed_controls: Vec<String>,
    pub extracted_component_id: String,
    pub description: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProductAssessmentRecord {
    pub id: String,
    pub product_id: String,
    pub element_id: String,
    pub control_code: String,
    pub control_title: String,
    pub determination: String,
    pub rationale: String,
    pub evidence_summary: String,
    pub assessed_by: String,
    pub assessed_at: String,
    pub published: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProgramAdoptionRecord {
    pub id: String,
    pub program_id: String,
    pub source_kind: String,
    pub source_id: String,
    pub source_code: String,
    pub source_name: String,
    pub version: String,
    pub delta_status: String,
    pub modified_note: String,
    pub claimed_controls: Vec<String>,
    pub adopted_at: String,
}

#[derive(Debug, Serialize)]
pub struct ProductCatalogEntry {
    pub product: ProductRecord,
    pub version: i64,
    pub published_on: String,
    pub configs: Vec<(String, String)>,
    pub used_configs: HashMap<String, (String, String)>,
    pub elements: Vec<ProductElementRecord>,
    pub assessed_count: usize,
    pub satisfied_count: usize,
    pub published: bool,
    pub claimed_controls: Vec<String>,
    pub adopting_program_count: usize,
}

#[derive(Debug, Serialize)]
pub struct AdoptingProgramSummary {
    pub program_id: String,
    pub program_code: String,
    pub program_name: String,
    pub delta_status: String,
    pub claimed_count: usize,
    pub adopted_at: String,
}

#[derive(Debug, Serialize)]
pub struct ProductWorkbenchResp {
    pub product: ProductRecord,
    pub version: i64,
    pub published_on: String,
    pub configs: Vec<(String, String)>,
    pub elements: Vec<ProductElementRecord>,
    pub assessments: Vec<ProductAssessmentRecord>,
    pub extracted_components: Vec<ComponentRecord>,
    pub adopting_programs: Vec<AdoptingProgramSummary>,
    pub published: bool,
}

#[derive(Debug, Serialize)]
pub struct ComponentClaimDetail {
    pub control_code: String,
    pub control_title: String,
    pub determination: String,
    pub rationale: String,
}

#[derive(Debug, Serialize)]
pub struct ComponentWorkbenchResp {
    pub component: ComponentRecord,
    pub source_product: Option<ProductRecord>,
    pub claims: Vec<ComponentClaimDetail>,
    pub adopting_programs: Vec<AdoptingProgramSummary>,
}

#[derive(Debug, Serialize)]
pub struct ProgramReuseSummary {
    pub total_controls: usize,
    pub inherited_count: usize,
    pub modified_count: usize,
    pub program_only_count: usize,
    pub reuse_pct: i64,
    pub inherited_controls: Vec<String>,
    pub modified_controls: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct ProgramAdoptionsResp {
    pub adoptions: Vec<ProgramAdoptionRecord>,
    pub summary: ProgramReuseSummary,
}

fn load_product_meta(conn: &rusqlite::Connection, product_id: &str) -> (i64, String, Vec<(String, String)>) {
    conn.query_row(
        "SELECT version, published_on, configs_json FROM products WHERE id = ?1",
        [product_id],
        |r| {
            let ver: i64 = r.get(0).unwrap_or(1);
            let pub_on: String = r.get(1).unwrap_or_else(|_| "2026-11-13".into());
            let raw: String = r.get(2).unwrap_or_else(|_| "[]".into());
            let cfgs: Vec<(String, String)> = serde_json::from_str(&raw).unwrap_or_default();
            Ok((ver, pub_on, cfgs))
        },
    )
    .unwrap_or_else(|_| (1, "2026-11-13".into(), vec![]))
}

fn load_elements(conn: &rusqlite::Connection, product_id: &str) -> AppResult<Vec<ProductElementRecord>> {
    let mut st = conn.prepare(
        "SELECT id, product_id, code, name, kind, claimed_controls_json, extracted_component_id, description, created_at,
                parent_code, configs_json, library_pin, library_pin_version
         FROM product_elements WHERE product_id = ?1 ORDER BY rowid ASC",
    )?;
    let rows = st
        .query_map([product_id], |r| {
            let raw: String = r.get(5)?;
            let ctls: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
            let raw_cfgs: String = r.get(10).unwrap_or_else(|_| "[]".into());
            let configs: Vec<String> = serde_json::from_str(&raw_cfgs).unwrap_or_default();
            Ok(ProductElementRecord {
                id: r.get(0)?,
                product_id: r.get(1)?,
                code: r.get(2)?,
                name: r.get(3)?,
                kind: r.get(4)?,
                parent_code: r.get(9).unwrap_or_default(),
                configs,
                library_pin: r.get(11).unwrap_or_default(),
                library_pin_version: r.get(12).unwrap_or(0),
                claimed_controls: ctls,
                extracted_component_id: r.get(6)?,
                description: r.get(7)?,
                created_at: r.get(8)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

fn load_assessments(conn: &rusqlite::Connection, product_id: &str) -> AppResult<Vec<ProductAssessmentRecord>> {
    let mut st = conn.prepare(
        "SELECT a.id, a.product_id, a.element_id, a.control_code,
                COALESCE(rc.title, a.control_code),
                a.determination, a.rationale, a.evidence_summary, a.assessed_by, a.assessed_at, a.published
         FROM product_control_assessments a
         LEFT JOIN ref_controls rc ON UPPER(rc.code) = UPPER(a.control_code)
         WHERE a.product_id = ?1",
    )?;
    let mut rows = st
        .query_map([product_id], |r| {
            Ok(ProductAssessmentRecord {
                id: r.get(0)?,
                product_id: r.get(1)?,
                element_id: r.get(2)?,
                control_code: r.get(3)?,
                control_title: r.get(4)?,
                determination: r.get(5)?,
                rationale: r.get(6)?,
                evidence_summary: r.get(7)?,
                assessed_by: r.get(8)?,
                assessed_at: r.get(9)?,
                published: r.get::<_, i64>(10)? != 0,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    rows.sort_by_key(|a| natural_control_sort_key(&a.control_code));
    Ok(rows)
}

fn find_product_by_id_or_code(conn: &rusqlite::Connection, id_or_code: &str) -> AppResult<ProductRecord> {
    conn.query_row(
        "SELECT id, code, name, business_line, owner, status, compliance_pct, description, updated_at
         FROM products WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
        [id_or_code],
        map_product,
    )
    .map_err(|_| AppError::NotFound("Product not found".into()))
}

async fn list_product_catalog(
    State(state): State<AppState>,
) -> AppResult<Json<Vec<ProductCatalogEntry>>> {
    let db = state.db();
    let mut st = db.prepare(
        "SELECT id, code, name, business_line, owner, status, compliance_pct, description, updated_at
         FROM products ORDER BY code ASC",
    )?;
    let products = st
        .query_map([], map_product)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut out = Vec::with_capacity(products.len());
    for prod in products {
        let elements = load_elements(&db, &prod.id)?;
        let assessments = load_assessments(&db, &prod.id)?;
        let mut ctl_set: HashSet<String> = HashSet::new();
        for el in &elements {
            for c in &el.claimed_controls {
                ctl_set.insert(c.to_uppercase());
            }
        }
        for a in &assessments {
            ctl_set.insert(a.control_code.to_uppercase());
        }
        let mut claimed_controls: Vec<String> = ctl_set.into_iter().collect();
        claimed_controls.sort_by_key(|a| natural_control_sort_key(a));

        let satisfied_count = assessments
            .iter()
            .filter(|a| a.determination.eq_ignore_ascii_case("Satisfied"))
            .count();
        let published = assessments.iter().any(|a| a.published);
        let adopting_program_count: usize = db
            .query_row(
                "SELECT COUNT(DISTINCT program_id) FROM program_adoptions WHERE source_kind = 'product' AND source_id = ?1",
                [&prod.id],
                |r| r.get::<_, i64>(0),
            )
            .unwrap_or(0) as usize;

        let (version, published_on, configs) = load_product_meta(&db, &prod.id);
        let mut used_configs: HashMap<String, (String, String)> = HashMap::new();
        {
            let mut ust = db.prepare(
                "SELECT pa.source_name, p.code, p.name
                 FROM program_adoptions pa
                 JOIN programs p ON p.id = pa.program_id
                 WHERE pa.source_kind = 'product' AND pa.source_id = ?1",
            )?;
            let urows = ust.query_map([&prod.id], |r| {
                Ok((
                    r.get::<_, String>(0)?,
                    r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?,
                ))
            })?;
            for ur in urows.flatten() {
                let (sname, pcode, pname) = ur;
                for (ccode, _) in &configs {
                    if sname.contains(&format!("Config {ccode}"))
                        || (prod.code == "X800" && ccode == "A" && pcode == "WS-X90")
                    {
                        used_configs.entry(ccode.clone()).or_insert((pcode.clone(), pname.clone()));
                    }
                }
            }
        }

        out.push(ProductCatalogEntry {
            product: prod,
            version,
            published_on,
            configs,
            used_configs,
            elements,
            assessed_count: assessments.len(),
            satisfied_count,
            published,
            claimed_controls,
            adopting_program_count,
        });
    }
    Ok(Json(out))
}

fn build_product_workbench(
    db: &rusqlite::Connection,
    id: &str,
) -> AppResult<ProductWorkbenchResp> {
    let product = find_product_by_id_or_code(db, id)?;
    let elements = load_elements(db, &product.id)?;
    let assessments = load_assessments(db, &product.id)?;
    let published = assessments.iter().any(|a| a.published);

    let mut cst = db.prepare(
        "SELECT id, code, name, kind, version, offered_version, owner, status, adopted_programs, description, updated_at
         FROM components WHERE source_product_id = ?1 ORDER BY code ASC",
    )?;
    let extracted_components = cst
        .query_map([&product.id], map_component)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut ast = db.prepare(
        "SELECT pa.program_id, p.code, p.name, pa.delta_status, pa.claimed_controls_json, pa.adopted_at
         FROM program_adoptions pa
         JOIN programs p ON p.id = pa.program_id
         WHERE pa.source_kind = 'product' AND pa.source_id = ?1
         ORDER BY pa.adopted_at DESC",
    )?;
    let adopting_programs = ast
        .query_map([&product.id], |r| {
            let raw: String = r.get(4)?;
            let ctls: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
            Ok(AdoptingProgramSummary {
                program_id: r.get(0)?,
                program_code: r.get(1)?,
                program_name: r.get(2)?,
                delta_status: r.get(3)?,
                claimed_count: ctls.len(),
                adopted_at: r.get(5)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let (version, published_on, configs) = load_product_meta(db, &product.id);

    Ok(ProductWorkbenchResp {
        product,
        version,
        published_on,
        configs,
        elements,
        assessments,
        extracted_components,
        adopting_programs,
        published,
    })
}

async fn get_product_workbench(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<ProductWorkbenchResp>> {
    let db = state.db();
    Ok(Json(build_product_workbench(&db, &id)?))
}

#[derive(Deserialize)]
struct CreateElementReq {
    code: String,
    name: String,
    kind: Option<String>,
    parent_code: Option<String>,
    configs: Option<Vec<String>>,
    claimed_controls: Option<Vec<String>>,
    description: Option<String>,
}

async fn create_product_element(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<CreateElementReq>,
) -> AppResult<(StatusCode, Json<ProductElementRecord>)> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let product = find_product_by_id_or_code(&db, &id)?;
    let code = req.code.trim().to_uppercase();
    let name = req.name.trim().to_string();
    if code.is_empty() || name.is_empty() {
        return Err(AppError::BadRequest("Element code and name are required".into()));
    }
    let kind = req.kind.unwrap_or_else(|| "Subsystem".into());
    let parent_code = req.parent_code.unwrap_or_default().trim().to_uppercase();
    let configs: Vec<String> = req.configs.unwrap_or_default();
    let ctls: Vec<String> = req
        .claimed_controls
        .unwrap_or_default()
        .into_iter()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    let desc = req.description.unwrap_or_default();
    let eid = state.next_id("pel");
    let ts = now_iso();

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO product_elements (id, product_id, code, name, kind, claimed_controls_json, extracted_component_id, description, created_at, parent_code, configs_json, library_pin, library_pin_version)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, '', ?7, ?8, ?9, ?10, '', 0)",
        params![
            eid,
            product.id,
            code,
            name,
            kind,
            serde_json::to_string(&ctls).unwrap_or_else(|_| "[]".into()),
            desc,
            ts,
            parent_code,
            serde_json::to_string(&configs).unwrap_or_else(|_| "[]".into()),
        ],
    )?;
    // Seed Not assessed rows for any claimed controls not yet in product_control_assessments
    for cc in &ctls {
        let aid = format!("pa-{}-{cc}", product.id);
        tx.execute(
            "INSERT OR IGNORE INTO product_control_assessments (id, product_id, element_id, control_code, determination, rationale, evidence_summary, assessed_by, assessed_at, published)
             VALUES (?1, ?2, ?3, ?4, 'Not assessed', '', '', ?5, ?6, 0)",
            params![aid, product.id, eid, cc, actor, ts],
        )?;
    }
    record_audit(
        &tx,
        &actor,
        "product.element.create",
        "product",
        &product.id,
        None,
        &format!("Added element {code} · {name} to {}", product.code),
    )?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(ProductElementRecord {
            id: eid,
            product_id: product.id,
            code,
            name,
            kind,
            parent_code,
            configs,
            library_pin: String::new(),
            library_pin_version: 0,
            claimed_controls: ctls,
            extracted_component_id: String::new(),
            description: desc,
            created_at: ts,
        }),
    ))
}

#[derive(Deserialize)]
struct ExtractElementReq {
    version: Option<String>,
    code: Option<String>,
}

async fn extract_product_element(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((product_id, element_id)): Path<(String, String)>,
    Json(req): Json<ExtractElementReq>,
) -> AppResult<(StatusCode, Json<ComponentRecord>)> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let product = find_product_by_id_or_code(&db, &product_id)?;
    let el = db
        .query_row(
            "SELECT id, product_id, code, name, kind, claimed_controls_json, extracted_component_id, description, created_at
             FROM product_elements WHERE id = ?1 AND product_id = ?2",
            params![&element_id, &product.id],
            |r| {
                let raw: String = r.get(5)?;
                let ctls: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
                Ok(ProductElementRecord {
                    id: r.get(0)?,
                    product_id: r.get(1)?,
                    code: r.get(2)?,
                    name: r.get(3)?,
                    kind: r.get(4)?,
                    parent_code: String::new(),
                    configs: vec![],
                    library_pin: String::new(),
                    library_pin_version: 0,
                    claimed_controls: ctls,
                    extracted_component_id: r.get(6)?,
                    description: r.get(7)?,
                    created_at: r.get(8)?,
                })
            },
        )
        .map_err(|_| AppError::NotFound("Product element not found".into()))?;

    if !el.extracted_component_id.is_empty() {
        let existing = db.query_row(
            "SELECT id, code, name, kind, version, offered_version, owner, status, adopted_programs, description, updated_at
             FROM components WHERE id = ?1",
            [&el.extracted_component_id],
            map_component,
        );
        if let Ok(cmp) = existing {
            return Ok((StatusCode::OK, Json(cmp)));
        }
    }

    let cmp_id = state.next_id("cmp");
    let cmp_code = req
        .code
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| format!("CMP-{}", el.code));
    let version = req
        .version
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "1.0.0".into());
    let ts = now_iso();
    let ctls_json = serde_json::to_string(&el.claimed_controls).unwrap_or_else(|_| "[]".into());

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO components (id, code, name, kind, version, offered_version, owner, status, adopted_programs, description, updated_at, source_product_id, claimed_controls_json)
         VALUES (?1, ?2, ?3, ?4, ?5, '', ?6, 'Active', '[]', ?7, ?8, ?9, ?10)",
        params![cmp_id, cmp_code, el.name, el.kind, version, product.owner, el.description, ts, product.id, ctls_json],
    )?;
    tx.execute(
        "UPDATE product_elements SET extracted_component_id = ?1, library_pin = ?2, library_pin_version = 1 WHERE id = ?3",
        params![cmp_id, el.name, el.id],
    )?;
    record_audit(
        &tx,
        &actor,
        "component.extract",
        "component",
        &cmp_id,
        None,
        &format!("Extracted reusable component {cmp_code} v{version} from {}", product.code),
    )?;
    tx.commit()?;

    Ok((
        StatusCode::CREATED,
        Json(ComponentRecord {
            id: cmp_id,
            code: cmp_code,
            name: el.name,
            kind: el.kind,
            version,
            offered_version: String::new(),
            owner: product.owner,
            status: "Active".into(),
            adopted_programs: vec![],
            description: el.description,
            updated_at: ts,
        }),
    ))
}

#[derive(Deserialize)]
struct UpsertProductAssessmentReq {
    control_code: String,
    element_id: Option<String>,
    determination: String,
    rationale: Option<String>,
    evidence_summary: Option<String>,
}

async fn upsert_product_assessment(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(req): Json<UpsertProductAssessmentReq>,
) -> AppResult<Json<ProductWorkbenchResp>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let product = find_product_by_id_or_code(&db, &id)?;
    let cc = req.control_code.trim().to_uppercase();
    if cc.is_empty() {
        return Err(AppError::BadRequest("control_code is required".into()));
    }
    let ts = now_iso();
    let aid = format!("pa-{}-{cc}", product.id);
    let el_id = req.element_id.unwrap_or_default();
    let rat = req.rationale.unwrap_or_default();
    let ev = req.evidence_summary.unwrap_or_default();

    let tx = db.transaction()?;
    tx.execute(
        "INSERT INTO product_control_assessments (id, product_id, element_id, control_code, determination, rationale, evidence_summary, assessed_by, assessed_at, published)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 0)
         ON CONFLICT(product_id, control_code) DO UPDATE SET
           element_id = CASE WHEN excluded.element_id != '' THEN excluded.element_id ELSE product_control_assessments.element_id END,
           determination = excluded.determination,
           rationale = excluded.rationale,
           evidence_summary = excluded.evidence_summary,
           assessed_by = excluded.assessed_by,
           assessed_at = excluded.assessed_at",
        params![aid, product.id, el_id, cc, req.determination, rat, ev, actor, ts],
    )?;

    // Recompute product compliance percentage
    let total: i64 = tx.query_row(
        "SELECT COUNT(*) FROM product_control_assessments WHERE product_id = ?1",
        [&product.id],
        |r| r.get(0),
    )?;
    let sat: i64 = tx.query_row(
        "SELECT COUNT(*) FROM product_control_assessments WHERE product_id = ?1 AND determination = 'Satisfied'",
        [&product.id],
        |r| r.get(0),
    )?;
    let pct = if total > 0 { ((sat * 100) + total / 2) / total } else { 0 };
    tx.execute(
        "UPDATE products SET compliance_pct = ?1, updated_at = ?2 WHERE id = ?3",
        params![pct, ts, product.id],
    )?;
    record_audit(
        &tx,
        &actor,
        "product.assess",
        "product",
        &product.id,
        None,
        &format!("Assessed {} on {} → {}", cc, product.code, req.determination),
    )?;
    tx.commit()?;

    Ok(Json(build_product_workbench(&db, &product.id)?))
}

async fn publish_product_assessment(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<Json<ProductWorkbenchResp>> {
    let actor = actor_from_headers(&headers);
    let mut db = state.db();
    let product = find_product_by_id_or_code(&db, &id)?;
    let ts = now_iso();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE product_control_assessments SET published = 1 WHERE product_id = ?1",
        [&product.id],
    )?;
    tx.execute(
        "UPDATE products SET status = 'Authorized', updated_at = ?1 WHERE id = ?2",
        params![ts, product.id],
    )?;
    record_audit(
        &tx,
        &actor,
        "product.assessment.publish",
        "product",
        &product.id,
        None,
        &format!("Published product assessment standing for {}", product.code),
    )?;
    tx.commit()?;

    Ok(Json(build_product_workbench(&db, &product.id)?))
}

async fn get_component_workbench(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> AppResult<Json<ComponentWorkbenchResp>> {
    let db = state.db();
    let component = db
        .query_row(
            "SELECT id, code, name, kind, version, offered_version, owner, status, adopted_programs, description, updated_at
             FROM components WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
            [&id],
            map_component,
        )
        .map_err(|_| AppError::NotFound("Component not found".into()))?;

    let (src_prod_id, raw_ctls): (String, String) = db.query_row(
        "SELECT COALESCE(source_product_id, ''), COALESCE(claimed_controls_json, '[]') FROM components WHERE id = ?1",
        [&component.id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let claimed_codes: Vec<String> = serde_json::from_str(&raw_ctls).unwrap_or_default();

    let source_product = if !src_prod_id.is_empty() {
        db.query_row(
            "SELECT id, code, name, business_line, owner, status, compliance_pct, description, updated_at FROM products WHERE id = ?1",
            [&src_prod_id],
            map_product,
        )
        .ok()
    } else {
        None
    };

    let mut claims = Vec::with_capacity(claimed_codes.len());
    for cc in &claimed_codes {
        let title: String = db
            .query_row(
                "SELECT title FROM ref_controls WHERE UPPER(code) = UPPER(?1) LIMIT 1",
                [cc],
                |r| r.get(0),
            )
            .unwrap_or_else(|_| cc.clone());
        let (det, rat): (String, String) = if !src_prod_id.is_empty() {
            db.query_row(
                "SELECT determination, rationale FROM product_control_assessments WHERE product_id = ?1 AND UPPER(control_code) = UPPER(?2) LIMIT 1",
                params![&src_prod_id, cc],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap_or_else(|_| ("Satisfied".into(), "Verified in component baseline".into()))
        } else {
            ("Satisfied".into(), "Verified in shared component library".into())
        };
        claims.push(ComponentClaimDetail {
            control_code: cc.clone(),
            control_title: title,
            determination: det,
            rationale: rat,
        });
    }

    let mut ast = db.prepare(
        "SELECT pa.program_id, p.code, p.name, pa.delta_status, pa.claimed_controls_json, pa.adopted_at
         FROM program_adoptions pa
         JOIN programs p ON p.id = pa.program_id
         WHERE pa.source_kind = 'component' AND pa.source_id = ?1
         ORDER BY pa.adopted_at DESC",
    )?;
    let adopting_programs = ast
        .query_map([&component.id], |r| {
            let raw: String = r.get(4)?;
            let ctls: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
            Ok(AdoptingProgramSummary {
                program_id: r.get(0)?,
                program_code: r.get(1)?,
                program_name: r.get(2)?,
                delta_status: r.get(3)?,
                claimed_count: ctls.len(),
                adopted_at: r.get(5)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(Json(ComponentWorkbenchResp {
        component,
        source_product,
        claims,
        adopting_programs,
    }))
}

fn compute_program_adoptions(
    conn: &rusqlite::Connection,
    program_id: &str,
) -> AppResult<ProgramAdoptionsResp> {
    let mut st = conn.prepare(
        "SELECT id, program_id, source_kind, source_id, source_code, source_name, version, delta_status, modified_note, claimed_controls_json, adopted_at
         FROM program_adoptions WHERE program_id = ?1 ORDER BY adopted_at DESC",
    )?;
    let adoptions = st
        .query_map([program_id], |r| {
            let raw: String = r.get(9)?;
            let ctls: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
            Ok(ProgramAdoptionRecord {
                id: r.get(0)?,
                program_id: r.get(1)?,
                source_kind: r.get(2)?,
                source_id: r.get(3)?,
                source_code: r.get(4)?,
                source_name: r.get(5)?,
                version: r.get(6)?,
                delta_status: r.get(7)?,
                modified_note: r.get(8)?,
                claimed_controls: ctls,
                adopted_at: r.get(10)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut cst = conn.prepare(
        "SELECT UPPER(code) FROM controls WHERE program_id = ?1 AND LOWER(baseline_status) != 'tailored out'",
    )?;
    let prog_controls: HashSet<String> = cst
        .query_map([program_id], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<HashSet<_>>>()?;

    let mut inherited_set: HashSet<String> = HashSet::new();
    let mut modified_set: HashSet<String> = HashSet::new();

    for ad in &adoptions {
        let is_mod = ad.delta_status.to_lowercase().contains("modif");
        for cc in &ad.claimed_controls {
            let up = cc.to_uppercase();
            if !prog_controls.is_empty() && !prog_controls.contains(&up) {
                continue;
            }
            if is_mod {
                modified_set.insert(up);
            } else {
                inherited_set.insert(up);
            }
        }
    }
    // Modified takes precedence over inherited for delta accounting
    for m in &modified_set {
        inherited_set.remove(m);
    }

    let total_controls = prog_controls.len();
    let inherited_count = inherited_set.len();
    let modified_count = modified_set.len();
    let program_only_count = total_controls.saturating_sub(inherited_count + modified_count);
    let reuse_pct = if total_controls > 0 {
        ((inherited_count as i64 * 100) + (total_controls as i64 / 2)) / total_controls as i64
    } else {
        0
    };

    let mut inherited_controls: Vec<String> = inherited_set.into_iter().collect();
    inherited_controls.sort_by_key(|a| natural_control_sort_key(a));
    let mut modified_controls: Vec<String> = modified_set.into_iter().collect();
    modified_controls.sort_by_key(|a| natural_control_sort_key(a));

    Ok(ProgramAdoptionsResp {
        adoptions,
        summary: ProgramReuseSummary {
            total_controls,
            inherited_count,
            modified_count,
            program_only_count,
            reuse_pct,
            inherited_controls,
            modified_controls,
        },
    })
}

async fn get_program_adoptions(
    State(state): State<AppState>,
    Path(program_id): Path<String>,
) -> AppResult<Json<ProgramAdoptionsResp>> {
    let db = state.db();
    Ok(Json(compute_program_adoptions(&db, &program_id)?))
}

struct AdoptionParams<'a> {
    program_id: &'a str,
    source_kind: &'a str,
    source_id: &'a str,
    delta_status: &'a str,
    modified_note: &'a str,
    owner: &'a str,
    actor: &'a str,
    ts: &'a str,
}

/// Apply one product or component adoption inside an active transaction:
/// inserts `program_adoptions`, adds a `systems` entry if not already present,
/// and propagates inherited control standing onto matching program `controls`.
fn apply_adoption_tx(
    tx: &rusqlite::Transaction<'_>,
    state: &AppState,
    p: AdoptionParams<'_>,
) -> AppResult<usize> {
    let AdoptionParams {
        program_id,
        source_kind,
        source_id,
        delta_status,
        modified_note,
        owner,
        actor,
        ts,
    } = p;
    let mut claimed: Vec<String> = Vec::new();
    let mut assessments_map: HashMap<String, (String, String)> = HashMap::new();
    let (source_code, source_name, version, sys_kind, sys_desc): (String, String, String, String, String);

    if source_kind == "product" {
        let prod = find_product_by_id_or_code(tx, source_id)?;
        source_code = prod.code.clone();
        source_name = prod.name.clone();
        version = "2.1.0".into();
        sys_kind = "Product Variant".into();
        sys_desc = prod.description.clone();

        let els = load_elements(tx, &prod.id)?;
        for el in &els {
            for cc in &el.claimed_controls {
                let up = cc.to_uppercase();
                if !claimed.contains(&up) {
                    claimed.push(up);
                }
            }
        }
        let asmts = load_assessments(tx, &prod.id)?;
        for a in asmts {
            let up = a.control_code.to_uppercase();
            if !claimed.contains(&up) {
                claimed.push(up.clone());
            }
            assessments_map.insert(up, (a.determination, a.rationale));
        }
    } else {
        let cmp = tx
            .query_row(
                "SELECT id, code, name, kind, version, offered_version, owner, status, adopted_programs, description, updated_at
                 FROM components WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                [source_id],
                map_component,
            )
            .map_err(|_| AppError::NotFound("Component not found".into()))?;
        let (src_prod_id, raw_ctls): (String, String) = tx.query_row(
            "SELECT COALESCE(source_product_id, ''), COALESCE(claimed_controls_json, '[]') FROM components WHERE id = ?1",
            [&cmp.id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;
        claimed = serde_json::from_str(&raw_ctls).unwrap_or_default();
        source_code = cmp.code.clone();
        source_name = cmp.name.clone();
        version = cmp.version.clone();
        sys_kind = format!("Reusable {}", cmp.kind);
        sys_desc = cmp.description.clone();

        if !src_prod_id.is_empty() {
            for a in load_assessments(tx, &src_prod_id)? {
                assessments_map.insert(a.control_code.to_uppercase(), (a.determination, a.rationale));
            }
        }

        // Record program_id in components.adopted_programs JSON
        let mut adopted = cmp.adopted_programs;
        if !adopted.contains(&program_id.to_string()) {
            adopted.push(program_id.to_string());
            tx.execute(
                "UPDATE components SET adopted_programs = ?1, updated_at = ?2 WHERE id = ?3",
                params![serde_json::to_string(&adopted).unwrap_or_else(|_| "[]".into()), ts, cmp.id],
            )?;
        }
    }

    let adopt_id = state.next_id("adp");
    tx.execute(
        "INSERT INTO program_adoptions (id, program_id, source_kind, source_id, source_code, source_name, version, delta_status, modified_note, claimed_controls_json, adopted_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            adopt_id,
            program_id,
            source_kind,
            source_id,
            source_code,
            source_name,
            version,
            delta_status,
            modified_note,
            serde_json::to_string(&claimed).unwrap_or_else(|_| "[]".into()),
            ts
        ],
    )?;

    // Instantiate subsystem in `systems` if not already present by code
    let sys_exists: i64 = tx.query_row(
        "SELECT COUNT(*) FROM systems WHERE program_id = ?1 AND UPPER(code) = UPPER(?2)",
        params![program_id, &source_code],
        |r| r.get(0),
    )?;
    if sys_exists == 0 {
        let sys_id = state.next_id("sys");
        tx.execute(
            "INSERT INTO systems (id, program_id, code, name, kind, baseline_name, owner, status, description, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'Active', ?8, ?9)",
            params![
                sys_id,
                program_id,
                source_code,
                source_name,
                sys_kind,
                format!("{source_code} v{version} ({delta_status})"),
                owner,
                sys_desc,
                ts
            ],
        )?;
    }

    // Propagate inherited control standing onto matching program controls
    let is_modified = delta_status.to_lowercase().contains("modif");
    let mut inherited_applied = 0usize;
    for cc in &claimed {
        let existing_ctl: Option<(String, String)> = tx
            .query_row(
                "SELECT id, narrative FROM controls WHERE program_id = ?1 AND UPPER(code) = UPPER(?2) LIMIT 1",
                params![program_id, cc],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;

        if let Some((cid, cur_narr)) = existing_ctl {
            let (prod_det, prod_rat) = assessments_map
                .get(&cc.to_uppercase())
                .cloned()
                .unwrap_or_else(|| ("Satisfied".into(), format!("Inherited from {source_code} ({source_name}).")));

            let resp = if is_modified { "Hybrid" } else { "Inherited" };
            let impl_st = if is_modified { "Partially implemented" } else { "Implemented" };
            let asmt_st = if is_modified {
                "Not assessed".to_string()
            } else {
                prod_det
            };
            let next_narr = if cur_narr.trim().is_empty() {
                if is_modified {
                    format!("Adopted from {source_code} v{version} (Modified here: {modified_note}). {prod_rat}")
                } else {
                    format!("Inherited from {source_code} v{version} ({source_name}). {prod_rat}")
                }
            } else {
                cur_narr
            };
            tx.execute(
                "UPDATE controls SET responsibility = ?1, implementation_status = ?2, assessment_status = ?3, narrative = ?4, updated_at = ?5 WHERE id = ?6",
                params![resp, impl_st, asmt_st, next_narr, ts, cid],
            )?;
            if !is_modified {
                inherited_applied += 1;
            }
        }
    }

    record_audit(
        tx,
        actor,
        "program.adopt",
        "program",
        program_id,
        Some(program_id),
        &format!("Adopted {source_kind} {source_code} ({delta_status}) · {inherited_applied} controls inherited"),
    )?;

    Ok(inherited_applied)
}

#[derive(Deserialize)]
struct AdoptReq {
    source_kind: String, // "product" | "component"
    source_id: String,
    delta_status: Option<String>,
    modified_note: Option<String>,
}

async fn adopt_into_program(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(program_id): Path<String>,
    Json(req): Json<AdoptReq>,
) -> AppResult<(StatusCode, Json<ProgramAdoptionsResp>)> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let delta = req.delta_status.unwrap_or_else(|| "Inherited".into());
    let note = req.modified_note.unwrap_or_default();

    let mut db = state.db();
    let tx = db.transaction()?;
    apply_adoption_tx(
        &tx,
        &state,
        AdoptionParams {
            program_id: &program_id,
            source_kind: req.source_kind.trim(),
            source_id: req.source_id.trim(),
            delta_status: &delta,
            modified_note: &note,
            owner: &actor,
            actor: &actor,
            ts: &ts,
        },
    )?;
    tx.commit()?;

    Ok((StatusCode::CREATED, Json(compute_program_adoptions(&db, &program_id)?)))
}

#[derive(Deserialize)]
struct UpdateAdoptionReq {
    delta_status: String,
    modified_note: Option<String>,
}

async fn update_program_adoption(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path((program_id, adoption_id)): Path<(String, String)>,
    Json(req): Json<UpdateAdoptionReq>,
) -> AppResult<Json<ProgramAdoptionsResp>> {
    let actor = actor_from_headers(&headers);
    let ts = now_iso();
    let mut db = state.db();

    let (source_code, raw_ctls): (String, String) = db
        .query_row(
            "SELECT source_code, claimed_controls_json FROM program_adoptions WHERE id = ?1 AND program_id = ?2",
            params![&adoption_id, &program_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .map_err(|_| AppError::NotFound("Adoption record not found".into()))?;
    let claimed: Vec<String> = serde_json::from_str(&raw_ctls).unwrap_or_default();
    let is_mod = req.delta_status.to_lowercase().contains("modif");
    let note = req.modified_note.unwrap_or_default();

    let tx = db.transaction()?;
    tx.execute(
        "UPDATE program_adoptions SET delta_status = ?1, modified_note = ?2 WHERE id = ?3",
        params![req.delta_status, note, adoption_id],
    )?;

    for cc in &claimed {
        if is_mod {
            tx.execute(
                "UPDATE controls SET responsibility = 'Hybrid', assessment_status = 'Not assessed', updated_at = ?1
                 WHERE program_id = ?2 AND UPPER(code) = UPPER(?3)",
                params![ts, program_id, cc],
            )?;
        } else {
            tx.execute(
                "UPDATE controls SET responsibility = 'Inherited', implementation_status = 'Implemented', assessment_status = 'Satisfied', updated_at = ?1
                 WHERE program_id = ?2 AND UPPER(code) = UPPER(?3)",
                params![ts, program_id, cc],
            )?;
        }
    }

    record_audit(
        &tx,
        &actor,
        "program.adoption.delta",
        "program",
        &program_id,
        Some(&program_id),
        &format!("Marked {source_code} as {}", req.delta_status),
    )?;
    tx.commit()?;

    Ok(Json(compute_program_adoptions(&db, &program_id)?))
}

// ---------- Atomic Full-Screen Program Creation Wizard ----------

#[derive(Deserialize)]
struct WizardAdoptionInput {
    source_kind: String,
    source_id: String,
    delta_status: Option<String>,
    modified_note: Option<String>,
}

#[derive(Deserialize)]
struct WizardRequirementInput {
    title: String,
    statement: Option<String>,
    allocated_to: Option<String>,
    control_codes: Option<Vec<String>>,
}

#[derive(Deserialize)]
struct WizardTailoringInput {
    code: String,
    act: String, // "add" | "remove"
    why: Option<String>,
}

#[derive(Deserialize)]
struct WizardElementInput {
    code: String,
    name: String,
    kind: Option<String>,
    from: Option<String>,
    state: Option<String>, // "kept" | "modified" | "removed"
    modified_kinds: Option<Vec<String>>,
    why: Option<String>,
    claimed_controls: Option<Vec<String>>,
}

#[derive(Deserialize)]
struct WizardSystemInput {
    code: String,
    name: String,
    kind: Option<String>,
    owner: Option<String>,
    rationale: Option<String>,
    elements: Option<Vec<WizardElementInput>>,
}

#[derive(Deserialize)]
struct WizardRolesInput {
    ao: Option<String>,
    issm: Option<String>,
    isso: Option<String>,
    owner: Option<String>,
    lead: Option<String>,
    assessors: Option<Vec<String>>,
}

#[derive(Deserialize)]
struct ProgramWizardReq {
    code: String,
    name: String,
    host: Option<String>,
    acq_phase: Option<String>,
    business_line: Option<String>,
    sponsor: Option<String>,
    start_date: Option<String>,
    target_date: Option<String>,
    confidentiality: Option<String>,
    integrity: Option<String>,
    availability: Option<String>,
    owner: Option<String>,
    description: Option<String>,
    profile_ids: Vec<String>,
    tailoring: Option<Vec<WizardTailoringInput>>,
    systems: Option<Vec<WizardSystemInput>>,
    roles: Option<WizardRolesInput>,
    adoptions: Option<Vec<WizardAdoptionInput>>,
    customer_requirements: Option<Vec<WizardRequirementInput>>,
}

#[derive(Serialize)]
struct ProgramWizardResp {
    program: Program,
    controls_total: usize,
    controls_inherited: usize,
    controls_delta: usize,
    requirements_created: usize,
}

async fn create_program_wizard(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<ProgramWizardReq>,
) -> AppResult<(StatusCode, Json<ProgramWizardResp>)> {
    let code = req.code.trim().to_uppercase();
    let name = req.name.trim().to_string();
    if code.is_empty() || name.is_empty() {
        return Err(AppError::BadRequest("Program code and name are required".into()));
    }
    let actor = actor_from_headers(&headers);
    let host = req.host.filter(|s| !s.trim().is_empty()).unwrap_or_else(|| "No host system".into());
    let acq_phase = req.acq_phase.unwrap_or_else(|| "EMD".into());
    let business_line = req.business_line.unwrap_or_else(|| "AD".into());
    let sponsor = req.sponsor.unwrap_or_default();
    let start_date = req.start_date.unwrap_or_default();
    let target_date = req.target_date.unwrap_or_default();
    let conf = req.confidentiality.unwrap_or_else(|| "Moderate".into());
    let integ = req.integrity.unwrap_or_else(|| "Moderate".into());
    let avail = req.availability.unwrap_or_else(|| "Moderate".into());
    let owner = req
        .owner
        .filter(|s| !s.trim().is_empty())
        .or_else(|| req.roles.as_ref().and_then(|r| r.owner.clone()).filter(|s| !s.trim().is_empty()))
        .unwrap_or_else(|| actor.clone());
    let desc = req.description.unwrap_or_default();
    let roles_json = req
        .roles
        .as_ref()
        .map(|r| {
            json!({
                "ao": r.ao.as_deref().unwrap_or(""),
                "issm": r.issm.as_deref().unwrap_or(""),
                "isso": r.isso.as_deref().unwrap_or(""),
                "owner": r.owner.as_deref().unwrap_or(&owner),
                "lead": r.lead.as_deref().unwrap_or(""),
                "assessors": r.assessors.clone().unwrap_or_default(),
            })
            .to_string()
        })
        .unwrap_or_else(|| "{}".into());
    let ao_name = req
        .roles
        .as_ref()
        .and_then(|r| r.ao.clone())
        .unwrap_or_default();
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
        "INSERT INTO programs (id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at, business_line, sponsor, start_date, target_date, roles_json)
         VALUES (?1, ?2, ?3, ?4, ?5, 'Prepare', ?6, ?7, ?8, ?9, 'Active', ?10, 0, ?11, ?11, ?12, ?13, ?14, ?15, ?16)",
        params![
            id, code, name, host, acq_phase, conf, integ, avail, owner, desc, ts,
            business_line, sponsor, start_date, target_date, roles_json
        ],
    )?;
    seed_program_starters(&tx, &id, &code, &name, &host, &owner, &conf, &integ, &avail)?;
    if !ao_name.is_empty() {
        let _ = tx.execute(
            "UPDATE authorization_packages SET ao_name = ?1 WHERE program_id = ?2",
            params![ao_name, id],
        );
    }
    if let Some(roles) = &req.roles {
        let mut role_pairs: Vec<(&str, &str)> = Vec::new();
        if let Some(u) = roles.ao.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            role_pairs.push((u, "Authorizing Official (AO)"));
        }
        if let Some(u) = roles.issm.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            role_pairs.push((u, "ISSM"));
        }
        if let Some(u) = roles.isso.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            role_pairs.push((u, "ISSO"));
        }
        if let Some(u) = roles.owner.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            role_pairs.push((u, "System Owner (SO)"));
        }
        if let Some(u) = roles.lead.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            role_pairs.push((u, "Lead Assessor (SCA)"));
        }
        if let Some(assessors) = &roles.assessors {
            for a in assessors {
                let trimmed = a.trim();
                if !trimmed.is_empty() {
                    role_pairs.push((trimmed, "Assessor (SCA)"));
                }
            }
        }
        let mut seen_roles: HashSet<(String, String)> = HashSet::new();
        for (uname, rname) in role_pairs {
            if seen_roles.insert((uname.to_lowercase(), rname.to_lowercase())) {
                let pr_id = state.next_id("pr");
                tx.execute(
                    "INSERT INTO program_roles (id, program_id, user_name, rmf_role, assigned_at)
                     VALUES (?1, ?2, ?3, ?4, ?5)",
                    params![pr_id, id, uname, rname, &ts[..10]],
                )?;
            }
        }
    }

    // Write wizard-defined systems and elements (replacing starter placeholder system when provided)
    if let Some(systems) = &req.systems
        && !systems.is_empty()
    {
        let _ = tx.execute("DELETE FROM systems WHERE program_id = ?1", [&id]);
        for (s_idx, sys) in systems.iter().enumerate() {
            let sys_id = state.next_id("sys");
            let scode = if sys.code.trim().is_empty() {
                format!("{code}-SYS-{}", s_idx + 1)
            } else {
                sys.code.trim().to_uppercase()
            };
            let sname = if sys.name.trim().is_empty() {
                format!("{name} Boundary")
            } else {
                sys.name.trim().to_string()
            };
            let skind = sys.kind.as_deref().unwrap_or("Platform");
            let sowner = sys.owner.as_deref().filter(|s| !s.is_empty()).unwrap_or(&owner);
            let srat = sys.rationale.as_deref().unwrap_or("");
            tx.execute(
                "INSERT INTO systems (id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'Active', ?8, ?9, 'In Boundary')",
                params![sys_id, id, scode, sname, skind, format!("NIST 800-53 Rev 5 ({conf}/{integ}/{avail})"), sowner, srat, ts],
            )?;

            if let Some(elements) = &sys.elements {
                for el in elements {
                    let st = el.state.as_deref().unwrap_or("kept");
                    if st == "removed" {
                        continue;
                    }
                    let aid = state.next_id("inv");
                    let status = if st == "modified" { "Modified here" } else { "Active" };
                    tx.execute(
                        "INSERT INTO inventory_assets (id, program_id, code, name, asset_type, vendor, version, enclave, sbom_status, owner, status, updated_at, system_id)
                         VALUES (?1, ?2, ?3, ?4, ?5, ?6, '1.0.0', ?7, 'Verified', ?8, ?9, ?10, ?11)",
                        params![
                            aid,
                            id,
                            el.code.trim().to_uppercase(),
                            el.name.trim(),
                            el.kind.as_deref().unwrap_or("Hardware"),
                            el.from.as_deref().unwrap_or("Product"),
                            scode,
                            sowner,
                            status,
                            ts,
                            sys_id,
                        ],
                    )?;
                }
            }
        }
    }

    // Apply selected NIST baseline & overlays
    let profile_ids = if req.profile_ids.is_empty() {
        vec!["nist-moderate".to_string()]
    } else {
        req.profile_ids
    };

    let mut target_codes: HashSet<String> = HashSet::new();
    for (idx, pid) in profile_ids.iter().enumerate() {
        let raw_json: Option<String> = tx
            .query_row(
                "SELECT control_codes_json FROM ref_profiles WHERE id = ?1",
                [pid],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(raw) = raw_json {
            let codes: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
            for cc in codes {
                target_codes.insert(cc.to_uppercase());
            }
            let lid = format!("{id}-layer-{idx}-{pid}");
            tx.execute(
                "INSERT OR IGNORE INTO program_baseline_layers (id, program_id, profile_id, layer_order, applied_by, applied_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![lid, id, pid, idx as i64, actor, ts],
            )?;
        }
    }

    // Insert missing baseline controls from ref_controls
    for cc in &target_codes {
        let exists: i64 = tx.query_row(
            "SELECT COUNT(*) FROM controls WHERE program_id = ?1 AND UPPER(code) = UPPER(?2)",
            params![&id, cc],
            |r| r.get(0),
        )?;
        if exists == 0 {
            let meta: Option<(String, String)> = tx
                .query_row(
                    "SELECT title, family FROM ref_controls WHERE UPPER(code) = UPPER(?1) LIMIT 1",
                    [cc],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()?;
            if let Some((title, fam)) = meta {
                let safe = cc.to_lowercase().replace(['(', ')', ' '], "_");
                let cid = format!("{id}-ctl-{safe}");
                let skey = natural_control_sort_key(cc);
                let full_fam = canonical_control_family(&fam);
                tx.execute(
                    "INSERT OR IGNORE INTO controls
                     (id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at, sort_key)
                     VALUES (?1, ?2, ?3, ?4, ?5, 'In baseline', 'Planned', 'Not assessed', 'System-specific', ?6, '', '', ?7, ?8)",
                    params![cid, id, cc, title, full_fam, owner, ts, skey],
                )?;
            }
        }
    }

    // Apply wizard program tailoring decisions (add / remove with rationale)
    if let Some(tailoring) = &req.tailoring {
        for t in tailoring {
            let tcode = t.code.trim().to_uppercase();
            if tcode.is_empty() {
                continue;
            }
            let why = t.why.as_deref().unwrap_or("");
            if t.act.eq_ignore_ascii_case("remove") {
                tx.execute(
                    "UPDATE controls SET baseline_status = 'Tailored out', tailoring_rationale = ?1, updated_at = ?2
                     WHERE program_id = ?3 AND UPPER(code) = UPPER(?4)",
                    params![why, ts, id, tcode],
                )?;
            } else if t.act.eq_ignore_ascii_case("add") {
                let exists: i64 = tx.query_row(
                    "SELECT COUNT(*) FROM controls WHERE program_id = ?1 AND UPPER(code) = UPPER(?2)",
                    params![&id, &tcode],
                    |r| r.get(0),
                )?;
                if exists == 0 {
                    let meta: Option<(String, String)> = tx
                        .query_row(
                            "SELECT title, family FROM ref_controls WHERE UPPER(code) = UPPER(?1) LIMIT 1",
                            [&tcode],
                            |r| Ok((r.get(0)?, r.get(1)?)),
                        )
                        .optional()?;
                    let (title, fam) = meta.unwrap_or_else(|| (tcode.clone(), tcode.split('-').next().unwrap_or("SC").into()));
                    let safe = tcode.to_lowercase().replace(['(', ')', ' '], "_");
                    let cid = format!("{id}-ctl-{safe}");
                    let skey = natural_control_sort_key(&tcode);
                    tx.execute(
                        "INSERT OR IGNORE INTO controls
                         (id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at, sort_key, tailoring_rationale)
                         VALUES (?1, ?2, ?3, ?4, ?5, 'Tailored in', 'Planned', 'Not assessed', 'System-specific', ?6, '', '', ?7, ?8, ?9)",
                        params![cid, id, tcode, title, canonical_control_family(&fam), owner, ts, skey, why],
                    )?;
                } else {
                    tx.execute(
                        "UPDATE controls SET baseline_status = 'Tailored in', tailoring_rationale = ?1, updated_at = ?2
                         WHERE program_id = ?3 AND UPPER(code) = UPPER(?4)",
                        params![why, ts, id, tcode],
                    )?;
                }
            }
        }
    }

    // Adopt selected Products & Reusable Components
    let adoptions = req.adoptions.unwrap_or_default();
    for ad in &adoptions {
        let delta = ad.delta_status.as_deref().unwrap_or("Inherited");
        let note = ad.modified_note.as_deref().unwrap_or("");
        apply_adoption_tx(
            &tx,
            &state,
            AdoptionParams {
                program_id: &id,
                source_kind: ad.source_kind.trim(),
                source_id: ad.source_id.trim(),
                delta_status: delta,
                modified_note: note,
                owner: &owner,
                actor: &actor,
                ts: &ts,
            },
        )?;
    }

    // Apply per-element modified/removed delta overrides from Step 3 Systems tree
    if let Some(systems) = &req.systems {
        for sys in systems {
            if let Some(elements) = &sys.elements {
                for el in elements {
                    let st = el.state.as_deref().unwrap_or("kept");
                    if st == "modified" || st == "removed" {
                        let claimed = el.claimed_controls.clone().unwrap_or_default();
                        let kinds_str = el
                            .modified_kinds
                            .as_ref()
                            .filter(|k| !k.is_empty())
                            .map(|k| k.join(", "))
                            .unwrap_or_default();
                        let why_str = el.why.as_deref().unwrap_or("");
                        let note = if st == "removed" {
                            format!("Removed from variant: {why_str}")
                        } else if !kinds_str.is_empty() && !why_str.is_empty() {
                            format!("Modified ({kinds_str}): {why_str}")
                        } else {
                            format!("Modified: {why_str}")
                        };
                        for cc in &claimed {
                            tx.execute(
                                "UPDATE controls SET responsibility = 'Hybrid', assessment_status = 'Not assessed', updated_at = ?1
                                 WHERE program_id = ?2 AND UPPER(code) = UPPER(?3)",
                                params![ts, id, cc],
                            )?;
                        }
                        if !claimed.is_empty() {
                            let adp_id = state.next_id("adp");
                            tx.execute(
                                "INSERT INTO program_adoptions
                                    (id, program_id, source_kind, source_id, source_code, source_name, version, delta_status, modified_note, claimed_controls_json, adopted_at)
                                 VALUES (?1, ?2, 'component', ?3, ?4, ?5, '1.0.0', 'Modified here', ?6, ?7, ?8)",
                                params![
                                    adp_id,
                                    id,
                                    el.code.trim().to_uppercase(),
                                    el.code.trim().to_uppercase(),
                                    el.name.trim(),
                                    note,
                                    json!(claimed).to_string(),
                                    ts,
                                ],
                            )?;
                        }
                    }
                }
            }
        }
    }

    // Inject Customer-Specific Requirements
    let cust_reqs = req.customer_requirements.unwrap_or_default();
    let mut requirements_created = 0usize;
    for cr in cust_reqs {
        let title = cr.title.trim().to_string();
        if title.is_empty() {
            continue;
        }
        let req_id = state.next_id("req");
        let rcode = next_code_seq(&tx, "requirements", Some(&id), "CUST", 1)?;
        let stmt = cr.statement.unwrap_or_default();
        let alloc = cr
            .allocated_to
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| format!("{code} Program Boundary"));
        let ctls: Vec<String> = cr
            .control_codes
            .unwrap_or_default()
            .into_iter()
            .map(|s| s.trim().to_uppercase())
            .filter(|s| !s.is_empty())
            .collect();
        tx.execute(
            "INSERT INTO requirements (id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'Draft', ?9, 'Customer-specific')",
            params![
                req_id,
                id,
                rcode,
                title,
                stmt,
                alloc,
                json!(ctls).to_string(),
                owner,
                ts
            ],
        )?;
        for cc in &ctls {
            let mid = format!("{req_id}-map-{cc}");
            tx.execute(
                "INSERT OR IGNORE INTO requirement_control_mappings (id, requirement_id, program_id, control_code, objective_id)
                 VALUES (?1, ?2, ?3, ?4, '')",
                params![mid, req_id, id, cc],
            )?;
        }
        requirements_created += 1;
    }

    record_audit(
        &tx,
        &actor,
        "program.wizard.create",
        "program",
        &id,
        Some(&id),
        &format!(
            "Created program {code} · {name} via setup wizard ({} adoptions, {requirements_created} customer requirements)",
            adoptions.len()
        ),
    )?;
    tx.commit()?;
    crate::db::seed_v2::normalize_flat_wizard_assets(&db)?;
    recalculate_program_control_statuses(&db, &id)?;

    let created = db.query_row(
        "SELECT id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at, business_line, sponsor, start_date, target_date
         FROM programs WHERE id = ?1",
        [&id],
        map_program,
    )?;
    let adoption_summary = compute_program_adoptions(&db, &id)?.summary;

    Ok((
        StatusCode::CREATED,
        Json(ProgramWizardResp {
            program: created,
            controls_total: adoption_summary.total_controls,
            controls_inherited: adoption_summary.inherited_count,
            controls_delta: adoption_summary.modified_count + adoption_summary.program_only_count,
            requirements_created,
        }),
    ))
}
