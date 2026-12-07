use rusqlite::{params, Connection};
use serde_json::Value;

use crate::error::AppResult;
use crate::models::{
    AuditEvent, Control, ControlPosture, Evidence, Finding, LifecycleGate, PoamItem, Program,
    ProgramAdoptedProduct, ProgramOverview, ProgramSummaryRow, Requirement, Risk, SearchResult,
    SspRevision, SspSection, StigRule, SystemBoundaryRollup, SystemRecord, TraceChain,
};
use crate::state::now_iso;

pub fn canonical_control_family(code_or_family: &str) -> &'static str {
    let s = code_or_family.trim().to_uppercase();
    let prefix = s.split(['-', '(', ' ']).next().unwrap_or("");
    match prefix {
        "AC" => return "Access Control",
        "AT" => return "Awareness and Training",
        "AU" => return "Audit and Accountability",
        "CA" => return "Assessment, Authorization, and Monitoring",
        "CM" => return "Configuration Management",
        "CP" => return "Contingency Planning",
        "IA" => return "Identification and Authentication",
        "IR" => return "Incident Response",
        "MA" => return "Maintenance",
        "MP" => return "Media Protection",
        "PE" => return "Physical and Environmental Protection",
        "PL" => return "Planning",
        "PM" => return "Program Management",
        "PS" => return "Personnel Security",
        "PT" => return "PII Processing and Transparency",
        "RA" => return "Risk Assessment",
        "SA" => return "System and Services Acquisition",
        "SC" => return "System and Communications Protection",
        "SI" => return "System and Information Integrity",
        "SR" => return "Supply Chain Risk Management",
        _ => {}
    }
    let norm = s.replace('&', "AND");
    match norm.as_str() {
        "ACCESS CONTROL" => "Access Control",
        "AWARENESS AND TRAINING" => "Awareness and Training",
        "AUDIT AND ACCOUNTABILITY" => "Audit and Accountability",
        "ASSESSMENT, AUTHORIZATION, AND MONITORING"
        | "ASSESSMENT AND AUTHORIZATION"
        | "SECURITY ASSESSMENT AND AUTHORIZATION" => "Assessment, Authorization, and Monitoring",
        "CONFIGURATION MANAGEMENT" => "Configuration Management",
        "CONTINGENCY PLANNING" => "Contingency Planning",
        "IDENTIFICATION AND AUTHENTICATION" => "Identification and Authentication",
        "INCIDENT RESPONSE" => "Incident Response",
        "MAINTENANCE" => "Maintenance",
        "MEDIA PROTECTION" => "Media Protection",
        "PHYSICAL AND ENVIRONMENTAL PROTECTION" => "Physical and Environmental Protection",
        "PLANNING" => "Planning",
        "PROGRAM MANAGEMENT" => "Program Management",
        "PERSONNEL SECURITY" => "Personnel Security",
        "PII PROCESSING AND TRANSPARENCY" => "PII Processing and Transparency",
        "RISK ASSESSMENT" => "Risk Assessment",
        "SYSTEM AND SERVICES ACQUISITION" => "System and Services Acquisition",
        "SYSTEM AND COMMUNICATIONS PROTECTION" => "System and Communications Protection",
        "SYSTEM AND INFORMATION INTEGRITY" => "System and Information Integrity",
        "SUPPLY CHAIN RISK MANAGEMENT" | "SUPPLY CHAIN" => "Supply Chain Risk Management",
        _ => "Program Control",
    }
}

pub fn sla_days_for_severity(severity: &str) -> i64 {
    match severity.to_lowercase().as_str() {
        "critical" | "cat i" => 15,
        "high" => 30,
        "moderate" | "medium" | "cat ii" => 90,
        _ => 180,
    }
}

pub fn sla_days_from_db(conn: &Connection, severity: &str) -> i64 {
    let raw: Option<String> = conn
        .query_row(
            "SELECT value_json FROM workspace_prefs
             WHERE key IN ('deadlines', 'deadlines_config')
             ORDER BY CASE key WHEN 'deadlines' THEN 0 ELSE 1 END
             LIMIT 1",
            [],
            |r| r.get(0),
        )
        .ok();
    if let Some(val) = raw.and_then(|s| serde_json::from_str::<Value>(&s).ok()) {
        let key = match severity.trim().to_lowercase().as_str() {
            "critical" | "cat i" => "critical_days",
            "high" => "high_days",
            "moderate" | "medium" | "cat ii" => "moderate_days",
            _ => "low_days",
        };
        if let Some(days) = val.get(key).and_then(|v| v.as_i64())
            && days > 0
        {
            return days;
        }
    }
    sla_days_for_severity(severity)
}

/// Produce a zero-padded natural sort key for NIST SP 800-53 control codes (e.g. `AC-2` < `AC-2(2)` < `AC-2(10)` < `AC-10`).
pub fn natural_control_sort_key(code: &str) -> String {
    let up = code.trim().to_uppercase();
    let (base, enh) = match up.find('(') {
        Some(idx) => {
            let b = &up[..idx];
            let rest = up[idx + 1..].trim_end_matches(')');
            let enh_num: u32 = rest.parse().unwrap_or(9999);
            (b, enh_num)
        }
        None => (up.as_str(), 0),
    };
    let mut parts = base.splitn(2, '-');
    let fam = parts.next().unwrap_or("");
    let num_raw = parts.next().unwrap_or("0");
    let num: u32 = num_raw
        .chars()
        .take_while(|c| c.is_ascii_digit())
        .collect::<String>()
        .parse()
        .unwrap_or(9999);
    let suffix: String = num_raw.chars().skip_while(|c| c.is_ascii_digit()).collect();
    format!("{fam:0<4}-{num:04}-{suffix:0<3}-{enh:04}")
}

