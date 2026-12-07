use std::collections::{HashMap, HashSet};

use rusqlite::{params, Connection};
use serde::Deserialize;
use serde_json::json;

use crate::error::AppResult;
use crate::state::now_iso;

const CANONICAL_JSON: &str = include_str!("canonical_catalog.json");

type LibComponentEntry = (String, String, String, i64, String, String);
type ProductConfigEntry = (String, String);
type ProductElementEntry = (String, String, String, String, String, i64, String, String);

#[derive(Debug, Deserialize)]
struct CanonicalCatalog {
    products: Vec<CanonicalProduct>,
    lib: Vec<LibComponentEntry>,
    basis: CanonicalBasis,
    used: HashMap<String, (String, String)>,
}

#[derive(Debug, Deserialize)]
struct CanonicalProduct {
    code: String,
    name: String,
    v: i64,
    #[serde(rename = "pub")]
    pub_date: String,
    configs: Vec<ProductConfigEntry>,
    // [code, name, kind, parent_code, library_pin, pin_version, configs_csv, controls_space_sep]
    els: Vec<ProductElementEntry>,
}

#[derive(Debug, Deserialize)]
struct CanonicalBasis {
    els: HashMap<String, String>,
    product: String,
}

fn title_case_kind(k: &str) -> String {
    match k.to_lowercase().as_str() {
        "subsystem" => "Subsystem".into(),
        "hardware" => "Hardware".into(),
        "software" => "Software".into(),
        "firmware" => "Firmware".into(),
        "service" => "Service".into(),
        "platform" => "Platform".into(),
        other => {
            let mut c = other.chars();
            match c.next() {
                None => "Component".into(),
                Some(f) => f.to_uppercase().collect::<String>() + c.as_str(),
            }
        }
    }
}

fn split_words(s: &str) -> Vec<String> {
    s.split_whitespace().map(|w| w.to_string()).collect()
}

