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
    ensure_decomposition_and_multisystem_seeded(conn)?;
    Ok(())
}

/// Idempotently seed 4-tier System > Subsystem > LRU > Software/Firmware hierarchy,
/// CycloneDX SBOM packages/CVEs, and multi-system assessment boundaries.
pub fn ensure_decomposition_and_multisystem_seeded(conn: &Connection) -> AppResult<()> {
    let ts = now_iso();
    let tx = conn.unchecked_transaction()?;

    // 1. Top-level Systems within Program boundaries (System > Subsystem > LRU > Software)
    let top_systems = [
        (
            "SYS-WSX90-AV",
            "PRG-1090",
            "WS-X90-AV",
            "WS-X90 Airborne Weapon System",
            "Weapon System",
            "NIST SP 800-53 Rev 5 High + CNSSI 1253",
            "Ingrid Solberg",
            "Active",
            "Airborne effector mission avionics, secure boot, cryptographic services, tactical datalink, and payload safety interlock subsystems.",
            "",
            "In Boundary",
            "prod-x800",
            "Conditions Open",
        ),
        (
            "SYS-WSX90-GSE",
            "PRG-1090",
            "WS-X90-GSE",
            "WS-X90 Ground Support & Flightline System",
            "Ground Support System",
            "NIST SP 800-53 Rev 5 High",
            "Joel Barrantes",
            "Active",
            "Flightline maintenance terminals, SIEM log collector, provisioning workstations, and golden image repository.",
            "",
            "In Boundary",
            "prod-g25",
            "In Assessment",
        ),
        (
            "SYS-WSX90-07",
            "PRG-1090",
            "SUB-07",
            "SIL & Depot Provisioning",
            "Subsystem",
            "NIST SP 800-53 Rev 5 High",
            "Ingrid Solberg",
            "Active",
            "Factory & SIL provisioning workstation (LRU-017) and golden image repository (LRU-020).",
            "SYS-WSX90-GSE",
            "In Boundary",
            "",
            "Assessed",
        ),
        (
            "SYS-CUSA-X800-S1",
            "PRG-2101",
            "SUB-CUSA-01",
            "X800 Guidance & Mission Compute",
            "Subsystem",
            "High + OVL-CUSA-SSRD",
            "Sarah Chen",
            "Active",
            "Primary flight compute and cryptographic core for X800 Config A.",
            "SYS-CUSA-X800",
            "In Boundary",
            "",
            "Assessed",
        ),
        (
            "SYS-CUSA-X800-S2",
            "PRG-2101",
            "SUB-CUSA-02",
            "Rail Waveform & Comms",
            "Subsystem",
            "High + OVL-CUSA-SSRD",
            "Sarah Chen",
            "Active",
            "Customer Waveform Module (CS-CWM) and bus separation boundary.",
            "SYS-CUSA-X800",
            "In Boundary",
            "",
            "Conditions Open",
        ),
        (
            "SYS-CUSA-R210-S1",
            "PRG-2101",
            "SUB-R210-01",
            "Umbilical & Power Control",
            "Subsystem",
            "NIST SP 800-53 Rev 5 High",
            "Dan Whitfield",
            "Active",
            "R210 rail launch sequencer and squib power interlock.",
            "SYS-CUSA-R210",
            "In Boundary",
            "",
            "Assessed",
        ),
        (
            "SYS-CUSC-G40",
            "PRG-2201",
            "G40-TRN-CUSC",
            "G40 Transportable Ground Terminal",
            "Ground Station",
            "NIST SP 800-53 Rev 5 Moderate",
            "Marcus Ryde",
            "Active",
            "Transportable mission planning workstation and telemetry backhaul terminal paired with G25.",
            "",
            "In Boundary",
            "prod-g40",
            "In Assessment",
        ),
        (
            "SYS-CUSC-G25-S1",
            "PRG-2201",
            "SUB-G25-01",
            "Launch Control & SATCOM Shelter",
            "Subsystem",
            "NIST SP 800-53 Rev 5 Moderate",
            "Marcus Ryde",
            "Active",
            "G25 shelter operator console and CN-SAT satellite backhaul terminal.",
            "SYS-CUSC-G25",
            "In Boundary",
            "",
            "In Assessment",
        ),
        (
            "SYS-CUSC-G40-S1",
            "PRG-2201",
            "SUB-G40-01",
            "Mission Planning & Datalink Relay",
            "Subsystem",
            "NIST SP 800-53 Rev 5 Moderate",
            "Marcus Ryde",
            "Active",
            "G40 field planning workstation and RF datalink relay unit.",
            "SYS-CUSC-G40",
            "In Boundary",
            "",
            "In Assessment",
        ),
    ];

    for (id, pid, code, name, kind, base, owner, st, desc, parent_id, bstat, prod_id, astat) in top_systems {
        tx.execute(
            "INSERT OR IGNORE INTO systems (id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, parent_system_id, boundary_status, product_id, assessment_status)
             SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14
             WHERE EXISTS (SELECT 1 FROM programs WHERE id = ?2)
               AND (?11 = '' OR EXISTS (SELECT 1 FROM systems WHERE id = ?11))",
            params![id, pid, code, name, kind, base, owner, st, desc, ts, parent_id, bstat, prod_id, astat],
        )?;
    }

    // Add subsystems & root systems across the entire portfolio
    let portfolio_systems = [
        ("SYS-CUSB-PFC", "PRG-2102", "G25-PAL-CUSB", "G25 Pallet Fire Control Station", "Control Station", "NIST SP 800-53 Rev 5 High", "Hana Lindqvist", "Active", "Palletized fire control interface and telemetry relay.", "", "In Boundary", "prod-g25", "In Assessment"),
        ("SYS-CUSB-S1", "PRG-2102", "SUB-CUSB-01", "Pallet Guidance & Compute", "Subsystem", "NIST SP 800-53 Rev 5 High", "Hana Lindqvist", "Active", "Palletized X800 navigation, guidance, and flight computer enclave.", "SYS-CUSB-X800", "In Boundary", "", "In Assessment"),
        ("SYS-CUSB-S2", "PRG-2102", "SUB-CUSB-02", "Pallet Eject & Power", "Subsystem", "NIST SP 800-53 Rev 5 High", "Hana Lindqvist", "Active", "Palletized power distribution (LC-PDU) and launch separation interlock.", "SYS-CUSB-X800", "In Boundary", "", "In Assessment"),
        ("SYS-CUSB-S3", "PRG-2102", "SUB-CUSB-03", "Fire Control & Telemetry Link", "Subsystem", "NIST SP 800-53 Rev 5 High", "Hana Lindqvist", "Active", "Pallet fire control datalink and key-fill gateway.", "SYS-CUSB-PFC", "In Boundary", "", "In Assessment"),
        ("SYS-CUSC-G25-S2", "PRG-2201", "SUB-G25-02", "Power & Interlock Controller", "Subsystem", "NIST SP 800-53 Rev 5 Moderate", "Marcus Ryde", "Active", "Shelter power distribution and launcher safety interlock.", "SYS-CUSC-G25", "In Boundary", "", "In Assessment"),
        ("SYS-CUSC-G40-S2", "PRG-2201", "SUB-G40-02", "RF Telemetry Modem Bay", "Subsystem", "NIST SP 800-53 Rev 5 Moderate", "Marcus Ryde", "Active", "Field RF modem and cryptographic link encryptor.", "SYS-CUSC-G40", "In Boundary", "", "In Assessment"),
        ("SYS-ATLAS-S1", "PRG-1041", "SUB-ATL-01", "Ingress & Auth Mesh", "Subsystem", "FedRAMP High + IL5", "Ray Colston", "Active", "External API gateway, mTLS termination, and workload identity proxy.", "SYS-ATLAS", "In Boundary", "", "Conditions Open"),
        ("SYS-ATLAS-S2", "PRG-1041", "SUB-ATL-02", "Settlement Ledger & KMS", "Subsystem", "FedRAMP High + IL5", "Ray Colston", "Active", "Payment settlement microservices and FIPS 140-3 CloudHSM signing nodes.", "SYS-ATLAS", "In Boundary", "", "Conditions Open"),
        ("SYS-IDP-S1", "PRG-1013", "SUB-IDP-01", "Federation & SSO Cluster", "Subsystem", "NIST SP 800-53 Rev 5 High", "Victor Amsel", "Active", "OIDC/SAML broker and conditional access policy engine.", "SYS-IDP", "In Boundary", "", "Authorized"),
        ("SYS-IDP-S2", "PRG-1013", "SUB-IDP-02", "PKI & HSM Directory Tier", "Subsystem", "NIST SP 800-53 Rev 5 High", "Victor Amsel", "Active", "Root/issuing CA, OCSP responders, and hardware security modules.", "SYS-IDP", "In Boundary", "", "Authorized"),
        ("SYS-NDW-S1", "PRG-1028", "SUB-NDW-01", "ETL & Ingestion Pipelines", "Subsystem", "NIST SP 800-53 Rev 5 Moderate", "Elena Vasquez", "Active", "Encrypted telemetry batch and stream ingestion brokers.", "SYS-NDW", "In Boundary", "", "Authorized"),
        ("SYS-NDW-S2", "PRG-1028", "SUB-NDW-02", "Columnar Warehouse Core", "Subsystem", "NIST SP 800-53 Rev 5 Moderate", "Elena Vasquez", "Active", "Encrypted analytics query cluster and audit store.", "SYS-NDW", "In Boundary", "", "Authorized"),
        ("SYS-FOM-S1", "PRG-1007", "SUB-FOM-01", "Field Endpoint Container", "Subsystem", "NIST SP 800-53 Rev 5 Low", "Nadia Fournier", "Active", "Ruggedized tablet client application and local encrypted cache.", "SYS-FOM", "In Boundary", "", "Assessed"),
        ("SYS-FOM-S2", "PRG-1007", "SUB-FOM-02", "Mobile Sync Gateway", "Subsystem", "NIST SP 800-53 Rev 5 Low", "Nadia Fournier", "Active", "TLS edge sync relay and MDM compliance verifier.", "SYS-FOM", "In Boundary", "", "Assessed"),
        ("SYS-LBG-S1", "PRG-0994", "SUB-LBG-01", "Legacy Mainframe Bridge", "Subsystem", "NIST SP 800-53 Rev 5 Moderate", "Dan Whitfield", "Active", "ISO-8583 settlement parser and legacy tunnel endpoint.", "SYS-LBG", "In Boundary", "", "Denied"),
        ("SYS-LBG-S2", "PRG-0994", "SUB-LBG-02", "Batch Clearing Store", "Subsystem", "NIST SP 800-53 Rev 5 Moderate", "Dan Whitfield", "Active", "Isolated batch settlement database node scheduled for decommission.", "SYS-LBG", "In Boundary", "", "Denied"),
    ];
    for (id, pid, code, name, kind, base, owner, st, desc, parent_id, bstat, prod_id, astat) in portfolio_systems {
        tx.execute(
            "INSERT OR IGNORE INTO systems (id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, parent_system_id, boundary_status, product_id, assessment_status)
             SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14
             WHERE EXISTS (SELECT 1 FROM programs WHERE id = ?2)
               AND (?11 = '' OR EXISTS (SELECT 1 FROM systems WHERE id = ?11))",
            params![id, pid, code, name, kind, base, owner, st, desc, ts, parent_id, bstat, prod_id, astat],
        )?;
    }

    // Reparent WS-X90 subsystems cleanly under Airborne vs Ground Support root systems (only if unparented)
    for sub_id in [
        "SYS-WSX90-01",
        "SYS-WSX90-02",
        "SYS-WSX90-03",
        "SYS-WSX90-04",
        "SYS-WSX90-05",
    ] {
        tx.execute(
            "UPDATE systems SET parent_system_id = 'SYS-WSX90-AV'
             WHERE id = ?1 AND parent_system_id = ''
               AND EXISTS (SELECT 1 FROM systems WHERE id = 'SYS-WSX90-AV')",
            [sub_id],
        )?;
    }
    tx.execute(
        "UPDATE systems SET parent_system_id = 'SYS-WSX90-GSE'
         WHERE id = 'SYS-WSX90-06' AND parent_system_id = ''
           AND EXISTS (SELECT 1 FROM systems WHERE id = 'SYS-WSX90-GSE')",
        [],
    )?;
    // Fix LRU system_id alignments & strip noisy '(SUB-0X)' tags in PRG-1090
    tx.execute(
        "UPDATE inventory_assets SET system_id = 'SYS-WSX90-02' WHERE program_id = 'PRG-1090' AND code = 'LRU-006' AND EXISTS (SELECT 1 FROM systems WHERE id = 'SYS-WSX90-02')",
        [],
    )?;
    tx.execute(
        "UPDATE inventory_assets SET system_id = 'SYS-WSX90-04' WHERE program_id = 'PRG-1090' AND code = 'LRU-012' AND EXISTS (SELECT 1 FROM systems WHERE id = 'SYS-WSX90-04')",
        [],
    )?;
    tx.execute(
        "UPDATE inventory_assets SET system_id = 'SYS-WSX90-07'
         WHERE program_id = 'PRG-1090' AND code IN ('LRU-017', 'LRU-020')
           AND EXISTS (SELECT 1 FROM systems WHERE id = 'SYS-WSX90-07')",
        [],
    )?;
    for tag in [" (SUB-01)", " (SUB-02)", " (SUB-03)", " (SUB-04)", " (SUB-05)", " (SUB-06)"] {
        tx.execute(
            "UPDATE inventory_assets SET asset_type = REPLACE(asset_type, ?1, '') WHERE program_id = 'PRG-1090'",
            [tag],
        )?;
    }

    // Annotate top-level system product mappings & assessment standings
    for (sid, prod_id, astat) in [
        ("SYS-CUSA-X800", "prod-x800", "Assessed"),
        ("SYS-CUSA-R210", "prod-r210", "Assessed"),
        ("SYS-CUSB-X800", "prod-x800", "In Assessment"),
        ("SYS-CUSC-G25", "prod-g25", "In Assessment"),
        ("SYS-ATLAS", "", "Conditions Open"),
        ("SYS-IDP", "", "Authorized"),
        ("SYS-NDW", "", "Authorized"),
        ("SYS-LBG", "", "Denied"),
    ] {
        tx.execute(
            "UPDATE systems SET product_id = CASE WHEN product_id = '' THEN ?1 ELSE product_id END,
                                assessment_status = CASE WHEN assessment_status IN ('', 'In Assessment') THEN ?2 ELSE assessment_status END
             WHERE id = ?3",
            params![prod_id, astat, sid],
        )?;
    }

    // Add missing LRUs across programs so all 4 tiers render cleanly across every program
    let extra_lrus = [
        ("ast-25", "PRG-2101", "X800-LRU-01", "X800 Config A Mission Compute LRU", "Hardware LRU", "Apex MicroSystems", "MC-FW 4.3.0", "CUSA-X800", "Verified", "Sarah Chen", "SYS-CUSA-X800-S1"),
        ("ast-26", "PRG-2101", "R210-LRU-01", "R210 Rail Launch Controller", "Launcher LRU", "Equinox Defense", "LCF-FW 2.4.0", "CUSA-R210", "Verified", "Dan Whitfield", "SYS-CUSA-R210-S1"),
        ("ast-27", "PRG-2201", "G40-LRU-01", "G40 Field Planning Workstation", "Ground Host", "Dell Technologies Federal", "G40-OS 3.1.0", "CUSC-G40", "Verified", "Marcus Ryde", "SYS-CUSC-G40-S1"),
        ("ast-28", "PRG-2101", "X800-LRU-02", "Seeker DSP Processor Card", "Processor LRU", "Helix Silicon Foundry", "2.2.0", "CUSA-X800", "Verified", "Sarah Chen", "SYS-CUSA-X800-S1"),
        ("ast-29", "PRG-2101", "X800-LRU-03", "Rail Bus Isolation Coupler", "Network LRU", "Equinox Defense", "1.1.4", "CUSA-X800", "Verified", "Sarah Chen", "SYS-CUSA-X800-S2"),
        ("ast-30", "PRG-2101", "R210-LRU-02", "Squib Safety & Arm Sequencer", "Safety LRU", "Equinox Defense", "3.0.1", "CUSA-R210", "Verified", "Dan Whitfield", "SYS-CUSA-R210-S1"),
        ("ast-31", "PRG-2102", "CUSB-MC-01", "Pallet Mission Computer LRU", "Hardware LRU", "Apex MicroSystems", "4.3.0", "CUSB-X800", "Verified", "Hana Lindqvist", "SYS-CUSB-S1"),
        ("ast-32", "PRG-2102", "CUSB-NAV-01", "Pallet Inertial Navigation Unit", "Avionics LRU", "Apex MicroSystems", "2.1.0", "CUSB-X800", "Verified", "Hana Lindqvist", "SYS-CUSB-S1"),
        ("ast-33", "PRG-2102", "CUSB-EJC-01", "Pneumatic Ejector Sequencer", "Launcher LRU", "Equinox Defense", "1.5.2", "CUSB-X800", "Verified", "Hana Lindqvist", "SYS-CUSB-S2"),
        ("ast-34", "PRG-2102", "CUSB-FC-01", "Fire Control Datalink Transceiver", "Comms LRU", "Equinox Defense", "3.2.0", "CUSB-PFC", "Verified", "Hana Lindqvist", "SYS-CUSB-S3"),
        ("ast-35", "PRG-2201", "G25-LRU-01", "Battery Launch Operator Console", "Workstation LRU", "Dell Technologies Federal", "5.1.0", "CUSC-G25", "Verified", "Marcus Ryde", "SYS-CUSC-G25-S1"),
        ("ast-36", "PRG-2201", "G25-LRU-02", "Shelter Power & Interlock Unit", "Power LRU", "Equinox Defense", "2.0.3", "CUSC-G25", "Verified", "Marcus Ryde", "SYS-CUSC-G25-S2"),
        ("ast-37", "PRG-2201", "G40-LRU-02", "Field RF Line-of-Sight Modem", "Comms LRU", "Equinox Defense", "4.0.1", "CUSC-G40", "Verified", "Marcus Ryde", "SYS-CUSC-G40-S2"),
        ("ast-38", "PRG-1041", "ATL-GW", "Envoy mTLS Ingress Gateway", "Virtual Appliance", "Larkspur Cloud", "1.30.2", "AWS-GOV-IL5", "Verified", "Ray Colston", "SYS-ATLAS-S1"),
        ("ast-39", "PRG-1041", "ATL-HSM", "CloudHSM Signing Partition", "HSM Appliance", "Larkspur Cloud", "4.2.0", "AWS-GOV-IL5", "Verified", "Ray Colston", "SYS-ATLAS-S2"),
        ("ast-40", "PRG-1013", "IDP-SSO-01", "Keycloak OIDC Cluster Node", "Virtual Appliance", "Equinox Defense", "24.0.5", "AZURE-ENT-IDP", "Verified", "Victor Amsel", "SYS-IDP-S1"),
        ("ast-41", "PRG-1013", "IDP-HSM-01", "Luna Network HSM Signing Box", "HSM Appliance", "Equinox Defense", "7.8.4", "AZURE-ENT-IDP", "Verified", "Victor Amsel", "SYS-IDP-S2"),
        ("ast-42", "PRG-1028", "NDW-ING-01", "Kafka Telemetry Ingestion Broker", "Compute Node", "Dell Technologies Federal", "3.7.1", "SIERRA-VISTA", "Verified", "Elena Vasquez", "SYS-NDW-S1"),
        ("ast-43", "PRG-1028", "NDW-DB-01", "ClickHouse Encrypted Shard", "Storage Node", "Dell Technologies Federal", "24.8.3", "SIERRA-VISTA", "Verified", "Elena Vasquez", "SYS-NDW-S2"),
        ("ast-44", "PRG-1007", "FOM-TAB-01", "Ruggedized Field Inspector Tablet", "Mobile Endpoint", "Dell Technologies Federal", "4.1.0", "MOBILE-ENCLAVE", "Verified", "Nadia Fournier", "SYS-FOM-S1"),
        ("ast-45", "PRG-1007", "FOM-GW-01", "MDM & Field Sync Edge Proxy", "Virtual Appliance", "Equinox Defense", "2.5.1", "MOBILE-ENCLAVE", "Verified", "Nadia Fournier", "SYS-FOM-S2"),
        ("ast-46", "PRG-0994", "LBG-BRG-01", "ISO-8583 Mainframe Bridge Host", "Legacy Server", "Dell Technologies Federal", "1.8.0", "LEGACY-DMZ", "Needs remediation", "Dan Whitfield", "SYS-LBG-S1"),
        ("ast-47", "PRG-0994", "LBG-DB-01", "Clearing Settlement Store", "Database Node", "Dell Technologies Federal", "12.19", "LEGACY-DMZ", "Needs remediation", "Dan Whitfield", "SYS-LBG-S2"),
    ];
    for (id, pid, code, name, atype, vendor, ver, enc, sbom, owner, sys_id) in extra_lrus {
        tx.execute(
            "INSERT OR IGNORE INTO inventory_assets (id, program_id, code, name, asset_type, vendor, version, enclave, sbom_status, owner, status, updated_at, system_id, sha256)
             SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'Active', ?11, ?12, ''
             WHERE EXISTS (SELECT 1 FROM programs WHERE id = ?2)
               AND EXISTS (SELECT 1 FROM systems WHERE id = ?12)",
            params![id, pid, code, name, atype, vendor, ver, enc, sbom, owner, ts, sys_id],
        )?;
    }
    tx.execute(
        "UPDATE inventory_assets SET system_id = 'SYS-ATLAS-S2'
         WHERE id = 'ast-21' AND EXISTS (SELECT 1 FROM systems WHERE id = 'SYS-ATLAS-S2')",
        [],
    )?;
    tx.execute(
        "UPDATE inventory_assets SET system_id = 'SYS-CUSA-X800-S2'
         WHERE id = 'ast-22' AND EXISTS (SELECT 1 FROM systems WHERE id = 'SYS-CUSA-X800-S2')",
        [],
    )?;
    tx.execute(
        "UPDATE inventory_assets SET system_id = 'SYS-CUSB-S2'
         WHERE id = 'ast-23' AND EXISTS (SELECT 1 FROM systems WHERE id = 'SYS-CUSB-S2')",
        [],
    )?;
    tx.execute(
        "UPDATE inventory_assets SET system_id = 'SYS-CUSC-G25-S1'
         WHERE id = 'ast-24' AND EXISTS (SELECT 1 FROM systems WHERE id = 'SYS-CUSC-G25-S1')",
        [],
    )?;

    // 2. Tier 4: Software / Firmware artifacts mounted on Hardware LRUs (all 20 WS-X90 LRUs + portfolio LRUs)
    let sw_artifacts = [
        ("sw-01", "PRG-1090", "SYS-WSX90-01", "ast-01", "SW-MC-OS", "Mission Computer Flight OS (RHEL 9 RT + OpenSSH)", "OS / Platform", "9.4-openssh-9.6p1", "9.4-openssh-9.8p1 (CMP-X800-MC v2.0)", "cmp-1", "sha256:9f82a1c4d7e03b2288a1", "CycloneDX 1.5", "Needs remediation", "2026-11-16T12:15:00Z", "Apex MicroSystems"),
        ("sw-02", "PRG-1090", "SYS-WSX90-01", "ast-01", "SW-MC-OFP", "Operational Flight Program (ARINC-653 Partition Kernel)", "Flight Software", "4.3.0", "", "cmp-3", "sha256:4a91f00177b2c4e1", "CycloneDX 1.5", "Verified", "2026-11-16T12:15:00Z", "Equinox Defense"),
        ("sw-03", "PRG-1090", "SYS-WSX90-01", "ast-02", "SW-SBC-FW", "Measured ROM & UEFI Secure Boot Firmware", "Firmware", "2.1.0", "", "cmp-5", "sha256:7bc31902ee4091aa", "CycloneDX 1.5", "Verified", "2026-11-15T18:00:00Z", "Equinox Defense"),
        ("sw-04", "PRG-1090", "SYS-WSX90-01", "ast-03", "SW-CSM-FW", "Cryptographic Services Firmware (FIPS 140-3 #4812)", "Firmware", "3.4.2", "", "cmp-4", "sha256:e812fa0981c7442b", "CycloneDX 1.5", "Verified", "2026-11-15T18:00:00Z", "Equinox Defense"),
        ("sw-05", "PRG-1090", "SYS-WSX90-02", "ast-04", "SW-NAV-FW", "GPS Anti-Spoof Navigation Processor Firmware", "Firmware", "1.9.0", "", "", "sha256:5d01be78a2210f99", "CycloneDX 1.5", "Verified", "2026-11-10T09:00:00Z", "Apex MicroSystems"),
        ("sw-06", "PRG-1090", "SYS-WSX90-03", "ast-07", "SW-PNG-FW", "Protected Network Gateway Guard Image", "Firmware", "6.1.1", "", "", "sha256:1c77d0e90a538811", "CycloneDX 1.5", "Verified", "2026-11-14T11:30:00Z", "Equinox Defense"),
        ("sw-07", "PRG-1090", "SYS-WSX90-03", "ast-08", "SW-TDR-FW", "Tactical Datalink Fallback Waveform FPGA/FW", "Firmware", "8.3.0", "", "cmp-6", "sha256:33fa9018cd7712e4", "CycloneDX 1.5", "Verified", "2026-11-14T11:30:00Z", "Equinox Defense"),
        ("sw-08", "PRG-1090", "SYS-WSX90-04", "ast-10", "SW-PIC-FW", "Payload Interface Arm/Release Signer Firmware", "Firmware", "2.6.1", "2.6.2 (Key Chain Check)", "", "sha256:6b209cd44089ee21", "CycloneDX 1.5", "Needs remediation", "2026-11-15T08:45:00Z", "Equinox Defense"),
        ("sw-09", "PRG-1090", "SYS-WSX90-05", "ast-14", "SW-MAG-FW", "Maintenance Access Gateway SSH Bastion Image", "Firmware", "2.2.5", "2.3.0", "", "sha256:90ab1283fe44c091", "CycloneDX 1.5", "Update offered", "2026-11-12T10:20:00Z", "Equinox Defense"),
        ("sw-10", "PRG-1090", "SYS-WSX90-06", "ast-18", "SW-SLC-APP", "Security Log Collector Engine & SIEM Forwarder", "Software", "4.3.0-r36", "", "cmp-2", "sha256:44cd9187aabb2010", "CycloneDX 1.5", "Verified", "2026-11-16T14:00:00Z", "Equinox Defense"),
        ("sw-11", "PRG-1090", "SYS-WSX90-06", "ast-19", "SW-MLT-IMG", "Flightline Maintenance Laptop Diagnostic Image", "OS / Platform", "2026.06-pw", "2026.10-nonpersist-cac", "", "sha256:aa19e77103bb8102", "CycloneDX 1.5", "Needs remediation", "2026-11-12T09:00:00Z", "Dell Technologies Federal"),
        ("sw-12", "PRG-1090", "SYS-WSX90-07", "ast-17", "SW-PWS-APP", "Provisioning & Key-Fill Suite", "Software", "2026.10", "", "cmp-12", "sha256:88ef1042dc993108", "CycloneDX 1.5", "Verified", "2026-11-11T16:10:00Z", "Dell Technologies Federal"),
        ("sw-13", "PRG-1041", "SYS-ATLAS-S2", "ast-21", "SW-ATL-API", "Atlas Payment & Settlement Microservice", "Container Image", "2.14.0", "2.14.1", "", "sha256:f190028ca44d1192", "CycloneDX 1.5", "Needs remediation", "2026-11-14T10:00:00Z", "Larkspur Cloud"),
        ("sw-14", "PRG-2101", "SYS-CUSA-X800-S1", "ast-25", "SW-CUSA-OFP", "X800 Config A Partitioned Flight Software", "Flight Software", "4.3.0-cusa", "", "cmp-3", "sha256:d30482ac9910ff21", "CycloneDX 1.5", "Verified", "2026-11-09T11:00:00Z", "Equinox Defense"),
        ("sw-15", "PRG-2101", "SYS-CUSA-X800-S2", "ast-22", "SW-CWM-FW", "Customer Waveform Bus Isolation Firmware", "Firmware", "1.4.0", "", "", "sha256:29bc8810ef34ab91", "CycloneDX 1.5", "Verified", "2026-11-08T15:00:00Z", "Equinox Defense"),
        ("sw-16", "PRG-2101", "SYS-CUSA-R210-S1", "ast-26", "SW-R210-LCF", "R210 Launcher Power & Umbilical Firmware", "Firmware", "2.4.0", "", "cmp-7", "sha256:71fe9920cd12883a", "CycloneDX 1.5", "Verified", "2026-11-07T14:20:00Z", "Equinox Defense"),
        ("sw-17", "PRG-2201", "SYS-CUSC-G25-S1", "ast-24", "SW-SAT-FW", "SATCOM Encrypted Backhaul Modem Firmware", "Firmware", "3.0.1", "", "", "sha256:c01299fa8821bb43", "CycloneDX 1.5", "Verified", "2026-11-10T10:30:00Z", "Equinox Defense"),
        ("sw-18", "PRG-2201", "SYS-CUSC-G40-S1", "ast-27", "SW-G40-PLAN", "G40 Tactical Mission Planning & Telemetry Client", "Software", "3.1.0", "", "", "sha256:b77120ef44091288", "CycloneDX 1.5", "Verified", "2026-11-10T10:45:00Z", "Dell Technologies Federal"),
        // Remaining WS-X90 LRUs + dual boot/app layers so every single LRU has Tier-4 artifacts
        ("sw-19", "PRG-1090", "SYS-WSX90-01", "ast-02", "SW-SBC-TPM", "TPM 2.0 PCR Policy & Hash Verifier", "Bootloader", "1.4.2", "", "", "sha256:55aa1029ef3011bc", "CycloneDX 1.5", "Verified", "2026-11-15T18:00:00Z", "Equinox Defense"),
        ("sw-20", "PRG-1090", "SYS-WSX90-01", "ast-03", "SW-CSM-ZRO", "Emergency Zeroize & Keyfill Microcode", "Firmware", "1.1.0", "", "", "sha256:41bc8921cd3012aa", "CycloneDX 1.5", "Verified", "2026-11-15T18:00:00Z", "Equinox Defense"),
        ("sw-21", "PRG-1090", "SYS-WSX90-02", "ast-05", "SW-TR-GPSDO", "IEEE-1588 PTP & Disciplined Oscillator Firmware", "Firmware", "5.1.3", "", "", "sha256:32aa9182de10ff09", "CycloneDX 1.5", "Verified", "2026-11-10T09:15:00Z", "Helix Silicon Foundry"),
        ("sw-22", "PRG-1090", "SYS-WSX90-02", "ast-06", "SW-NSI-FPGA", "1553B Sensor Bus Filter FPGA Bitstream", "FPGA Bitstream", "1.2.0", "", "", "sha256:11cc0029aa9034fe", "CycloneDX 1.5", "Verified", "2026-11-10T09:20:00Z", "Apex MicroSystems"),
        ("sw-23", "PRG-1090", "SYS-WSX90-03", "ast-07", "SW-PNG-KRN", "Guard Separation Kernel & Policy Engine", "RTOS / OS", "6.1.1", "", "", "sha256:88ac1920cd4011ff", "CycloneDX 1.5", "Verified", "2026-11-14T11:30:00Z", "Equinox Defense"),
        ("sw-24", "PRG-1090", "SYS-WSX90-03", "ast-09", "SW-IES-IOS", "Catalyst Hardened Switch OS Image", "OS / Platform", "15.2(7)E9", "", "", "sha256:73cd8210af9022ee", "CycloneDX 1.5", "Verified", "2026-11-12T15:00:00Z", "Cisco Systems Federal"),
        ("sw-25", "PRG-1090", "SYS-WSX90-04", "ast-11", "SW-PSI-MON", "Dual-Channel Hardware Safety Monitor FW", "Firmware", "1.0.9", "", "", "sha256:24df9018bc3310aa", "CycloneDX 1.5", "Verified", "2026-11-11T10:00:00Z", "Equinox Defense"),
        ("sw-26", "PRG-1090", "SYS-WSX90-04", "ast-12", "SW-PTU-TLM", "Telemetry Packetizer & CCSDS Encoder FW", "Firmware", "3.3.0", "", "", "sha256:98ef2019da1188cc", "CycloneDX 1.5", "Verified", "2026-11-11T10:15:00Z", "Equinox Defense"),
        ("sw-27", "PRG-1090", "SYS-WSX90-05", "ast-13", "SW-PMC-BMC", "Platform Management Health & BIT Controller", "Firmware", "4.2.1", "", "", "sha256:61aa3902ef8821bb", "CycloneDX 1.5", "Verified", "2026-11-12T12:00:00Z", "Apex MicroSystems"),
        ("sw-28", "PRG-1090", "SYS-WSX90-05", "ast-15", "SW-SSM-SED", "TCG Opal FIPS Self-Encrypting Drive Controller", "Firmware", "1.4.0", "1.5.0", "", "sha256:45bc1092fe3312dd", "CycloneDX 1.5", "Update offered", "2026-11-12T12:30:00Z", "Equinox Defense"),
        ("sw-29", "PRG-1090", "SYS-WSX90-05", "ast-16", "SW-URC-BOOT", "Dual-Bank Golden Image Recovery Loader", "Bootloader", "3.0.2", "", "", "sha256:72de3019ac8812ff", "CycloneDX 1.5", "Verified", "2026-11-12T12:45:00Z", "Equinox Defense"),
        ("sw-30", "PRG-1090", "SYS-WSX90-06", "ast-18", "SW-SLC-OS", "Hardened Collector Appliance OS (RHEL 9)", "OS / Platform", "9.4.1", "", "", "sha256:19cd8012fa7723ee", "CycloneDX 1.5", "Verified", "2026-11-16T14:05:00Z", "Equinox Defense"),
        ("sw-31", "PRG-1090", "SYS-WSX90-07", "ast-20", "SW-CFG-OCI", "Signed Golden Image & OCI Artifact Registry", "Software", "2.8.0", "2.9.0", "", "sha256:82fa1029de9934aa", "CycloneDX 1.5", "Update offered", "2026-11-13T16:00:00Z", "Equinox Defense"),
        // Portfolio LRUs (Customer A/B/C & Enterprise programs)
        ("sw-32", "PRG-2101", "SYS-CUSA-X800-S1", "ast-28", "SW-SKR-DSP", "Target Seeker Signal Processor Firmware", "Firmware", "2.2.0", "", "", "sha256:a190bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-08T10:00:00Z", "Helix Silicon Foundry"),
        ("sw-33", "PRG-2101", "SYS-CUSA-X800-S2", "ast-29", "SW-BUS-ISO", "Rail Separation Coupler Firmware", "Firmware", "1.1.4", "", "", "sha256:b290bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-08T10:15:00Z", "Equinox Defense"),
        ("sw-34", "PRG-2101", "SYS-CUSA-R210-S1", "ast-30", "SW-SQB-SEQ", "Squib Ignition Safety Sequencer Firmware", "Firmware", "3.0.1", "", "", "sha256:c390bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-07T14:30:00Z", "Equinox Defense"),
        ("sw-35", "PRG-2102", "SYS-CUSB-S1", "ast-31", "SW-CUSB-OFP", "Palletized X800 Flight Program", "Flight Software", "4.3.0-cusb", "", "cmp-3", "sha256:d490bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-09T11:30:00Z", "Equinox Defense"),
        ("sw-36", "PRG-2102", "SYS-CUSB-S1", "ast-32", "SW-CUSB-NAV", "Pallet Inertial Guidance Firmware", "Firmware", "2.1.0", "", "", "sha256:e590bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-09T11:35:00Z", "Apex MicroSystems"),
        ("sw-37", "PRG-2102", "SYS-CUSB-S2", "ast-23", "SW-CUSB-PDU", "Pallet Power Distribution Controller FW", "Firmware", "2.1.0", "", "", "sha256:f690bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-09T11:40:00Z", "Equinox Defense"),
        ("sw-38", "PRG-2102", "SYS-CUSB-S2", "ast-33", "SW-CUSB-EJC", "Pneumatic Ejector Release Firmware", "Firmware", "1.5.2", "", "", "sha256:1790bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-09T11:45:00Z", "Equinox Defense"),
        ("sw-39", "PRG-2102", "SYS-CUSB-S3", "ast-34", "SW-CUSB-DL", "Pallet Fire Control Transceiver Firmware", "Firmware", "3.2.0", "", "", "sha256:2890bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-09T11:50:00Z", "Equinox Defense"),
        ("sw-40", "PRG-2201", "SYS-CUSC-G25-S1", "ast-35", "SW-G25-HMI", "Launch Control Operator Console OS", "OS / Platform", "5.1.0", "", "cmp-2", "sha256:3990bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-10T11:00:00Z", "Dell Technologies Federal"),
        ("sw-41", "PRG-2201", "SYS-CUSC-G25-S2", "ast-36", "SW-G25-PWR", "Shelter Safety Interlock Firmware", "Firmware", "2.0.3", "", "", "sha256:4090bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-10T11:05:00Z", "Equinox Defense"),
        ("sw-42", "PRG-2201", "SYS-CUSC-G40-S2", "ast-37", "SW-G40-RF", "Line-of-Sight RF Modem DSP Firmware", "Firmware", "4.0.1", "", "", "sha256:5190bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-10T11:10:00Z", "Equinox Defense"),
        ("sw-43", "PRG-1041", "SYS-ATLAS-S1", "ast-38", "SW-ATL-ENVOY", "Envoy FIPS mTLS Gateway Container", "Container Image", "1.30.2", "", "", "sha256:6290bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-14T10:15:00Z", "Larkspur Cloud"),
        ("sw-44", "PRG-1041", "SYS-ATLAS-S2", "ast-39", "SW-ATL-HSM", "CloudHSM PKCS#11 Client Runtime", "Firmware", "4.2.0", "", "", "sha256:7390bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-14T10:20:00Z", "Larkspur Cloud"),
        ("sw-45", "PRG-1013", "SYS-IDP-S1", "ast-40", "SW-IDP-KC", "Keycloak Hardened OIDC Runtime", "Container Image", "24.0.5", "", "", "sha256:8490bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-11T09:00:00Z", "Equinox Defense"),
        ("sw-46", "PRG-1013", "SYS-IDP-S2", "ast-41", "SW-IDP-HSM", "Luna HSM Cryptographic Firmware", "Firmware", "7.8.4", "", "", "sha256:9590bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-11T09:05:00Z", "Equinox Defense"),
        ("sw-47", "PRG-1028", "SYS-NDW-S1", "ast-42", "SW-NDW-KFK", "Kafka mTLS Ingestion Service", "Software", "3.7.1", "", "", "sha256:0690bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-11T09:10:00Z", "Northwind Analytics"),
        ("sw-48", "PRG-1028", "SYS-NDW-S2", "ast-43", "SW-NDW-CH", "ClickHouse Encrypted Analytics Engine", "Software", "24.8.3", "", "", "sha256:1690bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-11T09:15:00Z", "Northwind Analytics"),
        ("sw-49", "PRG-1007", "SYS-FOM-S1", "ast-44", "SW-FOM-APP", "Field Inspector Signed Mobile App", "Software", "4.1.0", "", "", "sha256:2690bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-11T09:20:00Z", "Equinox Defense"),
        ("sw-50", "PRG-1007", "SYS-FOM-S2", "ast-45", "SW-FOM-GW", "Mobile Sync mTLS Reverse Proxy", "Container Image", "2.5.1", "", "", "sha256:3690bc2233445566", "CycloneDX 1.5", "Verified", "2026-11-11T09:25:00Z", "Equinox Defense"),
        ("sw-51", "PRG-0994", "SYS-LBG-S1", "ast-46", "SW-LBG-BRG", "Legacy ISO-8583 Bridge Daemon", "Software", "1.8.0", "2.0.0", "", "sha256:4690bc2233445566", "CycloneDX 1.5", "Needs remediation", "2026-11-11T09:30:00Z", "Cobalt Mail"),
        ("sw-52", "PRG-0994", "SYS-LBG-S2", "ast-47", "SW-LBG-PG", "PostgreSQL 12 Legacy Store", "Software", "12.19", "16.4", "", "sha256:5690bc2233445566", "CycloneDX 1.5", "Needs remediation", "2026-11-11T09:35:00Z", "Meridian Payroll"),
    ];
    for (id, pid, sid, aid, code, name, kind, ver, tver, cid, sha, fmt, sbst, sbg, sup) in sw_artifacts {
        tx.execute(
            "INSERT OR IGNORE INTO lru_software_artifacts
             (id, program_id, system_id, asset_id, code, name, artifact_kind, version, target_version, component_id, sha256, sbom_format, sbom_status, sbom_generated_at, supplier, updated_at)
             SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16
             WHERE EXISTS (SELECT 1 FROM programs WHERE id = ?2)
               AND EXISTS (SELECT 1 FROM inventory_assets WHERE id = ?4)",
            params![id, pid, sid, aid, code, name, kind, ver, tver, cid, sha, fmt, sbst, sbg, sup, ts],
        )?;
    }

    // 3. SBOM Packages & CVEs linked to software artifacts & findings
    let sbom_pkgs = [
        ("pkg-01", "sw-01", "PRG-1090", "pkg:rpm/redhat/openssh-server@9.6p1-1.el9", "openssh-server", "9.6p1", "9.8p1", "BSD-2-Clause", "CVE-2024-6387", "High", "8.1", "fnd-1", "Vulnerable"),
        ("pkg-02", "sw-01", "PRG-1090", "pkg:rpm/redhat/openssl-libs@3.0.7-27.el9", "openssl-libs", "3.0.7", "", "Apache-2.0", "", "", "", "", "Clean"),
        ("pkg-03", "sw-02", "PRG-1090", "pkg:generic/equinox/arinc653-rtos@4.3.0", "arinc653-separation-kernel", "4.3.0", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-04", "sw-03", "PRG-1090", "pkg:generic/equinox/edk2-tpm2-loader@2.1.0", "edk2-measured-boot", "2.1.0", "", "BSD-2-Clause-Patent", "", "", "", "", "Clean"),
        ("pkg-05", "sw-04", "PRG-1090", "pkg:generic/equinox/fips-crypto-core@3.4.2", "fips-140-3-crypto-core", "3.4.2", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-06", "sw-06", "PRG-1090", "pkg:generic/equinox/nftables-guard@6.1.1", "nftables-domain-guard", "6.1.1", "", "GPL-2.0-only", "", "", "", "", "Clean"),
        ("pkg-07", "sw-08", "PRG-1090", "pkg:generic/equinox/arming-cms-verifier@2.6.1", "arming-cms-verifier", "2.6.1", "2.6.2", "Proprietary", "CWE-347", "Critical", "9.0", "fnd-3", "Vulnerable"),
        ("pkg-08", "sw-09", "PRG-1090", "pkg:rpm/redhat/libcurl@7.76.1-26.el9", "libcurl", "7.76.1", "8.4.0", "curl", "CVE-2023-38545", "High", "7.5", "", "Mitigated"),
        ("pkg-09", "sw-10", "PRG-1090", "pkg:rpm/redhat/rsyslog-tls@8.2310.0-4.el9", "rsyslog-tls", "8.2310.0", "", "GPL-3.0-or-later", "", "", "", "", "Clean"),
        ("pkg-10", "sw-11", "PRG-1090", "pkg:rpm/redhat/pam_pkcs11@0.6.12-1.el9", "pam_pkcs11-auth-profile", "0.6.12", "2026.10", "LGPL-2.1", "CWE-308", "Critical", "9.1", "fnd-2", "Vulnerable"),
        ("pkg-11", "sw-13", "PRG-1041", "pkg:cargo/jsonwebtoken@8.3.0", "jsonwebtoken", "8.3.0", "9.3.0", "MIT", "CVE-2024-3988", "High", "7.4", "fnd-8", "Vulnerable"),
        ("pkg-12", "sw-14", "PRG-2101", "pkg:generic/equinox/arinc653-rtos@4.3.0", "arinc653-separation-kernel", "4.3.0", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-13", "sw-15", "PRG-2101", "pkg:generic/equinox/cwm-waveform-dsp@1.4.0", "cwm-waveform-dsp", "1.4.0", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-14", "sw-17", "PRG-2201", "pkg:generic/equinox/satcom-transec@3.0.1", "satcom-transec-kmod", "3.0.1", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-15", "sw-05", "PRG-1090", "pkg:generic/apex/nav-kalman-dsp@1.9.0", "nav-kalman-dsp", "1.9.0", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-16", "sw-07", "PRG-1090", "pkg:generic/equinox/tdr-link-sdr@8.3.0", "tdr-link-sdr-modem", "8.3.0", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-17", "sw-12", "PRG-1090", "pkg:rpm/redhat/pkcs11-helper@1.29.0", "pkcs11-helper", "1.29.0", "", "BSD-3-Clause", "", "", "", "", "Clean"),
        ("pkg-18", "sw-19", "PRG-1090", "pkg:generic/tcg/tpm2-tss@4.0.1", "tpm2-tss", "4.0.1", "", "BSD-2-Clause", "", "", "", "", "Clean"),
        ("pkg-19", "sw-20", "PRG-1090", "pkg:generic/equinox/csm-zeroize-rom@1.1.0", "csm-zeroize-rom", "1.1.0", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-20", "sw-21", "PRG-1090", "pkg:generic/linuxptp/ptp4l@4.2", "linuxptp-daemon", "4.2", "", "GPL-2.0-only", "", "", "", "", "Clean"),
        ("pkg-21", "sw-22", "PRG-1090", "pkg:generic/xilinx/mil1553-ip-core@1.2.0", "mil1553-bus-ip-core", "1.2.0", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-22", "sw-23", "PRG-1090", "pkg:generic/equinox/seL4-guard-kernel@6.1.1", "seL4-guard-microkernel", "6.1.1", "", "GPL-2.0-only", "", "", "", "", "Clean"),
        ("pkg-23", "sw-24", "PRG-1090", "pkg:generic/cisco/ios-xe-catalyst@15.2.7", "cisco-ios-xe-core", "15.2.7", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-24", "sw-25", "PRG-1090", "pkg:generic/freertos/freertos-kernel@11.0.1", "freertos-safety-kernel", "11.0.1", "", "MIT", "", "", "", "", "Clean"),
        ("pkg-25", "sw-26", "PRG-1090", "pkg:generic/equinox/ccsds-tm-encoder@3.3.0", "ccsds-tm-encoder", "3.3.0", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-26", "sw-27", "PRG-1090", "pkg:generic/openbmc/phosphor-bmc@4.2.1", "phosphor-bmc-core", "4.2.1", "", "Apache-2.0", "", "", "", "", "Clean"),
        ("pkg-27", "sw-28", "PRG-1090", "pkg:generic/wolfssl/wolfssl@5.6.6", "wolfssl", "5.6.6", "5.7.2", "GPL-2.0-only", "CVE-2024-1544", "Medium", "5.9", "", "Mitigated"),
        ("pkg-28", "sw-29", "PRG-1090", "pkg:generic/denx/u-boot-verified@2024.04", "u-boot-verified-fit", "2024.04", "", "GPL-2.0-or-later", "", "", "", "", "Clean"),
        ("pkg-29", "sw-30", "PRG-1090", "pkg:rpm/redhat/systemd@252-32.el9", "systemd-journal-hardened", "252-32", "", "LGPL-2.1-or-later", "", "", "", "", "Clean"),
        ("pkg-30", "sw-31", "PRG-1090", "pkg:oci/goharbor/harbor-core@2.8.0", "harbor-registry-core", "2.8.0", "2.9.0", "Apache-2.0", "", "", "", "", "Clean"),
        ("pkg-31", "sw-32", "PRG-2101", "pkg:generic/helix/seeker-fft-dsp@2.2.0", "seeker-fft-dsp", "2.2.0", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-32", "sw-35", "PRG-2102", "pkg:generic/equinox/arinc653-rtos@4.3.0", "arinc653-separation-kernel", "4.3.0", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-33", "sw-37", "PRG-2102", "pkg:generic/equinox/pdu-squib-ctl@2.1.0", "pdu-squib-ctl", "2.1.0", "", "Proprietary", "", "", "", "", "Clean"),
        ("pkg-34", "sw-40", "PRG-2201", "pkg:rpm/redhat/qt6-base@6.5.3", "qt6-launch-hmi", "6.5.3", "", "LGPL-3.0-only", "", "", "", "", "Clean"),
        ("pkg-35", "sw-43", "PRG-1041", "pkg:oci/envoyproxy/envoy@1.30.2", "envoy-fips-proxy", "1.30.2", "", "Apache-2.0", "", "", "", "", "Clean"),
        ("pkg-36", "sw-45", "PRG-1013", "pkg:maven/org.keycloak/keycloak-core@24.0.5", "keycloak-oidc-core", "24.0.5", "", "Apache-2.0", "", "", "", "", "Clean"),
        ("pkg-37", "sw-47", "PRG-1028", "pkg:maven/org.apache.kafka/kafka-clients@3.7.1", "kafka-clients", "3.7.1", "", "Apache-2.0", "", "", "", "", "Clean"),
        ("pkg-38", "sw-49", "PRG-1007", "pkg:npm/capacitor-sqlcipher@4.1.0", "capacitor-sqlcipher", "4.1.0", "", "MIT", "", "", "", "", "Clean"),
        ("pkg-39", "sw-51", "PRG-0994", "pkg:generic/openssl/openssl@1.1.1k", "openssl-legacy", "1.1.1k", "3.0.15", "OpenSSL", "CVE-2023-5678", "High", "7.5", "", "Vulnerable"),
        ("pkg-40", "sw-52", "PRG-0994", "pkg:rpm/postgresql/postgresql12-server@12.19", "postgresql12-server", "12.19", "16.4", "PostgreSQL", "CVE-2024-7348", "High", "8.8", "", "Vulnerable"),
    ];
    for (id, swid, pid, purl, pname, pver, fver, lic, cve, sev, cvss, fid, st) in sbom_pkgs {
        tx.execute(
            "INSERT OR IGNORE INTO sbom_packages
             (id, software_id, program_id, purl, package_name, version, fixed_version, license, cve_id, cve_severity, cvss_score, finding_id, status)
             SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13
             WHERE EXISTS (SELECT 1 FROM lru_software_artifacts WHERE id = ?2)
               AND EXISTS (SELECT 1 FROM programs WHERE id = ?3)",
            params![id, swid, pid, purl, pname, pver, fver, lic, cve, sev, cvss, fid, st],
        )?;
    }

    // 4. Multi-system assessment scope links & finding system ownership
    let asmt_sys = [
        ("asys-1", "asmt-1", "PRG-1090", "SYS-WSX90-AV", "Increment 2 airborne cyber resiliency & OpenSSH 9.8p1 rig verification", "In Assessment", 24, 15, 5),
        ("asys-2", "asmt-1", "PRG-1090", "SYS-WSX90-GSE", "Flightline MFA non-persistent image & SIEM traffic baselining verification", "In Assessment", 18, 12, 2),
        ("asys-3", "asmt-2", "PRG-1090", "SYS-WSX90-AV", "Block 1 initial baseline controls across airborne LRUs", "Completed", 24, 19, 0),
        ("asys-4", "asmt-2", "PRG-1090", "SYS-WSX90-GSE", "Block 1 initial baseline controls across ground support terminals", "Completed", 18, 15, 0),
        ("asys-5", "asmt-3", "PRG-1090", "SYS-WSX90-AV", "FY27 CVI operational bus & partition fault testing", "Planned", 14, 0, 0),
        ("asys-6", "asmt-4", "PRG-1041", "SYS-ATLAS", "Adversarial penetration assessment of GovCloud IL5 payment APIs", "Completed", 22, 19, 1),
        ("asys-7", "asmt-5", "PRG-2101", "SYS-CUSA-X800", "Customer A Config A OVL-CUSA-SSRD delta controls & CS-CWM separation", "Completed", 18, 16, 1),
        ("asys-8", "asmt-5", "PRG-2101", "SYS-CUSA-R210", "Customer A R210 launcher rail umbilical interlock verification", "Completed", 12, 12, 0),
    ];
    for (id, aid, pid, sid, note, st, ca, cs, ofnd) in asmt_sys {
        tx.execute(
            "INSERT OR IGNORE INTO assessment_systems
             (id, assessment_id, program_id, system_id, scope_note, status, controls_assessed, controls_satisfied, open_findings)
             SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9
             WHERE EXISTS (SELECT 1 FROM assessments WHERE id = ?2)
               AND EXISTS (SELECT 1 FROM systems WHERE id = ?4)",
            params![id, aid, pid, sid, note, st, ca, cs, ofnd],
        )?;
    }

    for (fid, sid) in [
        ("fnd-1", "SYS-WSX90-AV"),
        ("fnd-2", "SYS-WSX90-GSE"),
        ("fnd-3", "SYS-WSX90-AV"),
        ("fnd-4", "SYS-WSX90-AV"),
        ("fnd-5", "SYS-WSX90-GSE"),
        ("fnd-6", "SYS-WSX90-AV"),
        ("fnd-7", "SYS-WSX90-AV"),
        ("fnd-8", "SYS-ATLAS"),
        ("fnd-9", "SYS-CUSA-X800"),
    ] {
        tx.execute(
            "UPDATE findings SET system_id = ?1 WHERE id = ?2 AND system_id = ''",
            params![sid, fid],
        )?;
    }

    tx.commit()?;
    normalize_flat_wizard_assets(conn)?;
    Ok(())
}

/// Promotes any legacy flat `Subsystem` or `Software` rows inside `inventory_assets`
/// (created by earlier Program Wizard runs) into proper Tier-2 `systems` and Tier-4 `lru_software_artifacts`.
pub fn normalize_flat_wizard_assets(conn: &Connection) -> AppResult<()> {
    let ts = now_iso();
    let tx = conn.unchecked_transaction()?;

    // 1. Convert flat `Subsystem` inventory_assets rows into Tier-2 child systems
    let sub_assets: Vec<(String, String, String, String, String, String)> = {
        let mut st = tx.prepare(
            "SELECT id, program_id, code, name, owner, system_id
             FROM inventory_assets
             WHERE LOWER(asset_type) = 'subsystem'",
        )?;
        st.query_map([], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };

    for (aid, pid, scode, sname, owner, parent_sys_id) in &sub_assets {
        let sub_sys_id = format!("sys-sub-{aid}");
        tx.execute(
            "INSERT OR IGNORE INTO systems
             (id, program_id, code, name, kind, baseline_name, owner, status, description, created_at, parent_system_id, boundary_status, product_id, assessment_status)
             SELECT ?1, ?2, ?3, ?4, 'Subsystem', '', ?5, 'Active', 'Subsystem decomposed from product architecture.', ?6, ?7, 'In Boundary', '', 'In Assessment'
             WHERE EXISTS (SELECT 1 FROM programs WHERE id = ?2)
               AND (?7 = '' OR EXISTS (SELECT 1 FROM systems WHERE id = ?7))",
            params![sub_sys_id, pid, scode, sname, owner, ts, parent_sys_id],
        )?;
        let prefix = format!("{}-", scode.trim().to_uppercase());
        tx.execute(
            "UPDATE inventory_assets
             SET system_id = ?1
             WHERE program_id = ?2
               AND system_id = ?3
               AND UPPER(code) LIKE ?4 || '%'
               AND LOWER(asset_type) != 'subsystem'",
            params![sub_sys_id, pid, parent_sys_id, prefix],
        )?;
        tx.execute("DELETE FROM inventory_assets WHERE id = ?1", [aid])?;
    }

    // 2. Convert flat `Software` / `Firmware` inventory_assets rows into Tier-4 lru_software_artifacts
    let sw_assets: Vec<(String, String, String, String, String, String, String, String, String)> = {
        let mut st = tx.prepare(
            "SELECT id, program_id, code, name, asset_type, vendor, version, sbom_status, system_id
             FROM inventory_assets
             WHERE LOWER(asset_type) IN ('software', 'firmware')",
        )?;
        st.query_map([], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
                r.get(7)?,
                r.get(8)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };

    for (aid, pid, code, name, atype, vendor, version, sbom_status, sys_id) in sw_assets {
        let up_code = code.trim().to_uppercase();
        let prefix_two = up_code
            .split('-')
            .take(2)
            .collect::<Vec<_>>()
            .join("-");

        let host_asset: Option<(String, String)> = tx
            .query_row(
                "SELECT id, system_id FROM inventory_assets
                 WHERE program_id = ?1
                   AND id != ?2
                   AND LOWER(asset_type) NOT IN ('subsystem', 'software', 'firmware')
                   AND (UPPER(code) LIKE ?3 || '%' OR system_id = ?4)
                 ORDER BY CASE WHEN UPPER(code) LIKE ?3 || '%' THEN 0 ELSE 1 END, code ASC
                 LIMIT 1",
                params![pid, aid, prefix_two, sys_id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .ok();

        if let Some((host_id, host_sys_id)) = host_asset {
            let sw_id = format!("sw-{aid}");
            let sha = format!("sha256:{}", aid.replace('-', ""));
            tx.execute(
                "INSERT OR IGNORE INTO lru_software_artifacts
                 (id, program_id, system_id, asset_id, code, name, artifact_kind, version, target_version, component_id, sha256, sbom_format, sbom_status, sbom_generated_at, supplier, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, '', '', ?9, 'CycloneDX 1.5', ?10, ?11, ?12, ?11)",
                params![sw_id, pid, host_sys_id, host_id, up_code, name, atype, version, sha, sbom_status, ts, vendor],
            )?;
            let pkg_id = format!("pkg-{aid}");
            let pkg_slug = up_code.to_lowercase();
            tx.execute(
                "INSERT OR IGNORE INTO sbom_packages
                 (id, software_id, program_id, purl, package_name, version, fixed_version, license, cve_id, cve_severity, cvss_score, finding_id, status)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, '', 'Proprietary', '', '', '', '', 'Clean')",
                params![pkg_id, sw_id, pid, format!("pkg:generic/equinox/{pkg_slug}@{version}"), pkg_slug, version],
            )?;
            tx.execute("DELETE FROM inventory_assets WHERE id = ?1", [&aid])?;
        }
    }

    tx.commit()?;
    Ok(())
}