/// Recalculate `controls.assessment_status` for unassessed / chain-derived controls in a program
/// based on mapped requirements and submitted/accepted evidence (preserving explicit assessor determinations).
pub fn recalculate_program_control_statuses(conn: &Connection, program_id: &str) -> AppResult<()> {
    let mut req_stmt = conn.prepare(
        "SELECT control_codes FROM requirements WHERE program_id = ?1",
    )?;
    let mut mapped_codes = std::collections::HashSet::<String>::new();
    for row in req_stmt.query_map([program_id], |r| r.get::<_, String>(0))? {
        let raw = row?;
        if let Ok(list) = serde_json::from_str::<Vec<String>>(&raw) {
            for c in list {
                let norm = c.trim().to_uppercase();
                if !norm.is_empty() {
                    mapped_codes.insert(norm);
                }
            }
        }
    }
    let mut req_map_stmt = conn.prepare(
        "SELECT DISTINCT UPPER(control_code) FROM requirement_control_mappings
         WHERE program_id = ?1 AND TRIM(control_code) != ''",
    )?;
    for row in req_map_stmt.query_map([program_id], |r| r.get::<_, String>(0))? {
        let norm = row?.trim().to_string();
        if !norm.is_empty() {
            mapped_codes.insert(norm);
        }
    }

    let mut ev_stmt = conn.prepare(
        "SELECT control_code FROM evidence WHERE program_id = ?1 AND TRIM(control_code) != ''",
    )?;
    let mut ev_codes = std::collections::HashSet::<String>::new();
    for row in ev_stmt.query_map([program_id], |r| r.get::<_, String>(0))? {
        for part in row?.split([',', ';']) {
            let norm = part.trim().to_uppercase();
            if !norm.is_empty() {
                ev_codes.insert(norm);
            }
        }
    }
    let mut cit_stmt = conn.prepare(
        "SELECT DISTINCT UPPER(control_code) FROM evidence_citations
         WHERE program_id = ?1 AND TRIM(control_code) != ''",
    )?;
    for row in cit_stmt.query_map([program_id], |r| r.get::<_, String>(0))? {
        let norm = row?.trim().to_string();
        if !norm.is_empty() {
            ev_codes.insert(norm);
        }
    }

    let mut ctl_stmt = conn.prepare(
        "SELECT id, code, assessment_status, responsibility FROM controls WHERE program_id = ?1",
    )?;
    let controls: Vec<(String, String, String, String)> = ctl_stmt
        .query_map([program_id], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let ts = now_iso();
    for (id, code, cur_asmt, resp) in controls {
        let low = cur_asmt.to_lowercase();
        let is_derived_rung = matches!(
            low.as_str(),
            "no requirement" | "no evidence" | "not assessed"
        );
        if !is_derived_rung {
            continue;
        }
        let upper = code.trim().to_uppercase();
        let next_asmt = if resp.eq_ignore_ascii_case("Inherited") {
            "Satisfied"
        } else if ev_codes.contains(&upper) {
            "Not assessed"
        } else if mapped_codes.contains(&upper) {
            "No evidence"
        } else {
            "No requirement"
        };
        if !cur_asmt.eq_ignore_ascii_case(next_asmt) {
            conn.execute(
                "UPDATE controls SET assessment_status = ?1, updated_at = ?2 WHERE id = ?3",
                params![next_asmt, ts, id],
            )?;
        }
    }
    Ok(())
}

pub fn map_program(r: &rusqlite::Row<'_>) -> rusqlite::Result<Program> {
    Ok(Program {
        id: r.get(0)?,
        code: r.get(1)?,
        name: r.get(2)?,
        host: r.get(3)?,
        acq_phase: r.get(4)?,
        rmf_step: r.get(5)?,
        confidentiality: r.get(6)?,
        integrity: r.get(7)?,
        availability: r.get(8)?,
        owner: r.get(9)?,
        status: r.get(10)?,
        description: r.get(11)?,
        archived: r.get::<_, i64>(12)? != 0,
        created_at: r.get(13)?,
        updated_at: r.get(14)?,
        business_line: r.get(15).unwrap_or_default(),
        sponsor: r.get(16).unwrap_or_default(),
        start_date: r.get(17).unwrap_or_default(),
        target_date: r.get(18).unwrap_or_default(),
    })
}

pub fn map_system(r: &rusqlite::Row<'_>) -> rusqlite::Result<SystemRecord> {
    Ok(SystemRecord {
        id: r.get(0)?,
        program_id: r.get(1)?,
        code: r.get(2)?,
        name: r.get(3)?,
        kind: r.get(4)?,
        baseline_name: r.get(5)?,
        owner: r.get(6)?,
        status: r.get(7)?,
        description: r.get(8)?,
        created_at: r.get(9)?,
        boundary_status: r.get(10).unwrap_or_else(|_| "In Boundary".into()),
        parent_system_id: r.get(11).unwrap_or_default(),
        product_id: r.get(12).unwrap_or_default(),
        assessment_status: r.get(13).unwrap_or_else(|_| "In Assessment".into()),
    })
}

pub fn map_control(r: &rusqlite::Row<'_>) -> rusqlite::Result<Control> {
    Ok(Control {
        id: r.get(0)?,
        program_id: r.get(1)?,
        code: r.get(2)?,
        title: r.get(3)?,
        family: r.get(4)?,
        baseline_status: r.get(5)?,
        implementation_status: r.get(6)?,
        assessment_status: r.get(7)?,
        responsibility: r.get(8)?,
        owner: r.get(9)?,
        narrative: r.get(10)?,
        parameter_values: r.get(11)?,
        updated_at: r.get(12)?,
    })
}

pub fn map_requirement(r: &rusqlite::Row<'_>) -> rusqlite::Result<Requirement> {
    let raw_ctls: String = r.get(6)?;
    let control_codes: Vec<String> = serde_json::from_str(&raw_ctls).unwrap_or_default();
    Ok(Requirement {
        id: r.get(0)?,
        program_id: r.get(1)?,
        code: r.get(2)?,
        title: r.get(3)?,
        statement: r.get(4)?,
        allocated_to: r.get(5)?,
        control_codes,
        owner: r.get(7)?,
        status: r.get(8)?,
        created_at: r.get(9)?,
        origin: r.get(10).unwrap_or_else(|_| "Customer-specific".into()),
    })
}

pub fn map_evidence(r: &rusqlite::Row<'_>) -> rusqlite::Result<Evidence> {
    Ok(Evidence {
        id: r.get(0)?,
        program_id: r.get(1)?,
        code: r.get(2)?,
        title: r.get(3)?,
        kind: r.get(4)?,
        requirement_code: r.get(5)?,
        control_code: r.get(6)?,
        owner: r.get(7)?,
        status: r.get(8)?,
        file_id: r.get(9)?,
        file_name: r.get(10)?,
        collected_at: r.get(11)?,
        renew_by: r.get(12)?,
        review_note: r.get(13)?,
        reviewed_by: r.get(14)?,
        reviewed_at: r.get(15)?,
        source_system: r
            .get::<_, String>(16)
            .ok()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Local".into()),
        external_id: r.get::<_, String>(17).unwrap_or_default(),
        external_url: r.get::<_, String>(18).unwrap_or_default(),
        content_preview: r.get::<_, String>(19).unwrap_or_default(),
        diagram_spec_json: r.get::<_, String>(20).unwrap_or_default(),
    })
}

pub fn map_finding(r: &rusqlite::Row<'_>) -> rusqlite::Result<Finding> {
    Ok(Finding {
        id: r.get(0)?,
        program_id: r.get(1)?,
        assessment_id: r.get(2)?,
        title: r.get(3)?,
        kind: r.get(4)?,
        severity: r.get(5)?,
        control_code: r.get(6)?,
        asset: r.get(7)?,
        status: r.get(8)?,
        owner: r.get(9)?,
        due_date: r.get(10)?,
        description: r.get(11)?,
        created_at: r.get(12)?,
        deactivated_reason: r.get(13).unwrap_or_default(),
        reactivate_on: r.get(14).unwrap_or_default(),
        system_id: r.get(15).unwrap_or_default(),
    })
}

pub fn map_stig(r: &rusqlite::Row<'_>) -> rusqlite::Result<StigRule> {
    Ok(StigRule {
        id: r.get(0)?,
        program_id: r.get(1)?,
        system_id: r.get(2)?,
        rule_id: r.get(3)?,
        vuln_id: r.get(4)?,
        severity: r.get(5)?,
        title: r.get(6)?,
        control_code: r.get(7)?,
        status: r.get(8)?,
        finding_details: r.get(9)?,
        comments: r.get(10)?,
        updated_at: r.get(11)?,
    })
}

pub fn map_risk(r: &rusqlite::Row<'_>) -> rusqlite::Result<Risk> {
    Ok(Risk {
        id: r.get(0)?,
        program_id: r.get(1)?,
        title: r.get(2)?,
        severity: r.get(3)?,
        likelihood: r.get(4)?,
        impact: r.get(5)?,
        status: r.get(6)?,
        owner: r.get(7)?,
        control_code: r.get(8)?,
        finding_id: r.get(9)?,
        poam_id: r.get(10)?,
        due_date: r.get(11)?,
        ao_decision: r.get(12)?,
        rationale: r.get(13)?,
        created_at: r.get(14)?,
        response: r.get(15).unwrap_or_else(|_| "Mitigate".into()),
        accepted_until: r.get(16).unwrap_or_default(),
    })
}

pub fn map_poam(r: &rusqlite::Row<'_>) -> rusqlite::Result<PoamItem> {
    Ok(PoamItem {
        id: r.get(0)?,
        program_id: r.get(1)?,
        code: r.get(2)?,
        title: r.get(3)?,
        control_code: r.get(4)?,
        finding_id: r.get(5)?,
        severity: r.get(6)?,
        status: r.get(7)?,
        owner: r.get(8)?,
        due_date: r.get(9)?,
        milestones: r.get(10)?,
        resources: r.get(11)?,
        created_at: r.get(12)?,
    })
}

pub fn map_gate(r: &rusqlite::Row<'_>) -> rusqlite::Result<LifecycleGate> {
    Ok(LifecycleGate {
        id: r.get(0)?,
        program_id: r.get(1)?,
        seq: r.get(2)?,
        code: r.get(3)?,
        name: r.get(4)?,
        phase: r.get(5)?,
        status: r.get(6)?,
        owner: r.get(7)?,
        due_date: r.get(8)?,
        decided_by: r.get(9)?,
        decided_at: r.get(10)?,
        decision_type: r.get(11)?,
        conditions: r.get(12)?,
        criteria_json: r.get(13)?,
    })
}

pub fn map_audit(r: &rusqlite::Row<'_>) -> rusqlite::Result<AuditEvent> {
    Ok(AuditEvent {
        id: r.get(0)?,
        actor: r.get(1)?,
        action: r.get(2)?,
        entity_type: r.get(3)?,
        entity_id: r.get(4)?,
        program_id: r.get(5)?,
        summary: r.get(6)?,
        created_at: r.get(7)?,
    })
}

/// Compute rolled-up control posture counts for a program.
pub fn compute_posture(conn: &Connection, program_id: &str) -> AppResult<ControlPosture> {
    let mut stmt = conn.prepare(
        "SELECT implementation_status, assessment_status FROM controls WHERE program_id = ?1",
    )?;
    let mut posture = ControlPosture {
        total: 0,
        satisfied: 0,
        partial: 0,
        other_than_satisfied: 0,
        not_assessed: 0,
        no_evidence: 0,
        no_requirement: 0,
        implemented: 0,
    };
    let rows = stmt.query_map([program_id], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
    })?;
    for row in rows {
        let (imp, asmt) = row?;
        posture.total += 1;
        if imp.eq_ignore_ascii_case("Implemented") {
            posture.implemented += 1;
        }
        match asmt.to_lowercase().as_str() {
            "satisfied" => posture.satisfied += 1,
            "partially satisfied" => posture.partial += 1,
            "other than satisfied" => posture.other_than_satisfied += 1,
            "not assessed" => posture.not_assessed += 1,
            "no evidence" => posture.no_evidence += 1,
            _ => posture.no_requirement += 1,
        }
    }
    Ok(posture)
}