pub fn ensure_reuse_seeded(conn: &Connection) -> AppResult<()> {
    let ts = now_iso();
    let prod_count: i64 = conn.query_row("SELECT COUNT(*) FROM products", [], |r| r.get(0))?;
    if prod_count == 0 {
        return Ok(());
    }

    let catalog: CanonicalCatalog = serde_json::from_str(CANONICAL_JSON)
        .expect("canonical_catalog.json must be valid JSON");

    // Map product codes -> actual DB product IDs
    let mut prod_id_by_code: HashMap<String, String> = HashMap::new();
    {
        let mut st = conn.prepare("SELECT id, code FROM products")?;
        let rows = st.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
        for r in rows {
            let (id, code) = r?;
            prod_id_by_code.insert(code.to_uppercase(), id);
        }
    }

    // 1. Seed all 33 canonical published library components (idempotent by deterministic id `lib-<idx>`)
    let mut comp_id_by_pin: HashMap<(String, String), String> = HashMap::new();
    for (idx, (set_name, name, kind, ver, owner, claims_str)) in catalog.lib.iter().enumerate() {
        let cid = format!("lib-{:02}", idx + 1);
        let prod_code = set_name.split_whitespace().next().unwrap_or("").to_uppercase();
        let source_prod_id = prod_id_by_code.get(&prod_code).cloned().unwrap_or_default();
        let code_slug: String = name
            .split_whitespace()
            .filter_map(|w| w.chars().next())
            .collect::<String>()
            .to_uppercase();
        let comp_code = if prod_code.is_empty() {
            format!("CMP-{code_slug}-{:02}", idx + 1)
        } else {
            format!("CMP-{prod_code}-{code_slug}")
        };
        let claims = split_words(claims_str);
        let claims_json = serde_json::to_string(&claims).unwrap_or_else(|_| "[]".into());
        let adopted_list: Vec<String> = match prod_code.as_str() {
            "X800" => vec!["PRG-1090".into(), "PRG-2101".into(), "PRG-2102".into()],
            "R210" => vec!["PRG-2101".into()],
            "G25" => vec!["PRG-1090".into(), "PRG-2201".into()],
            "G40" => vec!["PRG-2201".into()],
            _ => vec![],
        };
        let desc = format!(
            "Published reusable {} component from {} (v{}.0.0), claiming {} NIST 800-53 controls.",
            kind,
            set_name,
            ver,
            claims.len()
        );
        conn.execute(
            "INSERT OR IGNORE INTO components
                (id, code, name, kind, version, offered_version, owner, status, adopted_programs, description, updated_at, source_product_id, claimed_controls_json)
             VALUES (?1, ?2, ?3, ?4, ?5, '', ?6, 'Published', ?7, ?8, ?9, ?10, ?11)",
            params![
                cid,
                comp_code,
                name,
                title_case_kind(kind),
                format!("{ver}.0.0"),
                owner,
                serde_json::to_string(&adopted_list).unwrap_or_else(|_| "[]".into()),
                desc,
                ts,
                source_prod_id,
                claims_json,
            ],
        )?;
        let actual_id: String = conn
            .query_row(
                "SELECT id FROM components WHERE code = ?1",
                [&comp_code],
                |r| r.get(0),
            )
            .unwrap_or(cid);
        comp_id_by_pin.insert((prod_code, name.to_lowercase()), actual_id);
    }

    // 2. Check whether canonical product elements (`pel-X800-GS`) are already seeded
    let has_canonical: i64 = conn.query_row(
        "SELECT COUNT(*) FROM product_elements WHERE id = 'pel-X800-GS'",
        [],
        |r| r.get(0),
    )?;

    if has_canonical == 0 {
        // Remove our earlier small synthetic rows so the canonical 47-element hierarchy replaces them cleanly
        conn.execute(
            "DELETE FROM product_elements WHERE id LIKE 'pel-x800-%' OR id LIKE 'pel-r210-%' OR id LIKE 'pel-g40-%' OR id LIKE 'pel-g25-%'",
            [],
        )?;
        conn.execute(
            "DELETE FROM product_control_assessments WHERE id LIKE 'pa-prod-%'",
            [],
        )?;

        for prod in &catalog.products {
            let Some(pid) = prod_id_by_code.get(&prod.code.to_uppercase()).cloned() else {
                continue;
            };
            let configs_json = serde_json::to_string(&prod.configs).unwrap_or_else(|_| "[]".into());
            conn.execute(
                "UPDATE products SET version = ?1, published_on = ?2, configs_json = ?3 WHERE id = ?4",
                params![prod.v, prod.pub_date, configs_json, pid],
            )?;

            let mut assessed_ctls: HashMap<String, (String, String, String)> = HashMap::new();

            for (el_code, el_name, el_kind, parent_code, pin_name, pin_ver, cfgs_csv, ctls_str) in
                &prod.els
            {
                let el_id = format!("pel-{}-{}", prod.code, el_code);
                let cfgs: Vec<String> = cfgs_csv
                    .split(',')
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect();
                let ctls = split_words(ctls_str);
                let ext_cid = if !pin_name.is_empty() {
                    comp_id_by_pin
                        .get(&(prod.code.to_uppercase(), pin_name.to_lowercase()))
                        .cloned()
                        .unwrap_or_default()
                } else {
                    String::new()
                };
                let desc = if !pin_name.is_empty() {
                    format!(
                        "{} pinned to Component Library '{}' (v{}) across configurations {}.",
                        title_case_kind(el_kind),
                        pin_name,
                        pin_ver,
                        cfgs.join(", ")
                    )
                } else if el_kind == "subsystem" {
                    format!("Product subsystem grouping for configurations {}.", cfgs.join(", "))
                } else {
                    format!(
                        "Product-specific {} element across configurations {} (not yet extracted to Component Library).",
                        el_kind,
                        cfgs.join(", ")
                    )
                };

                conn.execute(
                    "INSERT OR IGNORE INTO product_elements
                        (id, product_id, code, name, kind, claimed_controls_json, extracted_component_id, description, created_at, parent_code, configs_json, library_pin, library_pin_version)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                    params![
                        el_id,
                        pid,
                        el_code,
                        el_name,
                        title_case_kind(el_kind),
                        serde_json::to_string(&ctls).unwrap_or_else(|_| "[]".into()),
                        ext_cid,
                        desc,
                        ts,
                        parent_code,
                        serde_json::to_string(&cfgs).unwrap_or_else(|_| "[]".into()),
                        pin_name,
                        pin_ver,
                    ],
                )?;

                // Build product-level control assessment records from claimed controls & X800 basis
                for (c_idx, ctl) in ctls.iter().enumerate() {
                    if assessed_ctls.contains_key(ctl) {
                        continue;
                    }
                    let is_shared = prod.code == "X800"
                        && catalog
                            .basis
                            .els
                            .get(el_code)
                            .map(|s| s.split_whitespace().any(|tok| tok == format!("{ctl}*")))
                            .unwrap_or(false);
                    let det = if is_shared {
                        "Partially satisfied"
                    } else if ctl == "SI-2" && prod.code == "X800" {
                        "Other than satisfied"
                    } else if c_idx % 19 == 18 {
                        "Partially satisfied"
                    } else {
                        "Satisfied"
                    };
                    let rationale = if det == "Satisfied" {
                        format!(
                            "Verified during {} v{} product qualification on {} ({}). Ready for program inheritance.",
                            prod.name, prod.v, el_code, el_name
                        )
                    } else if det == "Partially satisfied" {
                        format!(
                            "Shared implementation on {} ({}); product covers technical enforcement, adopting program completes operational procedures.",
                            el_code, el_name
                        )
                    } else {
                        format!(
                            "Open vulnerability remediation tracked on {} ({}); delta verification required before program ATO.",
                            el_code, el_name
                        )
                    };
                    assessed_ctls.insert(ctl.clone(), (el_id.clone(), det.to_string(), rationale));
                }
            }

            // Include product-level controls for X800 from basis.product
            if prod.code == "X800" {
                for ctl in split_words(&catalog.basis.product) {
                    assessed_ctls.entry(ctl).or_insert_with(|| {
                        (
                            String::new(),
                            "Satisfied".into(),
                            "Verified at X800 Missile v2 product level (system-wide qualification package).".into(),
                        )
                    });
                }
            }

            let total_asmt = assessed_ctls.len();
            let mut sat_asmt = 0usize;
            for (ctl, (el_id, det, rat)) in &assessed_ctls {
                if det == "Satisfied" {
                    sat_asmt += 1;
                }
                let aid = format!("pa-{}-{ctl}", prod.code);
                let ev_sum = format!("{} v{} Qualification SAR ({})", prod.code, prod.v, prod.pub_date);
                conn.execute(
                    "INSERT OR IGNORE INTO product_control_assessments
                        (id, product_id, element_id, control_code, determination, rationale, evidence_summary, assessed_by, assessed_at, published)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'D. Okafor (SCA)', ?8, 1)",
                    params![aid, pid, el_id, ctl, det, rat, ev_sum, ts],
                )?;
            }

            if let Some(pct) = (sat_asmt * 100).checked_div(total_asmt) {
                let _ = conn.execute(
                    "UPDATE products SET compliance_pct = ?1 WHERE id = ?2",
                    params![pct as i64, pid],
                );
            }
        }
    }

    // 3. Ensure canonical programs (`PRG-2101`, `PRG-2102`, `PRG-2201`) and `PRG-1090` have realistic product adoptions
    let existing_adoptions: i64 = conn.query_row(
        "SELECT COUNT(*) FROM program_adoptions WHERE id LIKE 'adp-canon-%'",
        [],
        |r| r.get(0),
    )?;
    if existing_adoptions == 0 {
        let prog_exists = |pid: &str| -> bool {
            conn.query_row("SELECT COUNT(*) FROM programs WHERE id = ?1", [pid], |r| {
                r.get::<_, i64>(0)
            })
            .unwrap_or(0)
                > 0
        };

        // Ensure WS-X90 (PRG-1090) adopts X800 cleanly if no product adoption exists yet
        if prog_exists("PRG-1090")
            && let Some(x800_id) = prod_id_by_code.get("X800")
        {
            let x800_ctls = load_prod_claimed_controls(conn, x800_id)?;
            let has_x800: i64 = conn.query_row(
                "SELECT COUNT(*) FROM program_adoptions WHERE program_id = 'PRG-1090' AND source_id = ?1",
                [x800_id],
                |r| r.get(0),
            )?;
            if has_x800 == 0 {
                conn.execute(
                    "INSERT OR IGNORE INTO program_adoptions
                        (id, program_id, source_kind, source_id, source_code, source_name, version, delta_status, modified_note, claimed_controls_json, adopted_at)
                     VALUES ('adp-canon-wsx90-x800', 'PRG-1090', 'product', ?1, 'X800', 'X800 Missile', '2.0.0', 'Inherited', '', ?2, ?3)",
                    params![x800_id, serde_json::to_string(&x800_ctls).unwrap_or_else(|_| "[]".into()), ts],
                )?;
            }
        }

        // Seed adoptions from canonical `used` map (`X800:A -> PRG-2101`, `R210:STD -> PRG-2101`, `X800:C -> PRG-2102`, `G25:VEH -> PRG-2201`, `G40:TRN -> PRG-2201`)
        for (prod_cfg_key, (prog_code, _prog_name)) in &catalog.used {
            let pcode = prod_cfg_key.split(':').next().unwrap_or("").to_uppercase();
            let cfg_code = prod_cfg_key.split(':').nth(1).unwrap_or("");
            let Some(pid) = prod_id_by_code.get(&pcode) else {
                continue;
            };
            // Find matching program by id or code
            let prog_id: Option<String> = conn
                .query_row(
                    "SELECT id FROM programs WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    [prog_code],
                    |r| r.get(0),
                )
                .ok();
            let Some(prog_id) = prog_id else {
                continue;
            };
            let prod_name: String = conn
                .query_row("SELECT name FROM products WHERE id = ?1", [pid], |r| r.get(0))
                .unwrap_or_else(|_| pcode.clone());
            let ctls = load_prod_claimed_controls(conn, pid)?;
            let adp_id = format!("adp-canon-{prog_id}-{pcode}");
            conn.execute(
                "INSERT OR IGNORE INTO program_adoptions
                    (id, program_id, source_kind, source_id, source_code, source_name, version, delta_status, modified_note, claimed_controls_json, adopted_at)
                 VALUES (?1, ?2, 'product', ?3, ?4, ?5, ?6, 'Inherited', '', ?7, ?8)",
                params![
                    adp_id,
                    prog_id,
                    pid,
                    pcode,
                    format!("{prod_name} (Config {cfg_code})"),
                    "2.0.0",
                    serde_json::to_string(&ctls).unwrap_or_else(|_| "[]".into()),
                    ts,
                ],
            )?;
        }
    }

    // Backfill source_product_id on legacy cmp-1..cmp-7 if empty
    let legacy_meta = [
        ("cmp-1", "X800", json!(["AC-2", "AC-3", "AC-6", "AU-2", "CM-2", "CM-6", "SI-2"])),
        ("cmp-2", "G25", json!(["AU-2", "AU-3", "AU-6", "AU-9", "AU-10"])),
        ("cmp-3", "X800", json!(["AC-4(21)", "CM-7", "SC-7", "SI-7"])),
        ("cmp-4", "X800", json!(["SC-8", "SC-12", "SC-13", "SC-28"])),
        ("cmp-5", "X800", json!(["IA-3", "SC-34", "SI-7(1)"])),
        ("cmp-6", "X800", json!(["CP-11", "SC-7(14)", "SC-40"])),
        ("cmp-7", "R210", json!(["AC-3", "CM-7", "SC-34", "SI-7"])),
    ];
    for (cid, pcode, ctls) in legacy_meta {
        let pid = prod_id_by_code.get(pcode).cloned().unwrap_or_default();
        let _ = conn.execute(
            "UPDATE components
             SET source_product_id = CASE WHEN source_product_id = '' THEN ?1 ELSE source_product_id END,
                 claimed_controls_json = CASE WHEN claimed_controls_json = '[]' OR claimed_controls_json = '' THEN ?2 ELSE claimed_controls_json END
             WHERE id = ?3",
            params![pid, ctls.to_string(), cid],
        );
    }

    Ok(())
}

fn load_prod_claimed_controls(conn: &Connection, product_id: &str) -> AppResult<Vec<String>> {
    let mut set: HashSet<String> = HashSet::new();
    let mut st = conn.prepare(
        "SELECT control_code FROM product_control_assessments WHERE product_id = ?1 AND determination = 'Satisfied'",
    )?;
    let rows = st.query_map([product_id], |r| r.get::<_, String>(0))?;
    for r in rows {
        set.insert(r?);
    }
    let mut out: Vec<String> = set.into_iter().collect();
    out.sort();
    Ok(out)
}
