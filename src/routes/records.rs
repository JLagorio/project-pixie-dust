use std::collections::HashSet;

use axum::{
    extract::{Path, Query, State},
    routing::get,
    Json, Router,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::models::{
    Assessment, AuditEvent, Comment, Control, Evidence, Finding, InventoryAsset, PoamItem,
    RecordDetailBundle, Requirement, Risk, StigRule, SystemRecord, Task, ThreatTechnique,
};
use crate::routes::assurance::load_assessment_scopes;
use crate::routes::catalog::{map_component, map_framework, map_product, map_supplier};
use crate::routes::governance::{map_plan, map_policy, map_threat};
use crate::routes::system::{load_program_software_artifacts, map_asset};
use crate::routes::workspace::map_task;
use crate::services::assurance::{
    map_audit, map_control, map_evidence, map_finding, map_poam, map_program, map_requirement,
    map_risk, map_stig, map_system,
};
use crate::state::AppState;

pub fn router() -> Router<AppState> {
    Router::new().route("/api/records/{kind}/{id}", get(get_record_detail))
}

#[derive(Deserialize)]
pub struct RecordDetailQuery {
    pub program_id: Option<String>,
}

fn map_assessment(r: &rusqlite::Row<'_>) -> rusqlite::Result<Assessment> {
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
}

fn resolve_program_id(conn: &Connection, id_or_code: Option<&str>) -> Option<String> {
    let raw = id_or_code?.trim();
    if raw.is_empty() {
        return None;
    }
    conn.query_row(
        "SELECT id FROM programs WHERE id = ?1 OR code = ?1 LIMIT 1",
        [raw],
        |r| r.get::<_, String>(0),
    )
    .ok()
}

fn program_code_for(conn: &Connection, program_id: Option<&str>) -> Option<String> {
    let pid = program_id?;
    conn.query_row("SELECT code FROM programs WHERE id = ?1", [pid], |r| r.get::<_, String>(0))
        .ok()
}

fn load_controls_by_codes(
    conn: &Connection,
    program_id: &str,
    codes: &[String],
) -> AppResult<Vec<Control>> {
    if codes.is_empty() {
        return Ok(vec![]);
    }
    let set: HashSet<String> = codes
        .iter()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    if set.is_empty() {
        return Ok(vec![]);
    }
    let mut stmt = conn.prepare(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status,
                assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let all = stmt
        .query_map([program_id], map_control)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(all
        .into_iter()
        .filter(|c| set.contains(&c.code.to_uppercase()))
        .collect())
}

fn load_requirements_for_codes(
    conn: &Connection,
    program_id: &str,
    control_codes: &[String],
) -> AppResult<Vec<Requirement>> {
    let set: HashSet<String> = control_codes
        .iter()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    if set.is_empty() {
        return Ok(vec![]);
    }
    let mut stmt = conn.prepare(
        "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
         FROM requirements WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let all = stmt
        .query_map([program_id], map_requirement)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(all
        .into_iter()
        .filter(|r| r.control_codes.iter().any(|c| set.contains(&c.to_uppercase())))
        .collect())
}

fn load_evidence_for_codes(
    conn: &Connection,
    program_id: &str,
    control_codes: &[String],
    req_code: Option<&str>,
) -> AppResult<Vec<Evidence>> {
    let set: HashSet<String> = control_codes
        .iter()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    let req_upper = req_code.map(|s| s.trim().to_uppercase()).unwrap_or_default();
    let mut stmt = conn.prepare(
        "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                source_system, external_id, external_url, content_preview, diagram_spec_json
         FROM evidence WHERE program_id = ?1 ORDER BY collected_at DESC",
    )?;
    let all = stmt
        .query_map([program_id], map_evidence)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let mut cited_ev_ids: HashSet<String> = HashSet::new();
    if !set.is_empty()
        && let Ok(mut cit_st) = conn.prepare(
            "SELECT DISTINCT evidence_id, UPPER(control_code) FROM evidence_citations WHERE program_id = ?1",
        )
        && let Ok(rows) = cit_st.query_map([program_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
    {
        for row in rows.flatten() {
            if set.contains(&row.1) {
                cited_ev_ids.insert(row.0);
            }
        }
    }
    Ok(all
        .into_iter()
        .filter(|e| {
            (!req_upper.is_empty() && e.requirement_code.to_uppercase() == req_upper)
                || e.control_code
                    .split([',', ';'])
                    .any(|part| set.contains(&part.trim().to_uppercase()))
                || cited_ev_ids.contains(&e.id)
        })
        .collect())
}

fn load_findings_for_codes(
    conn: &Connection,
    program_id: &str,
    control_codes: &[String],
) -> AppResult<Vec<Finding>> {
    let set: HashSet<String> = control_codes
        .iter()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    if set.is_empty() {
        return Ok(vec![]);
    }
    let mut stmt = conn.prepare(
        "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status,
                owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id
         FROM findings WHERE program_id = ?1 ORDER BY created_at DESC",
    )?;
    let all = stmt
        .query_map([program_id], map_finding)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(all
        .into_iter()
        .filter(|f| set.contains(&f.control_code.to_uppercase()))
        .collect())
}

fn load_poam_for_codes(
    conn: &Connection,
    program_id: &str,
    control_codes: &[String],
    finding_id: Option<&str>,
) -> AppResult<Vec<PoamItem>> {
    let set: HashSet<String> = control_codes
        .iter()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    let mut stmt = conn.prepare(
        "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner,
                due_date, milestones, resources, created_at
         FROM poam_items WHERE program_id = ?1 ORDER BY due_date ASC",
    )?;
    let all = stmt
        .query_map([program_id], map_poam)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(all
        .into_iter()
        .filter(|p| {
            finding_id
                .map(|fid| !fid.is_empty() && p.finding_id.as_deref() == Some(fid))
                .unwrap_or(false)
                || set.contains(&p.control_code.to_uppercase())
        })
        .collect())
}

fn load_risks_for_codes(
    conn: &Connection,
    program_id: &str,
    control_codes: &[String],
    finding_id: Option<&str>,
    poam_id: Option<&str>,
) -> AppResult<Vec<Risk>> {
    let set: HashSet<String> = control_codes
        .iter()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    let mut stmt = conn.prepare(
        "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code,
                finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until
         FROM risks WHERE program_id = ?1 ORDER BY created_at DESC",
    )?;
    let all = stmt
        .query_map([program_id], map_risk)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(all
        .into_iter()
        .filter(|r| {
            finding_id
                .map(|fid| !fid.is_empty() && r.finding_id.as_deref() == Some(fid))
                .unwrap_or(false)
                || poam_id
                    .map(|pid| !pid.is_empty() && r.poam_id.as_deref() == Some(pid))
                    .unwrap_or(false)
                || set.contains(&r.control_code.to_uppercase())
        })
        .collect())
}

fn load_stig_for_codes(
    conn: &Connection,
    program_id: &str,
    control_codes: &[String],
) -> AppResult<Vec<StigRule>> {
    let set: HashSet<String> = control_codes
        .iter()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    if set.is_empty() {
        return Ok(vec![]);
    }
    let mut stmt = conn.prepare(
        "SELECT id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status,
                finding_details, comments, updated_at
         FROM stig_rules WHERE program_id = ?1 ORDER BY severity ASC, rule_id ASC",
    )?;
    let all = stmt
        .query_map([program_id], map_stig)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(all
        .into_iter()
        .filter(|s| set.contains(&s.control_code.to_uppercase()))
        .collect())
}

fn load_threats_for_codes(
    conn: &Connection,
    program_id: &str,
    control_codes: &[String],
) -> AppResult<Vec<ThreatTechnique>> {
    let set: HashSet<String> = control_codes
        .iter()
        .map(|s| s.trim().to_uppercase())
        .filter(|s| !s.is_empty())
        .collect();
    if set.is_empty() {
        return Ok(vec![]);
    }
    let mut stmt = conn.prepare(
        "SELECT id, program_id, mitre_id, tactic, name, likelihood, impact, mapped_controls,
                mitigation_status, notes
         FROM threat_techniques WHERE program_id = ?1 ORDER BY mitre_id ASC",
    )?;
    let all = stmt
        .query_map([program_id], map_threat)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(all
        .into_iter()
        .filter(|t| t.mapped_controls.iter().any(|c| set.contains(&c.to_uppercase())))
        .collect())
}

fn load_audit_events(
    conn: &Connection,
    entity_ids: &[&str],
    program_id: Option<&str>,
    control_code: Option<&str>,
) -> AppResult<Vec<AuditEvent>> {
    let ids: Vec<String> = entity_ids
        .iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    let code_upper = control_code.map(|s| s.trim().to_uppercase()).unwrap_or_default();
    let mut stmt = if let Some(pid) = program_id {
        let mut s = conn.prepare(
            "SELECT id, actor, action, entity_type, entity_id, program_id, summary, created_at
             FROM audit_events WHERE program_id = ?1 ORDER BY created_at DESC LIMIT 80",
        )?;
        let rows = s.query_map([pid], map_audit)?.collect::<rusqlite::Result<Vec<_>>>()?;
        return Ok(rows
            .into_iter()
            .filter(|e| {
                ids.iter().any(|id| id == &e.entity_id)
                    || (!code_upper.is_empty()
                        && (e.entity_id.to_uppercase() == code_upper
                            || e.summary.to_uppercase().contains(&code_upper)))
            })
            .take(25)
            .collect());
    } else {
        conn.prepare(
            "SELECT id, actor, action, entity_type, entity_id, program_id, summary, created_at
             FROM audit_events ORDER BY created_at DESC LIMIT 120",
        )?
    };
    let rows = stmt.query_map([], map_audit)?.collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows
        .into_iter()
        .filter(|e| {
            ids.iter().any(|id| id == &e.entity_id)
                || (!code_upper.is_empty() && e.entity_id.to_uppercase() == code_upper)
        })
        .take(25)
        .collect())
}

fn populate_chain_for_codes(
    conn: &Connection,
    program_id: &str,
    codes: &[String],
    req_code: Option<&str>,
    finding_id: Option<&str>,
    poam_id: Option<&str>,
    bundle: &mut RecordDetailBundle,
) -> AppResult<()> {
    bundle.controls = load_controls_by_codes(conn, program_id, codes)?;
    bundle.requirements = load_requirements_for_codes(conn, program_id, codes)?;
    bundle.evidence = load_evidence_for_codes(conn, program_id, codes, req_code)?;
    bundle.findings = load_findings_for_codes(conn, program_id, codes)?;
    bundle.poam_items = load_poam_for_codes(conn, program_id, codes, finding_id)?;
    bundle.risks = load_risks_for_codes(conn, program_id, codes, finding_id, poam_id)?;
    bundle.stig_rules = load_stig_for_codes(conn, program_id, codes)?;
    bundle.threats = load_threats_for_codes(conn, program_id, codes)?;

    let mut asmt_ids: HashSet<String> = HashSet::new();
    for f in &bundle.findings {
        if let Some(aid) = f.assessment_id.as_deref().filter(|s| !s.trim().is_empty()) {
            asmt_ids.insert(aid.to_string());
        }
    }
    if !asmt_ids.is_empty() {
        let mut stmt = conn.prepare(
            "SELECT id, program_id, title, kind, lead_assessor, status, window_start, window_end, summary, created_at
             FROM assessments WHERE program_id = ?1 ORDER BY window_start DESC",
        )?;
        let rows = stmt
            .query_map([program_id], map_assessment)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        bundle.assessments = rows
            .into_iter()
            .filter(|a| asmt_ids.contains(&a.id))
            .collect();
    }
    Ok(())
}

fn contains_ci(haystack: &str, needle: &str) -> bool {
    let n = needle.trim();
    !n.is_empty() && haystack.to_lowercase().contains(&n.to_lowercase())
}

fn extract_lru_codes(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let up = text.to_uppercase();
    let mut start = 0;
    while let Some(pos) = up[start..].find("LRU-") {
        let idx = start + pos;
        let rest = &up[idx..];
        let code: String = rest
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric() || *c == '-')
            .collect();
        if code.len() >= 5 {
            out.push(code);
        }
        start = idx + 4;
    }
    out
}

fn load_all_program_systems(conn: &Connection, program_id: &str) -> AppResult<Vec<SystemRecord>> {
    let mut stmt = conn.prepare(
        "SELECT id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status
         FROM systems WHERE program_id = ?1 ORDER BY CASE WHEN parent_system_id='' THEN 0 ELSE 1 END, created_at ASC",
    )?;
    let rows = stmt
        .query_map([program_id], map_system)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

fn load_all_program_assets(conn: &Connection, program_id: &str) -> AppResult<Vec<InventoryAsset>> {
    let mut stmt = conn.prepare(
        "SELECT id, program_id, code, name, asset_type, vendor, version, enclave, sbom_status, owner, status, updated_at, system_id, sha256
         FROM inventory_assets WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let rows = stmt
        .query_map([program_id], map_asset)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(rows)
}

fn system_matches_asset(sys: &SystemRecord, asset: &InventoryAsset, sole_system: bool) -> bool {
    if sole_system {
        return true;
    }
    contains_ci(&asset.asset_type, &sys.code)
        || contains_ci(&asset.asset_type, &sys.name)
        || contains_ci(&asset.name, &sys.name)
        || contains_ci(&asset.enclave, &sys.code)
        || contains_ci(&sys.description, &asset.code)
        || contains_ci(&sys.description, &asset.name)
}

fn enrich_systems_and_assets(
    conn: &Connection,
    program_id: &str,
    bundle: &mut RecordDetailBundle,
    extra_haystacks: &[&str],
    explicit_system_id: Option<&str>,
) -> AppResult<()> {
    let all_systems = load_all_program_systems(conn, program_id)?;
    let all_assets = load_all_program_assets(conn, program_id)?;
    let sole_system = all_systems.len() == 1;

    let mut combined = String::new();
    for s in extra_haystacks {
        combined.push(' ');
        combined.push_str(s);
    }
    for r in &bundle.requirements {
        combined.push(' ');
        combined.push_str(&r.allocated_to);
        combined.push(' ');
        combined.push_str(&r.statement);
    }
    for c in &bundle.controls {
        combined.push(' ');
        combined.push_str(&c.narrative);
    }
    for f in &bundle.findings {
        combined.push(' ');
        combined.push_str(&f.asset);
        combined.push(' ');
        combined.push_str(&f.description);
    }
    for e in &bundle.evidence {
        combined.push(' ');
        combined.push_str(&e.title);
    }
    for st in &bundle.stig_rules {
        combined.push(' ');
        combined.push_str(&st.finding_details);
        combined.push(' ');
        combined.push_str(&st.comments);
    }

    let mut matched_assets: Vec<InventoryAsset> = Vec::new();
    let mut seen_assets: HashSet<String> = HashSet::new();
    for a in &all_assets {
        if (contains_ci(&combined, &a.code) || contains_ci(&combined, &a.name))
            && seen_assets.insert(a.id.clone())
        {
            matched_assets.push(a.clone());
        }
    }

    // Query relational join tables first (component implementations & inventory_assets.system_id)
    let mut rel_sys_ids: HashSet<String> = HashSet::new();
    let ctl_ids: HashSet<String> = bundle.controls.iter().map(|c| c.id.clone()).collect();
    if !ctl_ids.is_empty()
        && let Ok(mut st) = conn.prepare(
            "SELECT control_id, system_id FROM component_control_implementations WHERE program_id = ?1",
        )
        && let Ok(rows) = st.query_map([program_id], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })
    {
        for row in rows.flatten() {
            if ctl_ids.contains(&row.0) {
                rel_sys_ids.insert(row.1);
            }
        }
    }

    let mut matched_systems: Vec<SystemRecord> = Vec::new();
    let mut seen_systems: HashSet<String> = HashSet::new();
    for sys in &all_systems {
        let hit = sole_system
            || rel_sys_ids.contains(&sys.id)
            || explicit_system_id.map(|sid| sid == sys.id).unwrap_or(false)
            || contains_ci(&combined, &sys.code)
            || contains_ci(&combined, &sys.name)
            || matched_assets
                .iter()
                .any(|a| system_matches_asset(sys, a, false));
        if hit && seen_systems.insert(sys.id.clone()) {
            matched_systems.push(sys.clone());
        }
    }
    bundle.inventory_assets = matched_assets;
    bundle.systems = matched_systems;
    Ok(())
}

fn populate_system_relations(
    conn: &Connection,
    sys: &SystemRecord,
    bundle: &mut RecordDetailBundle,
) -> AppResult<()> {
    let all_systems = load_all_program_systems(conn, &sys.program_id)?;
    let all_assets = load_all_program_assets(conn, &sys.program_id)?;
    let root_systems_count = all_systems
        .iter()
        .filter(|s| s.parent_system_id.trim().is_empty())
        .count();
    let sole_system = all_systems.len() == 1 || (sys.parent_system_id.is_empty() && root_systems_count == 1);

    // Collect descendant subsystems when viewing a parent system
    let mut scope_sys_ids: HashSet<String> = HashSet::new();
    scope_sys_ids.insert(sys.id.clone());
    loop {
        let before = scope_sys_ids.len();
        for s in &all_systems {
            if !s.parent_system_id.trim().is_empty() && scope_sys_ids.contains(&s.parent_system_id) {
                scope_sys_ids.insert(s.id.clone());
            }
        }
        if scope_sys_ids.len() == before {
            break;
        }
    }

    // Populate child subsystems (or parent system if viewing a subsystem)
    let related_systems: Vec<SystemRecord> = all_systems
        .iter()
        .filter(|s| {
            s.id != sys.id
                && (scope_sys_ids.contains(&s.id)
                    || (!sys.parent_system_id.is_empty() && s.id == sys.parent_system_id))
        })
        .cloned()
        .collect();
    bundle.systems = related_systems.clone();

    let mut linked_asset_ids: HashSet<String> = HashSet::new();
    if let Ok(mut st) =
        conn.prepare("SELECT id, system_id FROM inventory_assets WHERE program_id = ?1")
        && let Ok(rows) =
            st.query_map([&sys.program_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
    {
        for (aid, asys) in rows.flatten() {
            if scope_sys_ids.contains(&asys) {
                linked_asset_ids.insert(aid);
            }
        }
    }

    let scope_systems_for_token: Vec<&SystemRecord> = all_systems
        .iter()
        .filter(|s| scope_sys_ids.contains(&s.id))
        .collect();

    bundle.inventory_assets = all_assets
        .into_iter()
        .filter(|a| {
            linked_asset_ids.contains(&a.id)
                || scope_systems_for_token
                    .iter()
                    .any(|sc| system_matches_asset(sc, a, sole_system))
        })
        .collect();

    let mut tokens: Vec<String> = vec![sys.code.clone(), sys.name.clone()];
    for s in &related_systems {
        tokens.push(s.code.clone());
        tokens.push(s.name.clone());
    }
    for a in &bundle.inventory_assets {
        tokens.push(a.code.clone());
        tokens.push(a.name.clone());
    }
    for code in extract_lru_codes(&sys.description) {
        if !tokens.iter().any(|t| t.eq_ignore_ascii_case(&code)) {
            tokens.push(code);
        }
    }

    let any_token_in = |text: &str| -> bool { tokens.iter().any(|t| contains_ci(text, t)) };

    // Requirements allocated via relational table or legacy string match across system + child subsystems
    let mut allocated_req_ids: HashSet<String> = HashSet::new();
    if let Ok(mut s) =
        conn.prepare("SELECT requirement_id, system_id FROM requirement_allocations WHERE program_id = ?1")
        && let Ok(rows) =
            s.query_map([&sys.program_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
    {
        for (rid, rsid) in rows.flatten() {
            if scope_sys_ids.contains(&rsid) {
                allocated_req_ids.insert(rid);
            }
        }
    }
    let mut r_stmt = conn.prepare(
        "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
         FROM requirements WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let all_reqs = r_stmt
        .query_map([&sys.program_id], map_requirement)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    bundle.requirements = all_reqs
        .into_iter()
        .filter(|r| {
            sole_system
                || allocated_req_ids.contains(&r.id)
                || any_token_in(&r.allocated_to)
                || any_token_in(&r.statement)
        })
        .collect();

    // Findings affecting this system (direct system_id or asset/title/desc match)
    let mut f_stmt = conn.prepare(
        "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status,
                owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id
         FROM findings WHERE program_id = ?1 ORDER BY created_at DESC",
    )?;
    let all_findings = f_stmt
        .query_map([&sys.program_id], map_finding)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    bundle.findings = all_findings
        .into_iter()
        .filter(|f| {
            sole_system
                || (!f.system_id.is_empty() && scope_sys_ids.contains(&f.system_id))
                || any_token_in(&f.asset)
                || any_token_in(&f.title)
                || any_token_in(&f.description)
        })
        .collect();

    // Controls: union of component_control_implementations across scope, requirement-mapped codes, finding control codes, and narrative mentions
    let mut rel_control_ids: HashSet<String> = HashSet::new();
    if let Ok(mut s) = conn.prepare(
        "SELECT control_id, system_id FROM component_control_implementations WHERE program_id = ?1",
    ) && let Ok(rows) =
        s.query_map([&sys.program_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
    {
        for (cid, csid) in rows.flatten() {
            if scope_sys_ids.contains(&csid) {
                rel_control_ids.insert(cid);
            }
        }
    }
    let mut ctl_codes: HashSet<String> = HashSet::new();
    for r in &bundle.requirements {
        for c in &r.control_codes {
            ctl_codes.insert(c.trim().to_uppercase());
        }
    }
    for f in &bundle.findings {
        if !f.control_code.trim().is_empty() {
            ctl_codes.insert(f.control_code.trim().to_uppercase());
        }
    }

    let mut c_stmt = conn.prepare(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status,
                assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let all_controls = c_stmt
        .query_map([&sys.program_id], map_control)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    bundle.controls = all_controls
        .into_iter()
        .filter(|c| {
            sole_system
                || rel_control_ids.contains(&c.id)
                || ctl_codes.contains(&c.code.to_uppercase())
                || any_token_in(&c.narrative)
        })
        .collect();

    let final_codes: Vec<String> = bundle.controls.iter().map(|c| c.code.clone()).collect();
    let final_code_set: HashSet<String> =
        final_codes.iter().map(|s| s.to_uppercase()).collect();
    let req_code_set: HashSet<String> = bundle
        .requirements
        .iter()
        .map(|r| r.code.to_uppercase())
        .collect();

    // Evidence matching system requirements, controls, or assets
    let mut e_stmt = conn.prepare(
        "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                source_system, external_id, external_url, content_preview, diagram_spec_json
         FROM evidence WHERE program_id = ?1 ORDER BY collected_at DESC",
    )?;
    let all_ev = e_stmt
        .query_map([&sys.program_id], map_evidence)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    bundle.evidence = all_ev
        .into_iter()
        .filter(|e| {
            sole_system
                || req_code_set.contains(&e.requirement_code.to_uppercase())
                || e.control_code
                    .split([',', ';'])
                    .any(|p| final_code_set.contains(&p.trim().to_uppercase()))
                || any_token_in(&e.title)
                || any_token_in(&e.file_name)
        })
        .collect();

    // STIG rules, POA&M, Risks, Threats
    let mut s_stmt = conn.prepare(
        "SELECT id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status,
                finding_details, comments, updated_at
         FROM stig_rules WHERE program_id = ?1 ORDER BY severity ASC, rule_id ASC",
    )?;
    let all_stig = s_stmt
        .query_map([&sys.program_id], map_stig)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    bundle.stig_rules = all_stig
        .into_iter()
        .filter(|s| {
            sole_system
                || s.system_id == sys.id
                || any_token_in(&s.finding_details)
                || any_token_in(&s.comments)
                || final_code_set.contains(&s.control_code.to_uppercase())
        })
        .collect();

    let finding_ids: HashSet<String> = bundle.findings.iter().map(|f| f.id.clone()).collect();
    let mut p_stmt = conn.prepare(
        "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner,
                due_date, milestones, resources, created_at
         FROM poam_items WHERE program_id = ?1 ORDER BY due_date ASC",
    )?;
    let all_poams = p_stmt
        .query_map([&sys.program_id], map_poam)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    bundle.poam_items = all_poams
        .into_iter()
        .filter(|p| {
            sole_system
                || p.finding_id.as_ref().map(|fid| finding_ids.contains(fid)).unwrap_or(false)
                || final_code_set.contains(&p.control_code.to_uppercase())
                || any_token_in(&p.title)
        })
        .collect();

    let mut rk_stmt = conn.prepare(
        "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code,
                finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until
         FROM risks WHERE program_id = ?1 ORDER BY created_at DESC",
    )?;
    let all_risks = rk_stmt
        .query_map([&sys.program_id], map_risk)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    bundle.risks = all_risks
        .into_iter()
        .filter(|r| {
            sole_system
                || r.finding_id.as_ref().map(|fid| finding_ids.contains(fid)).unwrap_or(false)
                || final_code_set.contains(&r.control_code.to_uppercase())
                || any_token_in(&r.title)
        })
        .collect();

    bundle.threats = load_threats_for_codes(conn, &sys.program_id, &final_codes)?;

    let mut audit_ids: Vec<String> = vec![sys.id.clone(), sys.code.clone()];
    for a in &bundle.inventory_assets {
        audit_ids.push(a.code.clone());
    }
    let audit_refs: Vec<&str> = audit_ids.iter().map(|s| s.as_str()).collect();
    bundle.audit_events = load_audit_events(conn, &audit_refs, Some(&sys.program_id), Some(&sys.code))?;

    // Assessments covering this system (or root parent)
    let target_root = if sys.parent_system_id.trim().is_empty() {
        sys.id.clone()
    } else {
        sys.parent_system_id.clone()
    };
    if let Ok(mut a_st) = conn.prepare(
        "SELECT a.id, a.program_id, a.title, a.kind, a.lead_assessor, a.status, a.window_start, a.window_end, a.summary, a.created_at
         FROM assessments a
         JOIN assessment_systems asys ON asys.assessment_id = a.id
         WHERE asys.system_id = ?1 OR asys.system_id = ?2
         ORDER BY a.window_start DESC",
    ) && let Ok(rows) = a_st.query_map(params![&sys.id, &target_root], map_assessment)
    {
        bundle.assessments = rows.filter_map(|x| x.ok()).collect();
    }

    // Tier-4 software / firmware artifacts + optional parent & product info in system_extras
    let scope_asset_ids: HashSet<String> =
        bundle.inventory_assets.iter().map(|a| a.id.clone()).collect();
    let all_sw = load_program_software_artifacts(conn, &sys.program_id)?;
    let scoped_sw: Vec<_> = all_sw
        .into_iter()
        .filter(|sw| scope_sys_ids.contains(&sw.system_id) || scope_asset_ids.contains(&sw.asset_id))
        .collect();
    let parent_system = if !sys.parent_system_id.trim().is_empty() {
        all_systems
            .iter()
            .find(|s| s.id == sys.parent_system_id)
            .cloned()
    } else {
        None
    };
    let product = if !sys.product_id.trim().is_empty() {
        conn.query_row(
            "SELECT id, code, name, business_line, owner, status, compliance_pct, description, updated_at
             FROM products WHERE id = ?1 LIMIT 1",
            [&sys.product_id],
            map_product,
        )
        .ok()
    } else {
        None
    };
    bundle.system_extras = Some(serde_json::json!({
        "software_artifacts": scoped_sw,
        "parent_system": parent_system,
        "product": product,
    }));

    Ok(())
}

pub async fn get_record_detail(
    State(state): State<AppState>,
    Path((kind, id)): Path<(String, String)>,
    Query(query): Query<RecordDetailQuery>,
) -> AppResult<Json<RecordDetailBundle>> {
    let db = state.db();
    let kind_norm = kind.trim().to_lowercase();
    let resolved_pid = resolve_program_id(&db, query.program_id.as_deref());

    let mut bundle = RecordDetailBundle {
        kind: kind_norm.clone(),
        program_id: None,
        program_code: None,
        record: serde_json::Value::Null,
        controls: vec![],
        requirements: vec![],
        evidence: vec![],
        findings: vec![],
        poam_items: vec![],
        risks: vec![],
        stig_rules: vec![],
        assessments: vec![],
        threats: vec![],
        systems: vec![],
        inventory_assets: vec![],
        audit_events: vec![],
        tasks: vec![],
        comments: vec![],
        control_extras: None,
        program_extras: None,
        system_extras: None,
    };

    match kind_norm.as_str() {
        "program" => {
            let prog = db
                .query_row(
                    "SELECT id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at, business_line, sponsor, start_date, target_date
                     FROM programs WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_program,
                )
                .map_err(|_| AppError::NotFound(format!("Program '{id}' not found")))?;

            bundle.program_id = Some(prog.id.clone());
            bundle.program_code = Some(prog.code.clone());
            bundle.record =
                serde_json::to_value(&prog).map_err(|e| AppError::Internal(e.to_string()))?;

            bundle.systems = load_all_program_systems(&db, &prog.id)?;
            bundle.inventory_assets = load_all_program_assets(&db, &prog.id)?;

            let mut f_stmt = db.prepare(
                "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status,
                        owner, due_date, description, created_at, deactivated_reason, reactivate_on
                 FROM findings
                 WHERE program_id = ?1
                 ORDER BY CASE status WHEN 'Open' THEN 0 WHEN 'In remediation' THEN 1 ELSE 2 END, created_at DESC",
            )?;
            bundle.findings = f_stmt
                .query_map([&prog.id], map_finding)?
                .collect::<rusqlite::Result<Vec<_>>>()?;

            let mut p_stmt = db.prepare(
                "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner,
                        due_date, milestones, resources, created_at
                 FROM poam_items WHERE program_id = ?1 ORDER BY due_date ASC",
            )?;
            bundle.poam_items = p_stmt
                .query_map([&prog.id], map_poam)?
                .collect::<rusqlite::Result<Vec<_>>>()?;

            let mut rk_stmt = db.prepare(
                "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code,
                        finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until
                 FROM risks WHERE program_id = ?1 ORDER BY created_at DESC",
            )?;
            bundle.risks = rk_stmt
                .query_map([&prog.id], map_risk)?
                .collect::<rusqlite::Result<Vec<_>>>()?;

            let mut a_stmt = db.prepare(
                "SELECT id, program_id, title, kind, lead_assessor, status, window_start, window_end, summary, created_at
                 FROM assessments WHERE program_id = ?1 ORDER BY window_start DESC",
            )?;
            bundle.assessments = a_stmt
                .query_map([&prog.id], map_assessment)?
                .collect::<rusqlite::Result<Vec<_>>>()?;

            let mut r_stmt = db.prepare(
                "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
                 FROM requirements WHERE program_id = ?1 ORDER BY code ASC LIMIT 40",
            )?;
            bundle.requirements = r_stmt
                .query_map([&prog.id], map_requirement)?
                .collect::<rusqlite::Result<Vec<_>>>()?;

            let mut e_stmt = db.prepare(
                "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                        file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                        source_system, external_id, external_url, content_preview, diagram_spec_json
                 FROM evidence
                 WHERE program_id = ?1
                 ORDER BY CASE WHEN status IN ('Pending review', 'Needs revision') THEN 0 ELSE 1 END, collected_at DESC
                 LIMIT 30",
            )?;
            bundle.evidence = e_stmt
                .query_map([&prog.id], map_evidence)?
                .collect::<rusqlite::Result<Vec<_>>>()?;

            let mut ev_stmt = db.prepare(
                "SELECT id, actor, action, entity_type, entity_id, program_id, summary, created_at
                 FROM audit_events
                 WHERE program_id = ?1
                    OR (LOWER(entity_type) = 'program' AND (entity_id = ?1 OR UPPER(entity_id) = UPPER(?2)))
                 ORDER BY id DESC
                 LIMIT 50",
            )?;
            bundle.audit_events = ev_stmt
                .query_map(params![&prog.id, &prog.code], map_audit)?
                .collect::<rusqlite::Result<Vec<_>>>()?;

            let adoptions: Vec<serde_json::Value> = db
                .prepare(
                    "SELECT pa.id, pa.source_kind, pa.source_id,
                            COALESCE(pr.code, cm.code, pa.source_id) AS source_code,
                            COALESCE(pr.name, cm.name, pa.source_id) AS source_name,
                            pa.delta_status
                     FROM program_adoptions pa
                     LEFT JOIN products pr ON pa.source_kind = 'product' AND pr.id = pa.source_id
                     LEFT JOIN components cm ON pa.source_kind = 'component' AND cm.id = pa.source_id
                     WHERE pa.program_id = ?1
                     ORDER BY pa.adopted_at ASC",
                )?
                .query_map([&prog.id], |r| {
                    Ok(serde_json::json!({
                        "id": r.get::<_, String>(0)?,
                        "source_kind": r.get::<_, String>(1)?,
                        "source_id": r.get::<_, String>(2)?,
                        "source_code": r.get::<_, String>(3)?,
                        "source_name": r.get::<_, String>(4)?,
                        "delta_status": r.get::<_, String>(5)?,
                    }))
                })?
                .collect::<rusqlite::Result<Vec<_>>>()?;

            bundle.program_extras = Some(serde_json::json!({ "adoptions": adoptions }));
        }
        "system" => {
            let sys = if let Some(pid) = resolved_pid.as_deref() {
                db.query_row(
                    "SELECT id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status
                     FROM systems WHERE (id = ?1 OR UPPER(code) = UPPER(?1)) AND program_id = ?2 LIMIT 1",
                    params![id, pid],
                    map_system,
                )
            } else {
                db.query_row(
                    "SELECT id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status
                     FROM systems WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_system,
                )
            }
            .map_err(|_| AppError::NotFound(format!("System '{id}' not found")))?;

            bundle.program_id = Some(sys.program_id.clone());
            bundle.program_code = program_code_for(&db, Some(&sys.program_id));
            bundle.record = serde_json::to_value(&sys).map_err(|e| AppError::Internal(e.to_string()))?;
            populate_system_relations(&db, &sys, &mut bundle)?;
        }
        "control" => {
            let ctl = if let Some(pid) = resolved_pid.as_deref() {
                db.query_row(
                    "SELECT id, program_id, code, title, family, baseline_status, implementation_status,
                            assessment_status, responsibility, owner, narrative, parameter_values, updated_at
                     FROM controls WHERE (id = ?1 OR UPPER(code) = UPPER(?1)) AND program_id = ?2 LIMIT 1",
                    params![id, pid],
                    map_control,
                )
            } else {
                db.query_row(
                    "SELECT id, program_id, code, title, family, baseline_status, implementation_status,
                            assessment_status, responsibility, owner, narrative, parameter_values, updated_at
                     FROM controls WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_control,
                )
            }
            .map_err(|_| AppError::NotFound(format!("Control '{id}' not found")))?;

            bundle.program_id = Some(ctl.program_id.clone());
            bundle.program_code = program_code_for(&db, Some(&ctl.program_id));
            bundle.record = serde_json::to_value(&ctl).map_err(|e| AppError::Internal(e.to_string()))?;
            let codes = vec![ctl.code.clone()];
            populate_chain_for_codes(&db, &ctl.program_id, &codes, None, None, None, &mut bundle)?;
            enrich_systems_and_assets(
                &db,
                &ctl.program_id,
                &mut bundle,
                &[&ctl.narrative, &ctl.parameter_values],
                None,
            )?;
            bundle.audit_events = load_audit_events(
                &db,
                &[&ctl.id, &ctl.code],
                Some(&ctl.program_id),
                Some(&ctl.code),
            )?;
            bundle.control_extras = Some(load_control_extras(&db, &ctl)?);
        }
        "requirement" => {
            let req = if let Some(pid) = resolved_pid.as_deref() {
                db.query_row(
                    "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
                     FROM requirements WHERE (id = ?1 OR UPPER(code) = UPPER(?1)) AND program_id = ?2 LIMIT 1",
                    params![id, pid],
                    map_requirement,
                )
            } else {
                db.query_row(
                    "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
                     FROM requirements WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_requirement,
                )
            }
            .map_err(|_| AppError::NotFound(format!("Requirement '{id}' not found")))?;

            bundle.program_id = Some(req.program_id.clone());
            bundle.program_code = program_code_for(&db, Some(&req.program_id));
            bundle.record = serde_json::to_value(&req).map_err(|e| AppError::Internal(e.to_string()))?;
            populate_chain_for_codes(
                &db,
                &req.program_id,
                &req.control_codes,
                Some(&req.code),
                None,
                None,
                &mut bundle,
            )?;
            enrich_systems_and_assets(
                &db,
                &req.program_id,
                &mut bundle,
                &[&req.allocated_to, &req.statement],
                None,
            )?;
            bundle.audit_events = load_audit_events(
                &db,
                &[&req.id, &req.code],
                Some(&req.program_id),
                Some(&req.code),
            )?;
        }
        "evidence" => {
            let ev = if let Some(pid) = resolved_pid.as_deref() {
                db.query_row(
                    "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                            file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                            source_system, external_id, external_url, content_preview, diagram_spec_json
                     FROM evidence WHERE (id = ?1 OR UPPER(code) = UPPER(?1)) AND program_id = ?2 LIMIT 1",
                    params![id, pid],
                    map_evidence,
                )
            } else {
                db.query_row(
                    "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status,
                            file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at,
                            source_system, external_id, external_url, content_preview, diagram_spec_json
                     FROM evidence WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_evidence,
                )
            }
            .map_err(|_| AppError::NotFound(format!("Evidence '{id}' not found")))?;

            bundle.program_id = Some(ev.program_id.clone());
            bundle.program_code = program_code_for(&db, Some(&ev.program_id));
            bundle.record = serde_json::to_value(&ev).map_err(|e| AppError::Internal(e.to_string()))?;
            let codes: Vec<String> = ev
                .control_code
                .split([',', ';'])
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect();
            populate_chain_for_codes(
                &db,
                &ev.program_id,
                &codes,
                Some(&ev.requirement_code),
                None,
                None,
                &mut bundle,
            )?;
            if bundle.requirements.is_empty()
                && !ev.requirement_code.trim().is_empty()
                && let Ok(req) = db.query_row(
                    "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
                     FROM requirements WHERE program_id = ?1 AND UPPER(code) = UPPER(?2) LIMIT 1",
                    params![ev.program_id, ev.requirement_code],
                    map_requirement,
                )
            {
                bundle.requirements.push(req);
            }
            enrich_systems_and_assets(
                &db,
                &ev.program_id,
                &mut bundle,
                &[&ev.title, &ev.file_name, &ev.review_note],
                None,
            )?;
            bundle.audit_events = load_audit_events(
                &db,
                &[&ev.id, &ev.code],
                Some(&ev.program_id),
                Some(&ev.code),
            )?;
        }
        "finding" => {
            let f = if let Some(pid) = resolved_pid.as_deref() {
                db.query_row(
                    "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status,
                            owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id
                     FROM findings WHERE id = ?1 AND program_id = ?2 LIMIT 1",
                    params![id, pid],
                    map_finding,
                )
            } else {
                db.query_row(
                    "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status,
                            owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id
                     FROM findings WHERE id = ?1 LIMIT 1",
                    params![id],
                    map_finding,
                )
            }
            .map_err(|_| AppError::NotFound(format!("Finding '{id}' not found")))?;

            bundle.program_id = Some(f.program_id.clone());
            bundle.program_code = program_code_for(&db, Some(&f.program_id));
            bundle.record = serde_json::to_value(&f).map_err(|e| AppError::Internal(e.to_string()))?;
            let codes = if f.control_code.trim().is_empty() {
                vec![]
            } else {
                vec![f.control_code.clone()]
            };
            populate_chain_for_codes(
                &db,
                &f.program_id,
                &codes,
                None,
                Some(&f.id),
                None,
                &mut bundle,
            )?;
            enrich_systems_and_assets(
                &db,
                &f.program_id,
                &mut bundle,
                &[&f.asset, &f.title, &f.description],
                None,
            )?;
            if let Some(aid) = f.assessment_id.as_deref().filter(|s| !s.trim().is_empty())
                && let Ok(asmt) = db.query_row(
                    "SELECT id, program_id, title, kind, lead_assessor, status, window_start, window_end, summary, created_at
                     FROM assessments WHERE id = ?1",
                    [aid],
                    map_assessment,
                )
                && !bundle.assessments.iter().any(|a| a.id == asmt.id)
            {
                bundle.assessments.push(asmt);
            }
            bundle.audit_events = load_audit_events(
                &db,
                &[&f.id],
                Some(&f.program_id),
                Some(&f.control_code),
            )?;
        }
        "poam" => {
            let p = if let Some(pid) = resolved_pid.as_deref() {
                db.query_row(
                    "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner,
                            due_date, milestones, resources, created_at
                     FROM poam_items WHERE (id = ?1 OR UPPER(code) = UPPER(?1)) AND program_id = ?2 LIMIT 1",
                    params![id, pid],
                    map_poam,
                )
            } else {
                db.query_row(
                    "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner,
                            due_date, milestones, resources, created_at
                     FROM poam_items WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_poam,
                )
            }
            .map_err(|_| AppError::NotFound(format!("POA&M '{id}' not found")))?;

            bundle.program_id = Some(p.program_id.clone());
            bundle.program_code = program_code_for(&db, Some(&p.program_id));
            bundle.record = serde_json::to_value(&p).map_err(|e| AppError::Internal(e.to_string()))?;
            let codes = if p.control_code.trim().is_empty() {
                vec![]
            } else {
                vec![p.control_code.clone()]
            };
            populate_chain_for_codes(
                &db,
                &p.program_id,
                &codes,
                None,
                p.finding_id.as_deref().filter(|s| !s.trim().is_empty()),
                Some(&p.id),
                &mut bundle,
            )?;
            enrich_systems_and_assets(
                &db,
                &p.program_id,
                &mut bundle,
                &[&p.title, &p.milestones],
                None,
            )?;
            bundle.audit_events = load_audit_events(
                &db,
                &[&p.id, &p.code],
                Some(&p.program_id),
                Some(&p.code),
            )?;
        }
        "risk" => {
            let r = if let Some(pid) = resolved_pid.as_deref() {
                db.query_row(
                    "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code,
                            finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until
                     FROM risks WHERE id = ?1 AND program_id = ?2 LIMIT 1",
                    params![id, pid],
                    map_risk,
                )
            } else {
                db.query_row(
                    "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code,
                            finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until
                     FROM risks WHERE id = ?1 LIMIT 1",
                    params![id],
                    map_risk,
                )
            }
            .map_err(|_| AppError::NotFound(format!("Risk '{id}' not found")))?;

            bundle.program_id = Some(r.program_id.clone());
            bundle.program_code = program_code_for(&db, Some(&r.program_id));
            bundle.record = serde_json::to_value(&r).map_err(|e| AppError::Internal(e.to_string()))?;
            let codes = if r.control_code.trim().is_empty() {
                vec![]
            } else {
                vec![r.control_code.clone()]
            };
            populate_chain_for_codes(
                &db,
                &r.program_id,
                &codes,
                None,
                r.finding_id.as_deref().filter(|s| !s.trim().is_empty()),
                r.poam_id.as_deref().filter(|s| !s.trim().is_empty()),
                &mut bundle,
            )?;
            enrich_systems_and_assets(
                &db,
                &r.program_id,
                &mut bundle,
                &[&r.title, &r.rationale],
                None,
            )?;
            bundle.audit_events = load_audit_events(
                &db,
                &[&r.id],
                Some(&r.program_id),
                Some(&r.control_code),
            )?;
        }
        "stig" => {
            let s = if let Some(pid) = resolved_pid.as_deref() {
                db.query_row(
                    "SELECT id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status,
                            finding_details, comments, updated_at
                     FROM stig_rules WHERE (id = ?1 OR UPPER(rule_id) = UPPER(?1) OR UPPER(vuln_id) = UPPER(?1)) AND program_id = ?2 LIMIT 1",
                    params![id, pid],
                    map_stig,
                )
            } else {
                db.query_row(
                    "SELECT id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status,
                            finding_details, comments, updated_at
                     FROM stig_rules WHERE id = ?1 OR UPPER(rule_id) = UPPER(?1) OR UPPER(vuln_id) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_stig,
                )
            }
            .map_err(|_| AppError::NotFound(format!("STIG rule '{id}' not found")))?;

            bundle.program_id = Some(s.program_id.clone());
            bundle.program_code = program_code_for(&db, Some(&s.program_id));
            bundle.record = serde_json::to_value(&s).map_err(|e| AppError::Internal(e.to_string()))?;
            let codes = if s.control_code.trim().is_empty() {
                vec![]
            } else {
                vec![s.control_code.clone()]
            };
            populate_chain_for_codes(&db, &s.program_id, &codes, None, None, None, &mut bundle)?;
            enrich_systems_and_assets(
                &db,
                &s.program_id,
                &mut bundle,
                &[&s.finding_details, &s.comments],
                if s.system_id.trim().is_empty() { None } else { Some(&s.system_id) },
            )?;
            bundle.audit_events = load_audit_events(
                &db,
                &[&s.id, &s.rule_id, &s.vuln_id],
                Some(&s.program_id),
                Some(&s.rule_id),
            )?;
        }
        "assessment" => {
            let mut a = if let Some(pid) = resolved_pid.as_deref() {
                db.query_row(
                    "SELECT id, program_id, title, kind, lead_assessor, status, window_start, window_end, summary, created_at
                     FROM assessments WHERE id = ?1 AND program_id = ?2 LIMIT 1",
                    params![id, pid],
                    map_assessment,
                )
            } else {
                db.query_row(
                    "SELECT id, program_id, title, kind, lead_assessor, status, window_start, window_end, summary, created_at
                     FROM assessments WHERE id = ?1 LIMIT 1",
                    params![id],
                    map_assessment,
                )
            }
            .map_err(|_| AppError::NotFound(format!("Assessment '{id}' not found")))?;

            a.target_systems = load_assessment_scopes(&db, &a.id);
            bundle.program_id = Some(a.program_id.clone());
            bundle.program_code = program_code_for(&db, Some(&a.program_id));
            bundle.record = serde_json::to_value(&a).map_err(|e| AppError::Internal(e.to_string()))?;
            let scope_ids: HashSet<String> = a
                .target_systems
                .iter()
                .map(|s| s.system_id.clone())
                .collect();
            bundle.systems = load_all_program_systems(&db, &a.program_id)?
                .into_iter()
                .filter(|s| scope_ids.contains(&s.id))
                .collect();
            let mut f_stmt = db.prepare(
                "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status,
                        owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id
                 FROM findings WHERE assessment_id = ?1 ORDER BY created_at DESC",
            )?;
            bundle.findings = f_stmt
                .query_map([&a.id], map_finding)?
                .collect::<rusqlite::Result<Vec<_>>>()?;
            let codes: Vec<String> = bundle
                .findings
                .iter()
                .map(|f| f.control_code.clone())
                .filter(|c| !c.trim().is_empty())
                .collect();
            bundle.controls = load_controls_by_codes(&db, &a.program_id, &codes)?;
            bundle.poam_items = load_poam_for_codes(&db, &a.program_id, &codes, None)?;
            bundle.risks = load_risks_for_codes(&db, &a.program_id, &codes, None, None)?;
            bundle.evidence = load_evidence_for_codes(&db, &a.program_id, &codes, None)?;
            bundle.audit_events =
                load_audit_events(&db, &[&a.id], Some(&a.program_id), None)?;
        }
        "plan" => {
            let plan = if let Some(pid) = resolved_pid.as_deref() {
                db.query_row(
                    "SELECT id, program_id, code, title, plan_type, version, status, owner, review_due, content, updated_at
                     FROM security_plans WHERE (id = ?1 OR UPPER(code) = UPPER(?1)) AND program_id = ?2 LIMIT 1",
                    params![id, pid],
                    map_plan,
                )
            } else {
                db.query_row(
                    "SELECT id, program_id, code, title, plan_type, version, status, owner, review_due, content, updated_at
                     FROM security_plans WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_plan,
                )
            }
            .map_err(|_| AppError::NotFound(format!("Security plan '{id}' not found")))?;

            bundle.program_id = Some(plan.program_id.clone());
            bundle.program_code = program_code_for(&db, Some(&plan.program_id));
            bundle.record = serde_json::to_value(&plan).map_err(|e| AppError::Internal(e.to_string()))?;
            bundle.audit_events =
                load_audit_events(&db, &[&plan.id, &plan.code], Some(&plan.program_id), Some(&plan.code))?;
        }
        "policy" => {
            let policy = if let Some(pid) = resolved_pid.as_deref() {
                db.query_row(
                    "SELECT id, program_id, code, title, category, mapped_controls, status, owner, next_review, summary, updated_at
                     FROM policies WHERE (id = ?1 OR UPPER(code) = UPPER(?1)) AND program_id = ?2 LIMIT 1",
                    params![id, pid],
                    map_policy,
                )
            } else {
                db.query_row(
                    "SELECT id, program_id, code, title, category, mapped_controls, status, owner, next_review, summary, updated_at
                     FROM policies WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_policy,
                )
            }
            .map_err(|_| AppError::NotFound(format!("Policy '{id}' not found")))?;

            bundle.program_id = Some(policy.program_id.clone());
            bundle.program_code = program_code_for(&db, Some(&policy.program_id));
            bundle.record = serde_json::to_value(&policy).map_err(|e| AppError::Internal(e.to_string()))?;
            bundle.controls =
                load_controls_by_codes(&db, &policy.program_id, &policy.mapped_controls)?;
            bundle.requirements =
                load_requirements_for_codes(&db, &policy.program_id, &policy.mapped_controls)?;
            bundle.audit_events = load_audit_events(
                &db,
                &[&policy.id, &policy.code],
                Some(&policy.program_id),
                Some(&policy.code),
            )?;
        }
        "asset" => {
            let asset = if let Some(pid) = resolved_pid.as_deref() {
                db.query_row(
                    "SELECT id, program_id, code, name, asset_type, vendor, version, enclave, sbom_status, owner, status, updated_at, system_id, sha256
                     FROM inventory_assets WHERE (id = ?1 OR UPPER(code) = UPPER(?1)) AND program_id = ?2 LIMIT 1",
                    params![id, pid],
                    map_asset,
                )
            } else {
                db.query_row(
                    "SELECT id, program_id, code, name, asset_type, vendor, version, enclave, sbom_status, owner, status, updated_at, system_id, sha256
                     FROM inventory_assets WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_asset,
                )
            }
            .map_err(|_| AppError::NotFound(format!("Inventory asset '{id}' not found")))?;

            bundle.program_id = Some(asset.program_id.clone());
            bundle.program_code = program_code_for(&db, Some(&asset.program_id));
            bundle.record = serde_json::to_value(&asset).map_err(|e| AppError::Internal(e.to_string()))?;

            let mut f_stmt = db.prepare(
                "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status,
                        owner, due_date, description, created_at, deactivated_reason, reactivate_on, system_id
                 FROM findings WHERE program_id = ?1 ORDER BY created_at DESC",
            )?;
            let name_l = asset.name.to_lowercase();
            let code_l = asset.code.to_lowercase();
            bundle.findings = f_stmt
                .query_map([&asset.program_id], map_finding)?
                .collect::<rusqlite::Result<Vec<_>>>()?
                .into_iter()
                .filter(|f| {
                    let fa = f.asset.to_lowercase();
                    !fa.is_empty() && (fa.contains(&name_l) || fa.contains(&code_l) || name_l.contains(&fa))
                })
                .collect();
            let codes: Vec<String> = bundle
                .findings
                .iter()
                .map(|f| f.control_code.clone())
                .filter(|c| !c.trim().is_empty())
                .collect();
            bundle.controls = load_controls_by_codes(&db, &asset.program_id, &codes)?;
            bundle.requirements = load_requirements_for_codes(&db, &asset.program_id, &codes)?;
            bundle.stig_rules = load_stig_for_codes(&db, &asset.program_id, &codes)?;
            enrich_systems_and_assets(
                &db,
                &asset.program_id,
                &mut bundle,
                &[&asset.code, &asset.name, &asset.asset_type],
                None,
            )?;
            bundle.audit_events = load_audit_events(
                &db,
                &[&asset.id, &asset.code],
                Some(&asset.program_id),
                Some(&asset.code),
            )?;
        }
        "threat" => {
            let t = if let Some(pid) = resolved_pid.as_deref() {
                db.query_row(
                    "SELECT id, program_id, mitre_id, tactic, name, likelihood, impact, mapped_controls,
                            mitigation_status, notes
                     FROM threat_techniques WHERE (id = ?1 OR UPPER(mitre_id) = UPPER(?1)) AND program_id = ?2 LIMIT 1",
                    params![id, pid],
                    map_threat,
                )
            } else {
                db.query_row(
                    "SELECT id, program_id, mitre_id, tactic, name, likelihood, impact, mapped_controls,
                            mitigation_status, notes
                     FROM threat_techniques WHERE id = ?1 OR UPPER(mitre_id) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_threat,
                )
            }
            .map_err(|_| AppError::NotFound(format!("Threat '{id}' not found")))?;
            bundle.program_id = Some(t.program_id.clone());
            bundle.program_code = program_code_for(&db, Some(&t.program_id));
            bundle.record = serde_json::to_value(&t).map_err(|e| AppError::Internal(e.to_string()))?;
            bundle.controls = load_controls_by_codes(&db, &t.program_id, &t.mapped_controls)?;
            bundle.audit_events = load_audit_events(
                &db,
                &[&t.id, &t.mitre_id],
                Some(&t.program_id),
                Some(&t.mitre_id),
            )?;
        }
        "task" => {
            let task = db
                .query_row(
                    "SELECT id, program_id, title, kind, status, priority, owner, due_date, source_type, source_id, notes, created_at
                     FROM tasks WHERE id = ?1 LIMIT 1",
                    params![id],
                    map_task,
                )
                .map_err(|_| AppError::NotFound(format!("Task '{id}' not found")))?;
            if !task.program_id.trim().is_empty() {
                bundle.program_id = Some(task.program_id.clone());
                bundle.program_code = program_code_for(&db, Some(&task.program_id));
            }
            bundle.record = serde_json::to_value(&task).map_err(|e| AppError::Internal(e.to_string()))?;
            bundle.audit_events = load_audit_events(
                &db,
                &[&task.id],
                bundle.program_id.as_deref(),
                None,
            )?;
        }
        "product" => {
            let prod = db
                .query_row(
                    "SELECT id, code, name, business_line, owner, status, compliance_pct, description, updated_at
                     FROM products WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_product,
                )
                .map_err(|_| AppError::NotFound(format!("Product '{id}' not found")))?;
            bundle.record = serde_json::to_value(&prod).map_err(|e| AppError::Internal(e.to_string()))?;
            bundle.audit_events = load_audit_events(&db, &[&prod.id, &prod.code], None, Some(&prod.code))?;
        }
        "component" => {
            let cmp = db
                .query_row(
                    "SELECT id, code, name, kind, version, offered_version, owner, status, adopted_programs, description, updated_at
                     FROM components WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_component,
                )
                .map_err(|_| AppError::NotFound(format!("Component '{id}' not found")))?;
            bundle.record = serde_json::to_value(&cmp).map_err(|e| AppError::Internal(e.to_string()))?;
            bundle.audit_events = load_audit_events(&db, &[&cmp.id, &cmp.code], None, Some(&cmp.code))?;
        }
        "supplier" => {
            let sup = db
                .query_row(
                    "SELECT id, code, name, cmmc_level, nist_171_score, scrm_status, risk_level, contact, notes, updated_at
                     FROM suppliers WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_supplier,
                )
                .map_err(|_| AppError::NotFound(format!("Supplier '{id}' not found")))?;
            bundle.record = serde_json::to_value(&sup).map_err(|e| AppError::Internal(e.to_string()))?;
            bundle.audit_events = load_audit_events(&db, &[&sup.id, &sup.code], None, Some(&sup.code))?;
        }
        "framework" => {
            let fw = db
                .query_row(
                    "SELECT id, code, name, kind, control_count, status, applied_programs, description, updated_at
                     FROM frameworks_overlays WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
                    params![id],
                    map_framework,
                )
                .map_err(|_| AppError::NotFound(format!("Framework '{id}' not found")))?;
            bundle.record = serde_json::to_value(&fw).map_err(|e| AppError::Internal(e.to_string()))?;
            bundle.audit_events = load_audit_events(&db, &[&fw.id, &fw.code], None, Some(&fw.code))?;
        }
        other => {
            return Err(AppError::BadRequest(format!("Unsupported record kind '{other}'")));
        }
    }

    populate_record_utilities(&db, &mut bundle)?;

    Ok(Json(bundle))
}

fn populate_record_utilities(conn: &Connection, bundle: &mut RecordDetailBundle) -> AppResult<()> {
    let rec_id = bundle
        .record
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let rec_code = bundle
        .record
        .get("code")
        .or_else(|| bundle.record.get("rule_id"))
        .or_else(|| bundle.record.get("vuln_id"))
        .or_else(|| bundle.record.get("mitre_id"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();

    // 1. Comments on this record (matched by id or code, newest first)
    if !rec_id.is_empty() || !rec_code.is_empty() {
        let mut c_stmt = conn.prepare(
            "SELECT id, entity_type, entity_id, author, author_role, visibility, body, created_at
             FROM comments
             WHERE LOWER(entity_type) = LOWER(?1)
               AND (entity_id = ?2 OR (?3 != '' AND UPPER(entity_id) = UPPER(?3)))
             ORDER BY created_at DESC, rowid DESC",
        )?;
        bundle.comments = c_stmt
            .query_map(params![&bundle.kind, &rec_id, &rec_code], |r| {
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
    }

    // 2. Tasks linked directly to this record (or all program tasks when viewing a program)
    let kind_l = bundle.kind.to_lowercase();
    if kind_l == "program"
        && let Some(pid) = bundle.program_id.as_deref()
    {
        let mut t_stmt = conn.prepare(
            "SELECT id, program_id, title, kind, status, priority, owner, due_date, source_type, source_id, notes, created_at
             FROM tasks
             WHERE program_id = ?1
             ORDER BY CASE status WHEN 'Blocked' THEN 0 WHEN 'Open' THEN 1 WHEN 'In progress' THEN 2 ELSE 3 END, due_date ASC",
        )?;
        bundle.tasks = t_stmt
            .query_map([pid], map_task)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
    } else {
        let mut allowed_sources: HashSet<(String, String)> = HashSet::new();
        if !rec_id.is_empty() {
            allowed_sources.insert((kind_l.clone(), rec_id.to_uppercase()));
        }
        if !rec_code.is_empty() {
            allowed_sources.insert((kind_l.clone(), rec_code.to_uppercase()));
        }
        if matches!(kind_l.as_str(), "control" | "system" | "requirement") {
            for ev in &bundle.evidence {
                allowed_sources.insert(("evidence".into(), ev.id.to_uppercase()));
                if !ev.code.trim().is_empty() {
                    allowed_sources.insert(("evidence".into(), ev.code.trim().to_uppercase()));
                }
            }
            for fnd in &bundle.findings {
                allowed_sources.insert(("finding".into(), fnd.id.to_uppercase()));
            }
            for poam in &bundle.poam_items {
                allowed_sources.insert(("poam".into(), poam.id.to_uppercase()));
                if !poam.code.trim().is_empty() {
                    allowed_sources.insert(("poam".into(), poam.code.trim().to_uppercase()));
                }
            }
            for st in &bundle.stig_rules {
                allowed_sources.insert(("stig".into(), st.id.to_uppercase()));
                if !st.rule_id.trim().is_empty() {
                    allowed_sources.insert(("stig".into(), st.rule_id.trim().to_uppercase()));
                }
                if !st.vuln_id.trim().is_empty() {
                    allowed_sources.insert(("stig".into(), st.vuln_id.trim().to_uppercase()));
                }
            }
        }

        if !allowed_sources.is_empty() {
            let all_tasks: Vec<Task> = if let Some(pid) = bundle.program_id.as_deref() {
                let mut t_stmt = conn.prepare(
                    "SELECT id, program_id, title, kind, status, priority, owner, due_date, source_type, source_id, notes, created_at
                     FROM tasks
                     WHERE program_id = ?1
                     ORDER BY CASE status WHEN 'Blocked' THEN 0 WHEN 'Open' THEN 1 WHEN 'In progress' THEN 2 ELSE 3 END, due_date ASC",
                )?;
                t_stmt
                    .query_map([pid], map_task)?
                    .collect::<rusqlite::Result<Vec<_>>>()?
            } else {
                let mut t_stmt = conn.prepare(
                    "SELECT id, program_id, title, kind, status, priority, owner, due_date, source_type, source_id, notes, created_at
                     FROM tasks
                     ORDER BY CASE status WHEN 'Blocked' THEN 0 WHEN 'Open' THEN 1 WHEN 'In progress' THEN 2 ELSE 3 END, due_date ASC",
                )?;
                t_stmt
                    .query_map([], map_task)?
                    .collect::<rusqlite::Result<Vec<_>>>()?
            };

            bundle.tasks = all_tasks
                .into_iter()
                .filter(|t| {
                    if let (Some(st), Some(sid)) = (
                        t.source_type.as_deref().map(str::trim),
                        t.source_id.as_deref().map(str::trim),
                    ) {
                        !st.is_empty()
                            && !sid.is_empty()
                            && allowed_sources.contains(&(st.to_lowercase(), sid.to_uppercase()))
                    } else {
                        false
                    }
                })
                .collect();
        }
    }

    // 3. Merge direct comment/task/entity audit events (even if program_id was NULL) & sort newest first
    let mut seen_event_ids: HashSet<i64> = bundle.audit_events.iter().map(|e| e.id).collect();
    let task_ids: HashSet<String> = bundle.tasks.iter().map(|t| t.id.clone()).collect();
    let mut a_stmt = conn.prepare(
        "SELECT id, actor, action, entity_type, entity_id, program_id, summary, created_at
         FROM audit_events
         ORDER BY id DESC
         LIMIT 250",
    )?;
    let recent = a_stmt
        .query_map([], map_audit)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    for ev in recent {
        if seen_event_ids.contains(&ev.id) {
            continue;
        }
        let matches_entity = ev.entity_type.eq_ignore_ascii_case(&bundle.kind)
            && ((!rec_id.is_empty() && ev.entity_id.eq_ignore_ascii_case(&rec_id))
                || (!rec_code.is_empty() && ev.entity_id.eq_ignore_ascii_case(&rec_code)));
        let matches_task =
            ev.entity_type.eq_ignore_ascii_case("task") && task_ids.contains(&ev.entity_id);
        if matches_entity || matches_task {
            seen_event_ids.insert(ev.id);
            bundle.audit_events.push(ev);
        }
    }
    bundle
        .audit_events
        .sort_by(|a, b| b.created_at.cmp(&a.created_at).then_with(|| b.id.cmp(&a.id)));
    bundle.audit_events.truncate(40);

    Ok(())
}

fn load_control_extras(conn: &Connection, ctl: &Control) -> AppResult<serde_json::Value> {
    let ref_ctl = conn
        .query_row(
            "SELECT code, family, title, is_enhancement, parent_code, statement, guidance,
                    implementation_level, withdrawn, examine_objects, interview_objects, test_objects
             FROM ref_controls WHERE UPPER(code) = UPPER(?1) LIMIT 1",
            [&ctl.code],
            |r| {
                Ok(serde_json::json!({
                    "code": r.get::<_, String>(0)?,
                    "family": r.get::<_, String>(1)?,
                    "title": r.get::<_, String>(2)?,
                    "is_enhancement": r.get::<_, i64>(3)? != 0,
                    "parent_code": r.get::<_, String>(4)?,
                    "statement": r.get::<_, String>(5)?,
                    "guidance": r.get::<_, String>(6)?,
                    "implementation_level": r.get::<_, String>(7)?,
                    "withdrawn": r.get::<_, i64>(8)? != 0,
                    "examine_objects": r.get::<_, String>(9)?,
                    "interview_objects": r.get::<_, String>(10)?,
                    "test_objects": r.get::<_, String>(11)?,
                }))
            },
        )
        .optional()?;

    let mut p_stmt = conn.prepare(
        "SELECT rp.param_id, rp.label, rp.guidelines, rp.select_choices_json, rp.select_how_many,
                COALESCE(ppv.value_text, '') as value_text, COALESCE(ppv.updated_by, '') as updated_by
         FROM ref_parameters rp
         LEFT JOIN program_parameter_values ppv
           ON ppv.param_id = rp.param_id AND ppv.program_id = ?1
         WHERE UPPER(rp.control_code) = UPPER(?2)
         ORDER BY rp.param_id",
    )?;
    let parameters: Vec<serde_json::Value> = p_stmt
        .query_map(params![&ctl.program_id, &ctl.code], |r| {
            let choices_raw: String = r.get(3)?;
            Ok(serde_json::json!({
                "param_id": r.get::<_, String>(0)?,
                "label": r.get::<_, String>(1)?,
                "guidelines": r.get::<_, String>(2)?,
                "select_choices": serde_json::from_str::<Vec<String>>(&choices_raw).unwrap_or_default(),
                "select_how_many": r.get::<_, String>(4)?,
                "value_text": r.get::<_, String>(5)?,
                "updated_by": r.get::<_, String>(6)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut o_stmt = conn.prepare(
        "SELECT ro.part_id, ro.label, ro.prose, ro.methods,
                COALESCE(ad.determination, 'Not assessed') as determination,
                COALESCE(ad.examine_notes, '') as examine_notes,
                COALESCE(ad.interview_notes, '') as interview_notes,
                COALESCE(ad.test_notes, '') as test_notes,
                COALESCE(ad.assessed_by, '') as assessed_by,
                COALESCE(ad.assessed_at, '') as assessed_at
         FROM ref_objectives ro
         LEFT JOIN assessment_determinations ad
           ON ad.objective_id = ro.part_id AND ad.program_id = ?1
         WHERE UPPER(ro.control_code) = UPPER(?2)
         ORDER BY ro.part_id",
    )?;
    let objectives: Vec<serde_json::Value> = o_stmt
        .query_map(params![&ctl.program_id, &ctl.code], |r| {
            Ok(serde_json::json!({
                "part_id": r.get::<_, String>(0)?,
                "label": r.get::<_, String>(1)?,
                "prose": r.get::<_, String>(2)?,
                "methods": r.get::<_, String>(3)?,
                "determination": r.get::<_, String>(4)?,
                "examine_notes": r.get::<_, String>(5)?,
                "interview_notes": r.get::<_, String>(6)?,
                "test_notes": r.get::<_, String>(7)?,
                "assessed_by": r.get::<_, String>(8)?,
                "assessed_at": r.get::<_, String>(9)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut comp_stmt = conn.prepare(
        "SELECT cci.id, cci.system_id, COALESCE(s.code, ''), COALESCE(s.name, ''), cci.status, cci.narrative, cci.owner, cci.updated_at
         FROM component_control_implementations cci
         LEFT JOIN systems s ON s.id = cci.system_id
         WHERE cci.control_id = ?1
         ORDER BY s.code",
    )?;
    let component_implementations: Vec<serde_json::Value> = comp_stmt
        .query_map([&ctl.id], |r| {
            Ok(serde_json::json!({
                "id": r.get::<_, String>(0)?,
                "system_id": r.get::<_, String>(1)?,
                "system_code": r.get::<_, String>(2)?,
                "system_name": r.get::<_, String>(3)?,
                "status": r.get::<_, String>(4)?,
                "narrative": r.get::<_, String>(5)?,
                "owner": r.get::<_, String>(6)?,
                "updated_at": r.get::<_, String>(7)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut cci_stmt = conn.prepare(
        "SELECT cci_id, definition, cci_type FROM ref_ccis WHERE UPPER(control_code) = UPPER(?1) ORDER BY cci_id",
    )?;
    let ccis: Vec<serde_json::Value> = cci_stmt
        .query_map([&ctl.code], |r| {
            Ok(serde_json::json!({
                "cci_id": r.get::<_, String>(0)?,
                "definition": r.get::<_, String>(1)?,
                "cci_type": r.get::<_, String>(2)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut res_stmt = conn.prepare(
        "SELECT rl.technique_code, COALESCE(rt.title, rl.technique_code), rl.approach_code, rl.approach_title, rl.relation
         FROM ref_resiliency_links rl
         LEFT JOIN ref_resiliency_techniques rt ON rt.code = rl.technique_code
         WHERE UPPER(rl.control_code) = UPPER(?1)
         ORDER BY rt.ordinal, rl.approach_code",
    )?;
    let resiliency_links: Vec<serde_json::Value> = res_stmt
        .query_map([&ctl.code], |r| {
            Ok(serde_json::json!({
                "technique_code": r.get::<_, String>(0)?,
                "technique_title": r.get::<_, String>(1)?,
                "approach_code": r.get::<_, String>(2)?,
                "approach_title": r.get::<_, String>(3)?,
                "relation": r.get::<_, String>(4)?,
            }))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let (provider_id, tailoring_rationale): (String, String) = conn
        .query_row(
            "SELECT provider_id, tailoring_rationale FROM controls WHERE id = ?1",
            [&ctl.id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap_or_default();

    let provider = if !provider_id.is_empty() {
        conn.query_row(
            "SELECT id, code, name, provider_type, status, ato_expires, owner FROM common_providers WHERE id = ?1 OR UPPER(code) = UPPER(?1) LIMIT 1",
            [&provider_id],
            |r| {
                Ok(serde_json::json!({
                    "id": r.get::<_, String>(0)?,
                    "code": r.get::<_, String>(1)?,
                    "name": r.get::<_, String>(2)?,
                    "provider_type": r.get::<_, String>(3)?,
                    "status": r.get::<_, String>(4)?,
                    "ato_expires": r.get::<_, String>(5)?,
                    "owner": r.get::<_, String>(6)?,
                }))
            },
        )
        .optional()?
    } else {
        None
    };

    Ok(serde_json::json!({
        "ref_control": ref_ctl,
        "parameters": parameters,
        "objectives": objectives,
        "component_implementations": component_implementations,
        "ccis": ccis,
        "resiliency_links": resiliency_links,
        "provider_id": provider_id,
        "provider": provider,
        "tailoring_rationale": tailoring_rationale,
    }))
}