pub fn load_program_summaries(conn: &Connection, include_archived: bool) -> AppResult<Vec<ProgramSummaryRow>> {
    let sql = if include_archived {
        "SELECT id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at, business_line, sponsor, start_date, target_date
         FROM programs ORDER BY CASE WHEN id='PRG-1090' THEN 0 ELSE 1 END, created_at DESC"
    } else {
        "SELECT id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at, business_line, sponsor, start_date, target_date
         FROM programs WHERE archived = 0 ORDER BY CASE WHEN id='PRG-1090' THEN 0 ELSE 1 END, created_at DESC"
    };
    let mut stmt = conn.prepare(sql)?;
    let programs = stmt
        .query_map([], map_program)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut out = Vec::with_capacity(programs.len());
    for p in programs {
        let posture = compute_posture(conn, &p.id)?;
        let open_findings: i64 = conn.query_row(
            "SELECT COUNT(*) FROM findings WHERE program_id = ?1 AND status != 'Closed'",
            [&p.id],
            |r| r.get(0),
        )?;
        let open_poam: i64 = conn.query_row(
            "SELECT COUNT(*) FROM poam_items WHERE program_id = ?1 AND status != 'Completed'",
            [&p.id],
            |r| r.get(0),
        )?;
        let open_risks: i64 = conn.query_row(
            "SELECT COUNT(*) FROM risks WHERE program_id = ?1 AND status NOT IN ('Closed', 'Accepted')",
            [&p.id],
            |r| r.get(0),
        )?;
        let systems_count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM systems WHERE program_id = ?1",
            [&p.id],
            |r| r.get(0),
        )?;
        let next_gate = conn
            .query_row(
                "SELECT id, program_id, seq, code, name, phase, status, owner, due_date, decided_by, decided_at, decision_type, conditions, criteria_json
                 FROM lifecycle_gates WHERE program_id = ?1 AND status != 'Approved' ORDER BY seq ASC LIMIT 1",
                [&p.id],
                map_gate,
            )
            .ok();
        let adopted_products = {
            let mut pst = conn.prepare(
                "SELECT DISTINCT COALESCE(pr.code, pa.source_code),
                                 COALESCE(pr.name, pa.source_name),
                                 COALESCE(pr.business_line, '')
                 FROM program_adoptions pa
                 LEFT JOIN products pr ON pr.id = pa.source_id
                 WHERE pa.program_id = ?1 AND pa.source_kind = 'product'
                 ORDER BY 1 ASC",
            )?;
            let rows = pst.query_map([&p.id], |r| {
                Ok(ProgramAdoptedProduct {
                    code: r.get(0)?,
                    name: r.get(1)?,
                    business_line: r.get(2)?,
                })
            })?;
            rows.collect::<rusqlite::Result<Vec<_>>>().unwrap_or_default()
        };
        out.push(ProgramSummaryRow {
            program: p,
            posture,
            open_findings,
            open_poam,
            open_risks,
            systems_count,
            next_gate,
            adopted_products,
        });
    }
    Ok(out)
}

