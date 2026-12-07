use rusqlite::{params, Connection, OptionalExtension};

use crate::error::AppResult;
use crate::state::now_iso;

pub fn ensure_v2_seed(conn: &Connection) -> AppResult<()> {
    let existing_layers: i64 =
        conn.query_row("SELECT COUNT(*) FROM program_baseline_layers", [], |r| r.get(0))?;
    if existing_layers > 0 {
        return Ok(());
    }

    let ts = now_iso();
    let tx = conn.unchecked_transaction()?;

    // 1. Link WS-X90 inventory assets to their owning subsystems via system_id
    let lru_system_links = [
        ("LRU-001", "SYS-WSX90-01"),
        ("LRU-002", "SYS-WSX90-01"),
        ("LRU-003", "SYS-WSX90-01"),
        ("LRU-004", "SYS-WSX90-02"),
        ("LRU-005", "SYS-WSX90-02"),
        ("LRU-006", "SYS-WSX90-03"),
        ("LRU-007", "SYS-WSX90-03"),
        ("LRU-008", "SYS-WSX90-03"),
        ("LRU-009", "SYS-WSX90-03"),
        ("LRU-010", "SYS-WSX90-04"),
        ("LRU-011", "SYS-WSX90-04"),
        ("LRU-012", "SYS-WSX90-05"),
        ("LRU-013", "SYS-WSX90-05"),
        ("LRU-014", "SYS-WSX90-05"),
        ("LRU-015", "SYS-WSX90-05"),
        ("LRU-016", "SYS-WSX90-05"),
        ("LRU-017", "SYS-WSX90-05"),
        ("LRU-018", "SYS-WSX90-06"),
        ("LRU-019", "SYS-WSX90-06"),
        ("LRU-020", "SYS-WSX90-06"),
    ];
    for (lru_code, sys_id) in lru_system_links {
        tx.execute(
            "UPDATE inventory_assets SET system_id = ?1 WHERE program_id = 'PRG-1090' AND code = ?2 AND system_id = ''",
            params![sys_id, lru_code],
        )?;
    }

    // Also link single-system program assets cleanly
    tx.execute(
        "UPDATE inventory_assets SET system_id = COALESCE((SELECT s.id FROM systems s WHERE s.program_id = inventory_assets.program_id LIMIT 1), '') WHERE system_id = ''",
        [],
    )?;

    // Ensure WS-X90 boundary statuses on systems
    tx.execute(
        "UPDATE systems SET boundary_status = 'In Boundary' WHERE program_id = 'PRG-1090'",
        [],
    )?;

    // 2. Program Baseline Layers (NIST 800-53 + overlays)
    let layers = [
        ("PRG-1090-lyr-1", "PRG-1090", "nist-high", 1, "Priya Raghavan"),
        ("PRG-1090-lyr-2", "PRG-1090", "cnssi-1253-classified", 2, "Joel Barrantes"),
        ("PRG-1090-lyr-3", "PRG-1090", "overlay-space", 3, "Ray Colston"),
        ("PRG-1041-lyr-1", "PRG-1041", "nist-high", 1, "Sarah Chen"),
        ("PRG-1028-lyr-1", "PRG-1028", "nist-moderate", 1, "Priya Raghavan"),
        ("PRG-1013-lyr-1", "PRG-1013", "nist-high", 1, "Wes Duarte"),
        ("PRG-1007-lyr-1", "PRG-1007", "nist-low", 1, "Amara Bell"),
        ("PRG-0994-lyr-1", "PRG-0994", "nist-moderate", 1, "Priya Raghavan"),
        ("PRG-2101-lyr-1", "PRG-2101", "nist-high", 1, "Sarah Chen"),
        ("PRG-2102-lyr-1", "PRG-2102", "nist-high", 1, "Amara Bell"),
        ("PRG-2201-lyr-1", "PRG-2201", "nist-moderate", 1, "Ingrid Solberg"),
    ];
    for (id, pid, prof, ord, by) in layers {
        tx.execute(
            "INSERT OR IGNORE INTO program_baseline_layers (id, program_id, profile_id, layer_order, applied_by, applied_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![id, pid, prof, ord, by, ts],
        )?;
    }

    // 3. Seed realistic ODP values for key WS-X90 controls matching ref_parameters
    let odp_defaults = [
        ("AC-2", "System Owners, ISSOs, and Program Security Administrators"),
        ("AC-7", "3 consecutive invalid logon attempts within 15 minutes"),
        ("AC-11", "15 minutes of session inactivity"),
        ("AU-11", "365 days online / 3 years archival retention"),
        ("CM-2", "Prior to every major block release and quarterly"),
        ("IA-5", "15-character minimum FIPS 140-3 compliant hardware token PIN / key"),
        ("RA-5", "Every 30 days via ACAS and on every CI container build"),
        ("SI-2", "30 days (Critical/High), 60 days (Moderate)"),
    ];
    for (ctl_code, val) in odp_defaults {
        let param_id: Option<String> = tx
            .query_row(
                "SELECT param_id FROM ref_parameters WHERE control_code = ?1 ORDER BY param_id LIMIT 1",
                [ctl_code],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(pid) = param_id {
            let id = format!("PRG-1090-odp-{pid}");
            tx.execute(
                "INSERT OR IGNORE INTO program_parameter_values (id, program_id, control_code, param_id, value_text, updated_by, updated_at)
                 VALUES (?1, 'PRG-1090', ?2, ?3, ?4, 'Priya Raghavan', ?5)",
                params![id, ctl_code, pid, val, ts],
            )?;
            let pairs: Vec<String> = {
                let mut st = tx.prepare(
                    "SELECT param_id, value_text FROM program_parameter_values
                     WHERE program_id = 'PRG-1090' AND UPPER(control_code) = UPPER(?1)
                     ORDER BY param_id",
                )?;
                let rows = st
                    .query_map([ctl_code], |r| {
                        Ok(format!("{}={}", r.get::<_, String>(0)?, r.get::<_, String>(1)?))
                    })?
                    .collect::<rusqlite::Result<Vec<_>>>()?;
                rows.into_iter().filter(|s| !s.ends_with('=')).collect()
            };
            if !pairs.is_empty() {
                let summary = pairs.join("; ");
                tx.execute(
                    "UPDATE controls SET parameter_values = ?1, updated_at = ?2
                     WHERE program_id = 'PRG-1090' AND UPPER(code) = UPPER(?3)",
                    params![summary, ts, ctl_code],
                )?;
            }
        }
    }

    // 4. Component control implementations across WS-X90 subsystems
    let mut ctl_rows = Vec::new();
    {
        let mut st = tx.prepare(
            "SELECT id, code, implementation_status, owner, narrative FROM controls WHERE program_id = 'PRG-1090'",
        )?;
        let iter = st.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
            ))
        })?;
        for row in iter {
            ctl_rows.push(row?);
        }
    }

    for (cid, code, istat, owner, narr) in &ctl_rows {
        let up = code.to_uppercase();
        let target_systems: Vec<&str> = match up.as_str() {
            "AC-2" => vec!["SYS-WSX90-01", "SYS-WSX90-05"],
            "SI-2" => vec!["SYS-WSX90-01", "SYS-WSX90-02", "SYS-WSX90-03", "SYS-WSX90-06"],
            "SC-7" | "SC-8" => vec!["SYS-WSX90-03", "SYS-WSX90-05"],
            "SC-34" | "CM-2" => vec!["SYS-WSX90-01", "SYS-WSX90-02"],
            "AU-9" | "AU-10" => vec!["SYS-WSX90-04", "SYS-WSX90-06"],
            "CP-4" | "CP-9" => vec!["SYS-WSX90-01", "SYS-WSX90-06"],
            _ if up.starts_with("AC-") || up.starts_with("IA-") => vec!["SYS-WSX90-05"],
            _ if up.starts_with("SC-") => vec!["SYS-WSX90-03"],
            _ => vec!["SYS-WSX90-01"],
        };
        for sys_id in target_systems {
            let id = format!("{cid}-{sys_id}");
            let sub_narr = if narr.is_empty() {
                format!("Implemented and verified within {sys_id} baseline configuration.")
            } else {
                narr.clone()
            };
            tx.execute(
                "INSERT OR IGNORE INTO component_control_implementations
                 (id, control_id, program_id, system_id, status, narrative, owner, updated_at)
                 VALUES (?1, ?2, 'PRG-1090', ?3, ?4, ?5, ?6, ?7)",
                params![id, cid, sys_id, istat, sub_narr, owner, ts],
            )?;
        }
    }

    // Backfill Common Control Provider link for Inherited controls on WS-X90
    tx.execute(
        "UPDATE controls SET provider_id = 'PRG-1013' WHERE program_id = 'PRG-1090' AND LOWER(responsibility) IN ('inherited', 'hybrid') AND provider_id = ''",
        [],
    )?;

    // 5. Requirement allocations & control mappings
    let mut req_rows = Vec::new();
    {
        let mut st = tx.prepare(
            "SELECT id, program_id, allocated_to, control_codes FROM requirements",
        )?;
        let iter = st.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
            ))
        })?;
        for row in iter {
            req_rows.push(row?);
        }
    }
    for (rid, pid, alloc_to, ctl_json) in req_rows {
        if pid == "PRG-1090" {
            let lo = alloc_to.to_lowercase();
            let sys_id = if lo.contains("sub-02") || lo.contains("lru-004") || lo.contains("lru-005") {
                "SYS-WSX90-02"
            } else if lo.contains("sub-03") || lo.contains("lru-006") || lo.contains("lru-007") {
                "SYS-WSX90-03"
            } else if lo.contains("sub-04") || lo.contains("lru-010") {
                "SYS-WSX90-04"
            } else if lo.contains("sub-05") || lo.contains("lru-012") || lo.contains("lru-014") {
                "SYS-WSX90-05"
            } else if lo.contains("sub-06") || lo.contains("lru-018") || lo.contains("lru-019") {
                "SYS-WSX90-06"
            } else {
                "SYS-WSX90-01"
            };
            let aid = format!("{rid}-alloc-{sys_id}");
            tx.execute(
                "INSERT OR IGNORE INTO requirement_allocations (id, requirement_id, program_id, system_id, allocation_notes)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![aid, rid, pid, sys_id, alloc_to],
            )?;
        }
        let codes: Vec<String> = serde_json::from_str(&ctl_json).unwrap_or_default();
        for c in codes {
            let mid = format!("{rid}-map-{}", c.to_uppercase());
            tx.execute(
                "INSERT OR IGNORE INTO requirement_control_mappings (id, requirement_id, program_id, control_code, objective_id)
                 VALUES (?1, ?2, ?3, ?4, '')",
                params![mid, rid, pid, c.to_uppercase()],
            )?;
        }
    }

    // 6. Evidence versions & citations
    let mut ev_rows = Vec::new();
    {
        let mut st = tx.prepare(
            "SELECT id, program_id, control_code, file_name, file_id, owner, collected_at, review_note FROM evidence",
        )?;
        let iter = st.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, Option<String>>(4)?,
                r.get::<_, String>(5)?,
                r.get::<_, String>(6)?,
                r.get::<_, String>(7)?,
            ))
        })?;
        for row in iter {
            ev_rows.push(row?);
        }
    }
    for (eid, pid, ctl_code, fname, fid, owner, col, note) in ev_rows {
        let vid = format!("{eid}-v1");
        let fpath = fid.unwrap_or_default();
        let sha = format!("sha256:{}", eid.replace('-', ""));
        tx.execute(
            "INSERT OR IGNORE INTO evidence_versions (id, evidence_id, version_num, file_name, file_path, file_size, sha256, uploaded_by, notes, created_at)
             VALUES (?1, ?2, 1, ?3, ?4, 4096, ?5, ?6, ?7, ?8)",
            params![vid, eid, fname, fpath, sha, owner, note, col],
        )?;
        if !ctl_code.is_empty() {
            let cit_id = format!("{eid}-cit-1");
            tx.execute(
                "INSERT OR IGNORE INTO evidence_citations (id, evidence_id, program_id, control_code, objective_id, locator, excerpt)
                 VALUES (?1, ?2, ?3, ?4, '', 'Section 3.2', ?5)",
                params![cit_id, eid, pid, ctl_code.to_uppercase(), note],
            )?;
        }
    }

    // 7. Sample Assessment Plan Controls & 800-53A Objective Determinations for WS-X90
    let sample_plan_ctls = ["AC-2", "CM-2", "IA-2", "RA-5", "SC-7", "SC-34", "SI-2"];
    for c in sample_plan_ctls {
        let pid = format!("asmt-2-ctl-{c}");
        tx.execute(
            "INSERT OR IGNORE INTO assessment_plan_controls (id, assessment_id, program_id, control_code, methods, assessor)
             VALUES (?1, 'asmt-2', 'PRG-1090', ?2, 'Examine, Interview, Test', 'D. Okafor')",
            params![pid, c],
        )?;

        let obj_ids: Vec<String> = {
            let mut ost = tx.prepare(
                "SELECT part_id FROM ref_objectives WHERE control_code = ?1 ORDER BY part_id LIMIT 4",
            )?;
            ost.query_map([c], |r| r.get::<_, String>(0))?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        for oid in obj_ids {
            let det = if c == "SI-2" { "Other than satisfied" } else { "Satisfied" };
            let did = format!("PRG-1090-det-{oid}");
            tx.execute(
                "INSERT OR IGNORE INTO assessment_determinations
                 (id, program_id, assessment_id, control_code, objective_id, determination, examine_notes, interview_notes, test_notes, assessed_by, assessed_at)
                 VALUES (?1, 'PRG-1090', 'asmt-2', ?2, ?3, ?4, 'Verified configuration baseline & logs.', 'Confirmed operational procedures with ISSO.', 'Validated on Hardware Test Rig #2.', 'D. Okafor', '2026-11-12')",
                params![did, c, oid, det],
            )?;
        }
    }

    // 8. Seed STIG checklists, POA&M milestones, ConMon runs, Gate approvals & Outcomes
    tx.execute(
        "INSERT OR IGNORE INTO stig_checklists (id, program_id, system_id, asset_code, benchmark_id, title, version, imported_by, imported_at, total_rules, open_count, naf_count)
         VALUES ('chk-1090-1', 'PRG-1090', 'SYS-WSX90-01', 'LRU-001', 'RHEL_9_STIG', 'DISA RHEL 9 Security Technical Implementation Guide', 'V2R1', 'Joel Barrantes', '2026-11-12', 8, 3, 5)",
        [],
    )?;

    let poam_ms = [
        ("poam-1-m1", "poam-1", 1, "Approve CMP-X800-MC v2.0 OpenSSH 9.8p1 build in SIL", "2026-11-25", "Completed", "Ingrid Solberg", "2026-11-15"),
        ("poam-1-m2", "poam-1", 2, "Deploy OpenSSH 9.8p1 package across LRU-001..LRU-003", "2026-12-02", "In progress", "Ingrid Solberg", ""),
        ("poam-1-m3", "poam-1", 3, "Re-run ACAS & SCA verification scan before Milestone C", "2026-12-08", "Open", "Nadia Fournier", ""),
        ("poam-2-m1", "poam-2", 1, "Configure PIV/CAC pam_pkcs11 on LRU-019 flightline kits", "2026-11-30", "In progress", "Joel Barrantes", ""),
        ("poam-2-m2", "poam-2", 2, "Attach signed verification screenshot for V-258042", "2026-12-05", "Open", "Joel Barrantes", ""),
    ];
    for (id, pid, seq, title, due, st, owner, cat) in poam_ms {
        tx.execute(
            "INSERT OR IGNORE INTO poam_milestones (id, poam_id, seq, title, due_date, status, owner, completed_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![id, pid, seq, title, due, st, owner, cat],
        )?;
    }

    tx.execute(
        "INSERT OR IGNORE INTO poam_date_slips (id, poam_id, previous_date, new_date, reason, changed_by, changed_at)
         VALUES ('slip-1', 'poam-1', '2026-11-30', '2026-12-08', 'Aligned cutover with Block 1.1 MC-FW 4.3.0 hardware rig schedule.', 'Joel Barrantes', '2026-11-14')",
        [],
    )?;

    tx.execute(
        "INSERT OR IGNORE INTO conmon_runs (id, check_id, program_id, run_date, result, summary, evidence_code, recorded_by)
         VALUES ('cmr-1', 'cm-1', 'PRG-1090', '2026-11-15', 'Pass', 'ACAS monthly credentialed scan clean on Block 1.1 staging rig.', 'EV-101', 'Joel Barrantes')",
        [],
    )?;

    tx.execute(
        "INSERT OR IGNORE INTO gate_approvals (id, gate_id, program_id, rmf_role, approver, status, comment, decided_at)
         VALUES ('ga-ato-1', 'PRG-1090-gate-ato', 'PRG-1090', 'Authorizing Official (AO)', 'R. Calloway', 'Approved', 'Block 1 ATO with Conditions authorized.', '2026-09-18T17:00:00Z')",
        [],
    )?;

    tx.execute(
        "INSERT OR IGNORE INTO authorization_decisions (id, program_id, gate_id, decision_type, status, ao_name, issued_on, expires_on, conditions_summary, created_at)
         VALUES ('authdec-1090-1', 'PRG-1090', 'PRG-1090-gate-ato', 'ATO with Conditions', 'Active', 'R. Calloway', '2026-09-18', '2029-09-17', 'Clear POAM-001 and POAM-002 ahead of Milestone C.', '2026-09-18T17:00:00Z')",
        [],
    )?;

    let auth_conds = [
        ("cond-1090-1", "PRG-1090", "COND-01", "Remediate OpenSSH CVE-2024-6387 on LRU-001 via CMP-X800-MC v2.0", "POAM-001", "2026-12-08", "Open"),
        ("cond-1090-2", "PRG-1090", "COND-02", "Complete MFA & Session Lock verification on LRU-019 maintenance laptops", "POAM-002", "2026-12-05", "Open"),
    ];
    for (id, pid, code, desc, poam_code, due, st) in auth_conds {
        tx.execute(
            "INSERT OR IGNORE INTO authorization_conditions (id, program_id, code, description, poam_code, due_date, status)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![id, pid, code, desc, poam_code, due, st],
        )?;
    }

    // 9. SSP Snapshots on existing ssp-rev-1..3 (do not add extra revisions to keep MAX(rev_number)==3)
    for (rid, issm_by, issm_at, ao_by, ao_at) in [
        ("ssp-rev-1", "Joel Barrantes", "2025-10-19", "", ""),
        ("ssp-rev-2", "Joel Barrantes", "2026-09-16", "R. Calloway", "2026-09-18"),
        ("ssp-rev-3", "", "", "", ""),
    ] {
        let snap = serde_json::json!({
            "revision_id": rid,
            "program_id": "PRG-1090",
            "control_count": ctl_rows.len(),
            "captured_at": ts,
        })
        .to_string();
        tx.execute(
            "INSERT OR IGNORE INTO ssp_revision_snapshots (revision_id, program_id, snapshot_json, issm_signed_by, issm_signed_at, ao_signed_by, ao_signed_at)
             VALUES (?1, 'PRG-1090', ?2, ?3, ?4, ?5, ?6)",
            params![rid, snap, issm_by, issm_at, ao_by, ao_at],
        )?;
    }

    tx.execute(
        "INSERT OR IGNORE INTO ssp_comments (id, program_id, section_key, author, author_role, body, resolved, created_at)
         VALUES ('sspc-1', 'PRG-1090', 's3', 'Nadia Fournier', 'Assessor (SCA)', 'Confirm LRU-018 WORM log collector sits inside the Block 1.1 authorization boundary diagram.', 0, '2026-11-15T10:30:00Z')",
        [],
    )?;

    tx.commit()?;
    Ok(())
}