pub fn load_system_boundary_rollups(
    conn: &Connection,
    program_id: &str,
) -> AppResult<Vec<SystemBoundaryRollup>> {
    let mut sys_stmt = conn.prepare(
        "SELECT id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status
         FROM systems WHERE program_id = ?1 ORDER BY CASE WHEN parent_system_id='' THEN 0 ELSE 1 END, created_at ASC",
    )?;
    let all_systems = sys_stmt
        .query_map([program_id], map_system)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut prod_map: std::collections::HashMap<String, (String, String)> =
        std::collections::HashMap::new();
    if let Ok(mut pst) = conn.prepare("SELECT id, code, name FROM products")
        && let Ok(rows) = pst.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })
    {
        for (pid, pcode, pname) in rows.flatten() {
            prod_map.insert(pid, (pcode, pname));
        }
    }

    let assets: Vec<(String, String, String, String)> = conn
        .prepare("SELECT id, code, name, system_id FROM inventory_assets WHERE program_id = ?1")?
        .query_map([program_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let sw_rows: Vec<(String, String, String, String)> = conn
        .prepare(
            "SELECT id, system_id, asset_id, sbom_status FROM lru_software_artifacts WHERE program_id = ?1",
        )?
        .query_map([program_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let pkg_cves: Vec<(String, String, String)> = conn
        .prepare(
            "SELECT software_id, cve_id, status FROM sbom_packages WHERE program_id = ?1 AND TRIM(cve_id) != ''",
        )?
        .query_map([program_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let findings_rows: Vec<(String, String, String)> = conn
        .prepare(
            "SELECT system_id, asset, status FROM findings WHERE program_id = ?1",
        )?
        .query_map([program_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let stig_rows: Vec<(String, String)> = conn
        .prepare("SELECT system_id, status FROM stig_rules WHERE program_id = ?1")?
        .query_map([program_id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let impl_rows: Vec<(String, String)> = conn
        .prepare("SELECT system_id, status FROM component_control_implementations WHERE program_id = ?1")?
        .query_map([program_id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let asmt_links: Vec<(String, String, i64, i64)> = conn
        .prepare(
            "SELECT a_sys.system_id, a.title, a_sys.controls_assessed, a_sys.controls_satisfied
             FROM assessment_systems a_sys
             JOIN assessments a ON a.id = a_sys.assessment_id
             WHERE a_sys.program_id = ?1
             ORDER BY a.window_start DESC",
        )?
        .query_map([program_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let posture = compute_posture(conn, program_id)?;

    let roots: Vec<&SystemRecord> = all_systems
        .iter()
        .filter(|s| s.parent_system_id.trim().is_empty())
        .collect();
    let root_count = roots.len();

    let mut out = Vec::with_capacity(roots.len());
    for root in roots {
        let mut scope_sys_ids: std::collections::HashSet<String> = std::collections::HashSet::new();
        scope_sys_ids.insert(root.id.clone());

        // Support nested children cleanly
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
        let subsystem_count = scope_sys_ids.len().saturating_sub(1) as i64;

        let mut scope_asset_ids: std::collections::HashSet<String> = std::collections::HashSet::new();
        let mut lru_tokens: Vec<String> = Vec::new();
        for (aid, acode, aname, asys) in &assets {
            if scope_sys_ids.contains(asys) || (root_count == 1 && asys.trim().is_empty()) {
                scope_asset_ids.insert(aid.clone());
                lru_tokens.push(acode.to_lowercase());
                lru_tokens.push(aname.to_lowercase());
            }
        }
        let lru_count = scope_asset_ids.len() as i64;

        let mut scope_sw_ids: std::collections::HashSet<String> = std::collections::HashSet::new();
        let mut sbom_verified_count = 0i64;
        for (swid, swsys, swaid, sbst) in &sw_rows {
            if scope_asset_ids.contains(swaid) || scope_sys_ids.contains(swsys) {
                scope_sw_ids.insert(swid.clone());
                if sbst.eq_ignore_ascii_case("Verified") {
                    sbom_verified_count += 1;
                }
            }
        }
        let software_count = scope_sw_ids.len() as i64;

        let cve_open_count = pkg_cves
            .iter()
            .filter(|(swid, _, pst)| {
                scope_sw_ids.contains(swid)
                    && !matches!(pst.to_lowercase().as_str(), "clean" | "mitigated" | "patched")
            })
            .count() as i64;

        let open_findings_count = findings_rows
            .iter()
            .filter(|(fsid, fasset, fst)| {
                if matches!(fst.to_lowercase().as_str(), "closed" | "fixed" | "deactivated") {
                    return false;
                }
                if !fsid.trim().is_empty() {
                    return scope_sys_ids.contains(fsid);
                }
                let fa = fasset.to_lowercase();
                !fa.is_empty()
                    && (fa.contains(&root.code.to_lowercase())
                        || lru_tokens.iter().any(|t| !t.is_empty() && fa.contains(t)))
            })
            .count() as i64;

        let stig_open_count = stig_rows
            .iter()
            .filter(|(ssid, st)| {
                st.eq_ignore_ascii_case("Open")
                    && (scope_sys_ids.contains(ssid) || (root_count == 1 && ssid.trim().is_empty()))
            })
            .count() as i64;

        let mut sys_impl_total = 0i64;
        let mut sys_impl_sat = 0i64;
        for (isid, ist) in &impl_rows {
            if scope_sys_ids.contains(isid) {
                sys_impl_total += 1;
                if ist.eq_ignore_ascii_case("Implemented") || ist.eq_ignore_ascii_case("Satisfied") {
                    sys_impl_sat += 1;
                }
            }
        }

        let mut active_assessments = Vec::new();
        let mut asmt_assessed = 0i64;
        let mut asmt_sat = 0i64;
        for (asid, atitle, ca, cs) in &asmt_links {
            if scope_sys_ids.contains(asid) {
                if !active_assessments.contains(atitle) {
                    active_assessments.push(atitle.clone());
                }
                if *ca > asmt_assessed {
                    asmt_assessed = *ca;
                    asmt_sat = *cs;
                }
            }
        }

        let (controls_total, controls_satisfied) = if asmt_assessed > 0 {
            (asmt_assessed, asmt_sat)
        } else if sys_impl_total > 0 {
            (sys_impl_total, sys_impl_sat)
        } else {
            (posture.total, posture.satisfied)
        };

        let (product_code, product_name) = prod_map
            .get(&root.product_id)
            .cloned()
            .unwrap_or_default();

        out.push(SystemBoundaryRollup {
            system_id: root.id.clone(),
            code: root.code.clone(),
            name: root.name.clone(),
            kind: root.kind.clone(),
            owner: root.owner.clone(),
            status: root.status.clone(),
            boundary_status: root.boundary_status.clone(),
            assessment_status: root.assessment_status.clone(),
            product_id: root.product_id.clone(),
            product_code,
            product_name,
            subsystem_count,
            lru_count,
            software_count,
            sbom_verified_count,
            cve_open_count,
            open_findings_count,
            stig_open_count,
            controls_total,
            controls_satisfied,
            active_assessments,
        });
    }

    Ok(out)
}

pub fn build_program_overview(conn: &Connection, program_id: &str) -> AppResult<ProgramOverview> {
    let program = conn.query_row(
        "SELECT id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at, business_line, sponsor, start_date, target_date
         FROM programs WHERE id = ?1 OR code = ?1",
        [program_id],
        map_program,
    )?;
    let pid = program.id.clone();
    let posture = compute_posture(conn, &pid)?;

    let mut sys_stmt = conn.prepare(
        "SELECT id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, boundary_status, parent_system_id, product_id, assessment_status
         FROM systems WHERE program_id = ?1 ORDER BY CASE WHEN parent_system_id='' THEN 0 ELSE 1 END, created_at ASC",
    )?;
    let systems = sys_stmt
        .query_map([&pid], map_system)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let system_rollups = load_system_boundary_rollups(conn, &pid)?;

    let next_gate = conn
        .query_row(
            "SELECT id, program_id, seq, code, name, phase, status, owner, due_date, decided_by, decided_at, decision_type, conditions, criteria_json
             FROM lifecycle_gates WHERE program_id = ?1 AND status != 'Approved' ORDER BY seq ASC LIMIT 1",
            [&pid],
            map_gate,
        )
        .ok();

    let open_findings: i64 = conn.query_row(
        "SELECT COUNT(*) FROM findings WHERE program_id = ?1 AND status != 'Closed'",
        [&pid],
        |r| r.get(0),
    )?;
    let open_poam: i64 = conn.query_row(
        "SELECT COUNT(*) FROM poam_items WHERE program_id = ?1 AND status != 'Completed'",
        [&pid],
        |r| r.get(0),
    )?;
    let open_risks: i64 = conn.query_row(
        "SELECT COUNT(*) FROM risks WHERE program_id = ?1 AND status NOT IN ('Closed', 'Accepted')",
        [&pid],
        |r| r.get(0),
    )?;
    let pending_evidence: i64 = conn.query_row(
        "SELECT COUNT(*) FROM evidence WHERE program_id = ?1 AND status IN ('Pending review', 'Needs revision')",
        [&pid],
        |r| r.get(0),
    )?;
    let requirements_count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM requirements WHERE program_id = ?1",
        [&pid],
        |r| r.get(0),
    )?;
    let stig_open: i64 = conn.query_row(
        "SELECT COUNT(*) FROM stig_rules WHERE program_id = ?1 AND status = 'Open'",
        [&pid],
        |r| r.get(0),
    )?;

    let mut act_stmt = conn.prepare(
        "SELECT id, actor, action, entity_type, entity_id, program_id, summary, created_at
         FROM audit_events WHERE program_id = ?1 OR program_id IS NULL ORDER BY id DESC LIMIT 12",
    )?;
    let recent_activity = act_stmt
        .query_map([&pid], map_audit)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(ProgramOverview {
        program,
        posture,
        systems,
        system_rollups,
        next_gate,
        open_findings,
        open_poam,
        open_risks,
        pending_evidence,
        requirements_count,
        stig_open,
        recent_activity,
    })
}

pub fn build_trace_chain(conn: &Connection, program_id: &str, code: &str) -> AppResult<TraceChain> {
    let control = conn.query_row(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE program_id = ?1 AND UPPER(code) = UPPER(?2)",
        params![program_id, code],
        map_control,
    )?;

    let mut req_map_stmt = conn.prepare(
        "SELECT requirement_id FROM requirement_control_mappings WHERE program_id = ?1 AND UPPER(control_code) = UPPER(?2)",
    )?;
    let mapped_req_ids: std::collections::HashSet<String> = req_map_stmt
        .query_map(params![program_id, &control.code], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<std::collections::HashSet<_>>>()?;

    let mut req_stmt = conn.prepare(
        "SELECT id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at, origin
         FROM requirements WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let all_reqs = req_stmt
        .query_map([program_id], map_requirement)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let requirements: Vec<Requirement> = all_reqs
        .into_iter()
        .filter(|rq| {
            mapped_req_ids.contains(&rq.id)
                || rq
                    .control_codes
                    .iter()
                    .any(|c| c.trim().eq_ignore_ascii_case(&control.code))
        })
        .collect();

    let mut cit_stmt = conn.prepare(
        "SELECT evidence_id FROM evidence_citations WHERE program_id = ?1 AND UPPER(control_code) = UPPER(?2)",
    )?;
    let cited_ev_ids: std::collections::HashSet<String> = cit_stmt
        .query_map(params![program_id, &control.code], |r| r.get::<_, String>(0))?
        .collect::<rusqlite::Result<std::collections::HashSet<_>>>()?;

    let mut ev_stmt = conn.prepare(
        "SELECT id, program_id, code, title, kind, requirement_code, control_code, owner, status, file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at, source_system, external_id, external_url, content_preview, diagram_spec_json
         FROM evidence WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let all_ev = ev_stmt
        .query_map([program_id], map_evidence)?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    let evidence: Vec<Evidence> = all_ev
        .into_iter()
        .filter(|ev| {
            cited_ev_ids.contains(&ev.id)
                || ev
                    .control_code
                    .split([',', ';'])
                    .any(|c| c.trim().eq_ignore_ascii_case(&control.code))
        })
        .collect();

    let mut fn_stmt = conn.prepare(
        "SELECT id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at, deactivated_reason, reactivate_on
         FROM findings WHERE program_id = ?1 AND UPPER(control_code) = UPPER(?2) ORDER BY created_at DESC",
    )?;
    let findings = fn_stmt
        .query_map(params![program_id, &control.code], map_finding)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut p_stmt = conn.prepare(
        "SELECT id, program_id, code, title, control_code, finding_id, severity, status, owner, due_date, milestones, resources, created_at
         FROM poam_items WHERE program_id = ?1 AND UPPER(control_code) = UPPER(?2) ORDER BY code ASC",
    )?;
    let poam_items = p_stmt
        .query_map(params![program_id, &control.code], map_poam)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut r_stmt = conn.prepare(
        "SELECT id, program_id, title, severity, likelihood, impact, status, owner, control_code, finding_id, poam_id, due_date, ao_decision, rationale, created_at, response, accepted_until
         FROM risks WHERE program_id = ?1 AND UPPER(control_code) = UPPER(?2) ORDER BY created_at DESC",
    )?;
    let risks = r_stmt
        .query_map(params![program_id, &control.code], map_risk)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut s_stmt = conn.prepare(
        "SELECT id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status, finding_details, comments, updated_at
         FROM stig_rules WHERE program_id = ?1 AND UPPER(control_code) = UPPER(?2) ORDER BY vuln_id ASC",
    )?;
    let stig_rules = s_stmt
        .query_map(params![program_id, &control.code], map_stig)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(TraceChain {
        control,
        requirements,
        evidence,
        findings,
        poam_items,
        risks,
        stig_rules,
    })
}

pub fn search_workspace(conn: &Connection, query: &str) -> AppResult<Vec<SearchResult>> {
    let q = query.trim();
    if q.is_empty() {
        return Ok(vec![]);
    }
    let pat = format!("%{q}%");
    let mut results = Vec::new();

    let mut p_stmt = conn.prepare(
        "SELECT id, code, name, acq_phase, status FROM programs WHERE archived = 0 AND (code LIKE ?1 OR name LIKE ?1 OR host LIKE ?1) LIMIT 8",
    )?;
    for row in p_stmt.query_map([&pat], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
        ))
    })? {
        let (id, code, name, phase, status) = row?;
        results.push(SearchResult {
            kind: "Program".into(),
            id: code.clone(),
            title: format!("{code} · {name}"),
            subtitle: format!("Phase: {phase}"),
            route: format!("/p/{code}/overview"),
            status: Some(status),
            program_id: Some(id),
            program_code: Some(code),
        });
    }

    let mut c_stmt = conn.prepare(
        "SELECT c.id, c.program_id, p.code, c.code, c.title, c.family, c.assessment_status
         FROM controls c JOIN programs p ON p.id = c.program_id
         WHERE p.archived = 0 AND (c.code LIKE ?1 OR c.title LIKE ?1 OR c.narrative LIKE ?1)
         ORDER BY CASE WHEN c.program_id = 'PRG-1090' THEN 0 ELSE 1 END, c.code ASC
         LIMIT 12",
    )?;
    for row in c_stmt.query_map([&pat], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, String>(6)?,
        ))
    })? {
        let (_id, pid, pcode, code, title, family, status) = row?;
        results.push(SearchResult {
            kind: "Control".into(),
            id: code.clone(),
            title: format!("{code} · {title}"),
            subtitle: format!("{pcode} · {family}"),
            route: format!("/p/{pcode}/controls/{code}"),
            status: Some(status),
            program_id: Some(pid),
            program_code: Some(pcode),
        });
    }

    let mut r_stmt = conn.prepare(
        "SELECT r.id, r.program_id, p.code, r.code, r.title, r.allocated_to, r.status
         FROM requirements r JOIN programs p ON p.id = r.program_id
         WHERE p.archived = 0 AND (r.code LIKE ?1 OR r.title LIKE ?1 OR r.statement LIKE ?1)
         LIMIT 8",
    )?;
    for row in r_stmt.query_map([&pat], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, String>(6)?,
        ))
    })? {
        let (id, pid, pcode, code, title, alloc, status) = row?;
        results.push(SearchResult {
            kind: "Requirement".into(),
            id: id.clone(),
            title: format!("{code} · {title}"),
            subtitle: format!("{pcode} · {alloc}"),
            route: format!("/p/{pcode}/requirements/{id}"),
            status: Some(status),
            program_id: Some(pid),
            program_code: Some(pcode),
        });
    }

    let mut e_stmt = conn.prepare(
        "SELECT e.id, e.program_id, p.code, e.code, e.title, e.kind, e.status
         FROM evidence e JOIN programs p ON p.id = e.program_id
         WHERE p.archived = 0 AND (e.code LIKE ?1 OR e.title LIKE ?1 OR e.file_name LIKE ?1)
         LIMIT 8",
    )?;
    for row in e_stmt.query_map([&pat], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, String>(6)?,
        ))
    })? {
        let (id, pid, pcode, code, title, kind, status) = row?;
        results.push(SearchResult {
            kind: "Evidence".into(),
            id: id.clone(),
            title: format!("{code} · {title}"),
            subtitle: format!("{pcode} · {kind}"),
            route: format!("/p/{pcode}/evidence/{id}"),
            status: Some(status),
            program_id: Some(pid),
            program_code: Some(pcode),
        });
    }

    let mut f_stmt = conn.prepare(
        "SELECT f.id, f.program_id, p.code, f.title, f.control_code, f.severity, f.status
         FROM findings f JOIN programs p ON p.id = f.program_id
         WHERE p.archived = 0 AND (f.title LIKE ?1 OR f.control_code LIKE ?1 OR f.asset LIKE ?1)
         LIMIT 8",
    )?;
    for row in f_stmt.query_map([&pat], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, String>(6)?,
        ))
    })? {
        let (id, pid, pcode, title, ctl, sev, status) = row?;
        results.push(SearchResult {
            kind: "Finding".into(),
            id: id.clone(),
            title,
            subtitle: format!("{pcode} · {ctl} · {sev}"),
            route: format!("/p/{pcode}/findings/{id}"),
            status: Some(status),
            program_id: Some(pid),
            program_code: Some(pcode),
        });
    }

    let mut p_stmt2 = conn.prepare(
        "SELECT m.id, m.program_id, p.code, m.code, m.title, m.control_code, m.status
         FROM poam_items m JOIN programs p ON p.id = m.program_id
         WHERE p.archived = 0 AND (m.code LIKE ?1 OR m.title LIKE ?1 OR m.control_code LIKE ?1)
         LIMIT 6",
    )?;
    for row in p_stmt2.query_map([&pat], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, String>(6)?,
        ))
    })? {
        let (id, pid, pcode, code, title, ctl, status) = row?;
        results.push(SearchResult {
            kind: "POA&M".into(),
            id: id.clone(),
            title: format!("{code} · {title}"),
            subtitle: format!("{pcode} · {ctl}"),
            route: format!("/p/{pcode}/poam/{id}"),
            status: Some(status),
            program_id: Some(pid),
            program_code: Some(pcode),
        });
    }

    let mut rsk_stmt = conn.prepare(
        "SELECT r.id, r.program_id, p.code, r.title, r.severity, r.status
         FROM risks r JOIN programs p ON p.id = r.program_id
         WHERE p.archived = 0 AND (r.title LIKE ?1 OR r.control_code LIKE ?1 OR r.rationale LIKE ?1)
         LIMIT 6",
    )?;
    for row in rsk_stmt.query_map([&pat], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
        ))
    })? {
        let (id, pid, pcode, title, severity, status) = row?;
        results.push(SearchResult {
            kind: "Risk".into(),
            id: id.clone(),
            title,
            subtitle: format!("{pcode} · {severity}"),
            route: format!("/p/{pcode}/risks/{id}"),
            status: Some(status),
            program_id: Some(pid),
            program_code: Some(pcode),
        });
    }

    let mut prod_stmt = conn.prepare(
        "SELECT id, code, name, business_line, status FROM products WHERE code LIKE ?1 OR name LIKE ?1 LIMIT 6",
    )?;
    for row in prod_stmt.query_map([&pat], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?))
    })? {
        let (id, _code, name, bl, status) = row?;
        results.push(SearchResult {
            kind: "Product".into(),
            id: id.clone(),
            title: name,
            subtitle: bl,
            route: format!("/products/{id}"),
            status: Some(status),
            program_id: None,
            program_code: None,
        });
    }

    let mut inv_stmt = conn.prepare(
        "SELECT a.id, a.program_id, p.code, a.code, a.name, a.asset_type, a.status
         FROM inventory_assets a JOIN programs p ON p.id = a.program_id
         WHERE p.archived = 0 AND (a.code LIKE ?1 OR a.name LIKE ?1)
         LIMIT 6",
    )?;
    for row in inv_stmt.query_map([&pat], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?, r.get::<_, String>(5)?, r.get::<_, String>(6)?))
    })? {
        let (id, pid, pcode, code, name, atype, status) = row?;
        results.push(SearchResult {
            kind: "Asset".into(),
            id: id.clone(),
            title: format!("{code} · {name}"),
            subtitle: format!("{pcode} · {atype}"),
            route: format!("/p/{pcode}/inventory/{id}"),
            status: Some(status),
            program_id: Some(pid),
            program_code: Some(pcode),
        });
    }

    let mut fw_stmt = conn.prepare(
        "SELECT id, code, name, kind, status FROM frameworks_overlays WHERE code LIKE ?1 OR name LIKE ?1 LIMIT 6",
    )?;
    for row in fw_stmt.query_map([&pat], |r| {
        Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, String>(2)?, r.get::<_, String>(3)?, r.get::<_, String>(4)?))
    })? {
        let (id, _code, name, kind, status) = row?;
        results.push(SearchResult {
            kind: "Framework".into(),
            id: id.clone(),
            title: name,
            subtitle: kind,
            route: format!("/frameworks/{id}"),
            status: Some(status),
            program_id: None,
            program_code: None,
        });
    }

    let mut sys_stmt = conn.prepare(
        "SELECT s.id, s.program_id, p.code, s.code, s.name, s.kind, s.status
         FROM systems s JOIN programs p ON p.id = s.program_id
         WHERE p.archived = 0 AND (s.code LIKE ?1 OR s.name LIKE ?1 OR s.baseline_name LIKE ?1)
         LIMIT 6",
    )?;
    for row in sys_stmt.query_map([&pat], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, String>(1)?,
            r.get::<_, String>(2)?,
            r.get::<_, String>(3)?,
            r.get::<_, String>(4)?,
            r.get::<_, String>(5)?,
            r.get::<_, String>(6)?,
        ))
    })? {
        let (id, pid, pcode, code, name, kind, status) = row?;
        results.push(SearchResult {
            kind: "System".into(),
            id: id.clone(),
            title: name,
            subtitle: format!("{pcode} · {code} · {kind}"),
            route: format!("/p/{pcode}/systems/{id}"),
            status: Some(status),
            program_id: Some(pid),
            program_code: Some(pcode),
        });
    }

    Ok(results)
}

pub fn csv_cell(v: &str) -> String {
    let escaped = v.replace('"', "\"\"");
    format!("\"{escaped}\"")
}

pub fn build_oscal_ssp_json(conn: &Connection, program_id: &str) -> AppResult<Value> {
    let overview = build_program_overview(conn, program_id)?;
    let mut ctl_stmt = conn.prepare(
        "SELECT id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at
         FROM controls WHERE program_id = ?1 ORDER BY code ASC",
    )?;
    let controls = ctl_stmt
        .query_map([&overview.program.id], map_control)?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut sec_stmt = conn.prepare(
        "SELECT id, program_id, section_key, title, content, status, updated_by, updated_at
         FROM ssp_sections WHERE program_id = ?1 ORDER BY section_key ASC",
    )?;
    let sections = sec_stmt
        .query_map([&overview.program.id], |r| {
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

    let mut rev_stmt = conn.prepare(
        "SELECT id, program_id, rev_number, title, status, created_by, summary, created_at
         FROM ssp_revisions WHERE program_id = ?1 ORDER BY rev_number DESC",
    )?;
    let revisions = rev_stmt
        .query_map([&overview.program.id], |r| {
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

    Ok(serde_json::json!({
        "system-security-plan": {
            "uuid": overview.program.id,
            "metadata": {
                "title": format!("{} System Security Plan", overview.program.name),
                "last-modified": now_iso(),
                "version": revisions.first().map(|r| format!("Revision {}", r.rev_number)).unwrap_or_else(|| "Revision 1".into()),
                "oscal-version": "1.1.2"
            },
            "system-characteristics": {
                "system-ids": [{ "id": overview.program.code }],
                "system-name": overview.program.name,
                "security-sensitivity-level": overview.program.confidentiality.to_lowercase(),
                "security-impact-level": {
                    "security-objective-confidentiality": overview.program.confidentiality.to_lowercase(),
                    "security-objective-integrity": overview.program.integrity.to_lowercase(),
                    "security-objective-availability": overview.program.availability.to_lowercase(),
                },
                "status": { "state": overview.program.status.to_lowercase() },
                "props": sections.iter().map(|s| serde_json::json!({
                    "name": s.section_key,
                    "title": s.title,
                    "value": s.content,
                })).collect::<Vec<_>>()
            },
            "control-implementation": {
                "description": "Implemented NIST SP 800-53 Rev 5 control narratives from Project Pixie Dust SQLite store.",
                "implemented-requirements": controls.iter().map(|c| serde_json::json!({
                    "uuid": c.id,
                    "control-id": c.code.to_lowercase(),
                    "props": [
                        { "name": "implementation-status", "value": c.implementation_status },
                        { "name": "assessment-status", "value": c.assessment_status },
                        { "name": "owner", "value": c.owner }
                    ],
                    "description": c.narrative
                })).collect::<Vec<_>>()
            }
        }
    }))
}
