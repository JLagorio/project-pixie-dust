use rusqlite::{params, Connection, OptionalExtension, Transaction};

use crate::error::AppResult;
use crate::services::assurance::canonical_control_family;
use crate::state::now_iso;

pub const SEED_CORPUS_VERSION: &str = "ppd-v1";

pub fn ensure_seeded(conn: &Connection) -> AppResult<()> {
    let ver: Option<String> = conn
        .query_row(
            "SELECT value_json FROM workspace_prefs WHERE key = 'seed_corpus_version'",
            [],
            |r| r.get(0),
        )
        .optional()?;

    let expected = format!("\"{SEED_CORPUS_VERSION}\"");
    if ver.as_deref() == Some(expected.as_str()) {
        ensure_system_relations_seeded(conn)?;
        return Ok(());
    }
    if ver.as_deref() == Some("\"supabase-v2\"") {
        conn.execute(
            "INSERT OR REPLACE INTO workspace_prefs (key, value_json, updated_at) VALUES ('seed_corpus_version', ?1, ?2)",
            params![expected, now_iso()],
        )?;
        ensure_system_relations_seeded(conn)?;
        return Ok(());
    }

    seed_fresh_workspace(conn)
}

pub fn seed_fresh_workspace(conn: &Connection) -> AppResult<()> {
    let tx = conn.unchecked_transaction()?;
    clear_all_tables(&tx)?;
    seed_all(&tx)?;
    tx.commit()?;
    ensure_system_relations_seeded(conn)?;
    Ok(())
}

/// Idempotently ensure every system & subsystem has relational allocations, evidence, and baseline records.
pub fn ensure_system_relations_seeded(conn: &Connection) -> AppResult<()> {
    let ts = now_iso();
    let extra_reqs = [
        (
            "req-035",
            "PRG-1090",
            "REQ-035",
            "Navigation Anti-Spoof & Holdover Timing",
            "Navigation Processor (LRU-004) and Timing Receiver (LRU-005) shall enforce cryptographic GPS anti-spoof checks and 120s timing holdover.",
            "SUB-02 Navigation & Timing",
            r#"["CM-2","SI-2"]"#,
            "Amara Bell",
            "Approved",
        ),
        (
            "req-084",
            "PRG-1090",
            "REQ-084",
            "Dual-Signed Payload Arming & Telemetry Interlock",
            "Payload Interface Controller (LRU-010) and Safety Interlock (LRU-011) shall enforce dual-signed arming chains and isolated telemetry frames.",
            "SUB-04 Payload Interface",
            r#"["AU-10","SC-29"]"#,
            "Sarah Chen",
            "Approved",
        ),
    ];
    for (id, pid, code, title, stmt, alloc, ctls, owner, st) in extra_reqs {
        conn.execute(
            "INSERT OR IGNORE INTO requirements (id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, pid, code, title, stmt, alloc, ctls, owner, st, "2026-09-22T12:00:00Z"],
        )?;
    }

    let extra_ev = [
        (
            "ev-109",
            "PRG-1090",
            "EV-109",
            "Timing Receiver Anti-Spoof & Holdover Log (LRU-005)",
            "Test report",
            "REQ-035",
            "CM-2",
            "Amara Bell",
            "Accepted",
            "lru005-holdover-verification.log",
            "2026-11-09",
            "2027-05-09",
            "Verified 120s holdover accuracy and anti-spoof key sync.",
        ),
        (
            "ev-110",
            "PRG-1090",
            "EV-110",
            "Payload Safety Interlock Dual-Signature Trace (LRU-010/011)",
            "Test report",
            "REQ-084",
            "AU-10",
            "Sarah Chen",
            "Pending review",
            "lru010-arming-chain-trace.json",
            "2026-11-15",
            "2027-05-15",
            "",
        ),
    ];
    for (id, pid, code, title, kind, rq, ctl, owner, st, fname, col, ren, rnote) in extra_ev {
        conn.execute(
            "INSERT OR IGNORE INTO evidence (id, program_id, code, title, kind, requirement_code, control_code, owner, status, file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, NULL, ?10, ?11, ?12, ?13, NULL, NULL)",
            params![id, pid, code, title, kind, rq, ctl, owner, st, fname, col, ren, rnote],
        )?;
    }

    let extra_systems = [
        (
            "SYS-FOM",
            "PRG-1007",
            "fom-client",
            "Field Operations Mobile Client",
            "Mobile Application",
            "NIST SP 800-53 Rev 5 Low",
            "Priya Raghavan",
            "Active",
            "Flightline mobile triage application communicating over TLS with enterprise API gateway.",
        ),
        (
            "SYS-LBG",
            "PRG-0994",
            "lbg-host",
            "Legacy Billing Gateway Host",
            "Legacy System",
            "NIST SP 800-53 Rev 5 Moderate",
            "Joel Barrantes",
            "Inactive",
            "End-of-support billing host migrating workloads to PRG-1041 Atlas.",
        ),
    ];
    for (id, pid, code, name, kind, base, owner, st, desc) in extra_systems {
        conn.execute(
            "INSERT OR IGNORE INTO systems (id, program_id, code, name, kind, baseline_name, owner, status, description, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, pid, code, name, kind, base, owner, st, desc, ts],
        )?;
    }
    crate::db::seed_v2::ensure_v2_seed(conn)?;
    Ok(())
}

pub fn clear_all_tables(tx: &Transaction<'_>) -> AppResult<()> {
    tx.execute_batch(
        "
        DROP TABLE IF EXISTS state;
        DELETE FROM assessment_systems;
        DELETE FROM sbom_packages;
        DELETE FROM lru_software_artifacts;
        DELETE FROM change_impacts;
        DELETE FROM package_shares;
        DELETE FROM authorization_packages;
        DELETE FROM threat_techniques;
        DELETE FROM cyber_te_campaigns;
        DELETE FROM conmon_checks;
        DELETE FROM policies;
        DELETE FROM security_plans;
        DELETE FROM itcsc_fields;
        DELETE FROM ppsm_entries;
        DELETE FROM interconnections;
        DELETE FROM inventory_assets;
        DELETE FROM common_providers;
        DELETE FROM enclaves;
        DELETE FROM ai_drafts;
        DELETE FROM ai_runs;
        DELETE FROM ai_agents;
        DELETE FROM reports;
        DELETE FROM data_calls;
        DELETE FROM integrations;
        DELETE FROM frameworks_overlays;
        DELETE FROM suppliers;
        DELETE FROM components;
        DELETE FROM products;
        DELETE FROM federated_artifacts;
        DELETE FROM workspace_prefs;
        DELETE FROM audit_events;
        DELETE FROM comments;
        DELETE FROM tasks;
        DELETE FROM ssp_revisions;
        DELETE FROM ssp_sections;
        DELETE FROM lifecycle_gates;
        DELETE FROM risks;
        DELETE FROM poam_items;
        DELETE FROM stig_rules;
        DELETE FROM findings;
        DELETE FROM assessments;
        DELETE FROM evidence;
        DELETE FROM files;
        DELETE FROM requirements;
        DELETE FROM controls;
        DELETE FROM systems;
        DELETE FROM program_roles;
        DELETE FROM programs;
        DELETE FROM users;
        ",
    )?;
    Ok(())
}

/// Seed starter lifecycle gates, SSP sections, and 8 starter controls for newly created programs.
#[allow(clippy::too_many_arguments)]
pub fn seed_program_starters(
    tx: &Transaction<'_>,
    program_id: &str,
    code: &str,
    name: &str,
    host: &str,
    owner: &str,
    conf: &str,
    integ: &str,
    avail: &str,
) -> AppResult<()> {
    let ts = now_iso();
    let gates = [
        (1, "SRR", "System Requirements Review", "TMRR", "Planned", "2027-01-15"),
        (2, "SFR", "System Functional Review", "TMRR", "Planned", "2027-03-01"),
        (3, "PDR", "Preliminary Design Review", "TMRR", "Planned", "2027-05-15"),
        (4, "CDR", "Critical Design Review", "EMD", "Planned", "2027-08-01"),
        (5, "TRR", "Test Readiness Review", "EMD", "Planned", "2027-10-15"),
        (6, "IATT", "Interim Authority to Test", "EMD", "Planned", "2027-11-20"),
        (7, "ATO", "Authority to Operate", "Production & Deployment", "Planned", "2028-02-01"),
        (8, "IOC", "Initial Operational Capability", "Production & Deployment", "Planned", "2028-04-01"),
    ];
    for (seq, gcode, gname, phase, st, due) in gates {
        let gid = format!("{program_id}-gate-{}", gcode.to_lowercase());
        let criteria = serde_json::json!([
            { "label": format!("{gcode} security exit criteria verified"), "done": false },
            { "label": "Control traceability and evidence reviewed", "done": false }
        ])
        .to_string();
        tx.execute(
            "INSERT OR IGNORE INTO lifecycle_gates (id, program_id, seq, code, name, phase, status, owner, due_date, conditions, criteria_json)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, '', ?10)",
            params![gid, program_id, seq, gcode, gname, phase, st, owner, due, criteria],
        )?;
    }

    let sections = [
        (
            "s1",
            "1 · System Identification & Mission Purpose",
            format!("{code} {name} provides mission assurance capabilities hosted on {host}. Owned by {owner}."),
        ),
        (
            "s2",
            "2 · Security Categorization (FIPS 199 / CNSSI 1253)",
            format!("Categorization: Confidentiality {conf} / Integrity {integ} / Availability {avail}."),
        ),
        (
            "s5",
            "5 · Authorization Boundary & Architecture",
            format!("Hardware, firmware, and external interfaces within the {code} authorization boundary."),
        ),
        (
            "s11",
            "11 · Control Implementation Statements (All Baseline Controls)",
            "Inherited, shared, and system-specific NIST SP 800-53 Rev 5 control narratives.".to_string(),
        ),
    ];
    for (skey, stitle, content) in sections {
        let sid = format!("{program_id}-ssp-{skey}");
        tx.execute(
            "INSERT OR IGNORE INTO ssp_sections (id, program_id, section_key, title, content, status, updated_by, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 'Draft', ?6, ?7)",
            params![sid, program_id, skey, stitle, content, owner, ts],
        )?;
    }

    let starter_controls = [
        ("AC-2", "Account Management"),
        ("AC-3", "Access Enforcement"),
        ("AU-2", "Event Logging"),
        ("CM-2", "Baseline Configuration"),
        ("IA-2", "Identification and Authentication"),
        ("RA-5", "Vulnerability Monitoring and Scanning"),
        ("SC-7", "Boundary Protection"),
        ("SI-2", "Flaw Remediation"),
    ];
    for (ccode, ctitle) in starter_controls {
        let cid = format!("{program_id}-ctl-{}", ccode.to_lowercase());
        let cfamily = canonical_control_family(ccode);
        tx.execute(
            "INSERT OR IGNORE INTO controls (id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 'In baseline', 'Planned', 'No requirement', 'System-specific', ?6, '', '', ?7)",
            params![cid, program_id, ccode, ctitle, cfamily, owner, ts],
        )?;
    }

    crate::db::seed_extended::seed_program_starters(tx, program_id, code, name, host, owner)?;
    Ok(())
}

/// Reset and populate the complete Project Pixie Dust relational dataset.
pub fn seed_all(tx: &Transaction<'_>) -> AppResult<()> {
    let ts = now_iso();

    // 1. Personnel & Roles (16 @equinox.mil + Workspace Owner)
    let users = [
        ("usr-1", "Ingrid Solberg", "ingrid.solberg@equinox.mil", "editor", "Anti-Tamper & Firmware Security Engineer (ISSE)", "641 · Systems Security Analyst", 1),
        ("usr-2", "Priya Raghavan", "priya.raghavan@equinox.mil", "editor", "Principal Product Security Engineer (ISSO · AD)", "461 · Systems Security Analyst", 1),
        ("usr-3", "Joel Barrantes", "joel.barrantes@equinox.mil", "admin", "Platform & Build Infrastructure Lead (ISSM)", "722 · Information Systems Security Manager", 1),
        ("usr-4", "D. Okafor", "d.okafor@equinox.mil", "assessor", "Navy SCA — NAVWAR (Lead Control Assessor)", "612 · Security Control Assessor", 1),
        ("usr-5", "R. Calloway", "r.calloway@equinox.mil", "owner", "SES — PEO Digital (Authorizing Official)", "611 · Authorizing Official", 1),
        ("usr-6", "Ray Colston", "ray.colston@equinox.mil", "editor", "Deputy Program Manager (System Owner)", "801 · Program Manager", 1),
        ("usr-7", "Nadia Fournier", "nadia.fournier@equinox.mil", "assessor", "Verification Engineer (SCA)", "612 · Security Control Assessor", 1),
        ("usr-8", "Alex Mercer", "alex.mercer@equinox.mil", "owner", "Workspace Owner & Platform Lead", "722 · Information Systems Security Manager", 1),
        ("usr-9", "Amara Bell", "amara.bell@equinox.mil", "editor", "Lead Systems Engineer", "641 · Systems Security Analyst", 1),
        ("usr-10", "Wes Duarte", "wes.duarte@equinox.mil", "editor", "Red Team & Cyber Resiliency Lead", "632 · Systems Developer", 1),
        ("usr-11", "Marcus Ryde", "marcus.ryde@equinox.mil", "editor", "Secure Boot Lead (MS Business Line Owner)", "632 · Systems Developer", 1),
        ("usr-12", "Sarah Chen", "sarah.chen@equinox.mil", "editor", "Autonomy Software Architect (PM)", "801 · Program Manager", 1),
        ("usr-13", "Elena Vasquez", "elena.vasquez@equinox.mil", "assessor", "Product Security Control Assessor (SCA)", "612 · Security Control Assessor", 1),
        ("usr-14", "Dan Whitfield", "dan.whitfield@equinox.mil", "editor", "Boot ROM & Bootloader Engineer (SO)", "632 · Systems Developer", 1),
        ("usr-15", "Hana Lindqvist", "hana.lindqvist@equinox.mil", "editor", "Fixture & Enclosure Design Lead", "631 · Information Systems Security Developer", 1),
        ("usr-16", "Tom Okafor", "tom.okafor@equinox.mil", "editor", "Test Equipment Verification Engineer", "641 · Systems Security Analyst", 1),
        ("usr-17", "Victor Amsel", "victor.amsel@equinox.mil", "editor", "Key Management & PKI Engineer", "641 · Systems Security Analyst", 1),
    ];
    for (id, name, email, role, title, dod, qual) in users {
        tx.execute(
            "INSERT INTO users (id, name, email, workspace_role, title, dod_8140_role, qualified, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![id, name, email, role, title, dod, qual, ts],
        )?;
    }

    // 2. Programs (All 9 Portfolio & Product Integration Programs)
    let programs = [
        (
            "PRG-1090",
            "WS-X90",
            "WS-X90 Sentinel Mission System",
            "Deployed Platform · Block 1.1",
            "EMD",
            "Monitor",
            "High",
            "High",
            "Moderate",
            "Ray Colston",
            "ATO with Conditions",
            "Primary airborne weapon system boundary (6 subsystems, 20 LRUs) undergoing Increment 2 expanded control assessment ahead of Milestone C.",
        ),
        (
            "PRG-1041",
            "ATLAS",
            "Atlas Payments Platform",
            "AWS GovCloud (IL5)",
            "Production & Deployment",
            "Monitor",
            "High",
            "High",
            "Moderate",
            "Ray Colston",
            "ATO with Conditions",
            "Major payment orchestration application operating on AWS GovCloud IL5 with 120-day mission API remediation conditions.",
        ),
        (
            "PRG-1028",
            "NDW",
            "Northwind Data Warehouse",
            "AWS Commercial",
            "O&S",
            "Monitor",
            "Moderate",
            "Moderate",
            "Low",
            "Marcus Ryde",
            "Authorized",
            "Enterprise mission analytics warehouse operating under active three-year authorization and quarterly ConMon cadence.",
        ),
        (
            "PRG-1013",
            "IDP",
            "Corporate Identity Provider",
            "Azure Enterprise",
            "O&S",
            "Monitor",
            "High",
            "High",
            "High",
            "Victor Amsel",
            "Authorized",
            "Common control provider delivering SSO, MFA, account provisioning, and PKI inheritance across 15 controls.",
        ),
        (
            "PRG-1007",
            "FOM",
            "Field Operations Mobile",
            "AWS Commercial",
            "TMRR",
            "Implement",
            "Low",
            "Low",
            "Low",
            "Priya Raghavan",
            "In Preparation",
            "Flightline mobile triage companion preparing initial NIST SP 800-53 Low baseline authorization package.",
        ),
        (
            "PRG-0994",
            "LBG",
            "Legacy Billing Gateway",
            "On-Premise Data Center",
            "O&S",
            "Authorize",
            "Moderate",
            "High",
            "Moderate",
            "Joel Barrantes",
            "Denied",
            "Legacy on-premise gateway whose reauthorization was denied due to EOS operating system; workloads migrating to PRG-1041 Atlas.",
        ),
        (
            "PRG-2101",
            "CUSA-X800",
            "Customer A · X800 Rail Integration",
            "Air Defense · Lug & Rail",
            "EMD",
            "Authorize",
            "High",
            "High",
            "Moderate",
            "Sarah Chen",
            "In Review",
            "X800 Config A Lug & Rail fielding with R210 launcher electronics and OVL-CUSA-SSRD overlay; package awaiting AO signature.",
        ),
        (
            "PRG-2102",
            "CUSB-X800",
            "Customer B · X800 Palletized Integration",
            "Air Defense · Palletized",
            "EMD",
            "Assess",
            "High",
            "High",
            "High",
            "Hana Lindqvist",
            "Active",
            "X800 Config C palletized launch platform adding Pallet Power Distribution Unit and Range Safety Receiver.",
        ),
        (
            "PRG-2201",
            "CUSC-G25",
            "Customer C · G25 Battery Control Fielding",
            "Mission Systems · Vehicle",
            "Production & Deployment",
            "Assess",
            "Moderate",
            "Moderate",
            "Moderate",
            "Marcus Ryde",
            "Active",
            "G25 Vehicle-Mounted launch control shelter paired with G40 transportable ground terminal and satellite backhaul.",
        ),
    ];
    for (id, code, name, host, phase, step, c, i, a, owner, st, desc) in programs {
        tx.execute(
            "INSERT INTO programs (id, code, name, host, acq_phase, rmf_step, confidentiality, integrity, availability, owner, status, description, archived, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 0, ?13, ?13)",
            params![id, code, name, host, phase, step, c, i, a, owner, st, desc, ts],
        )?;
    }

    // RMF Role Assignments across Programs
    let proles = [
        ("pr-1", "PRG-1090", "R. Calloway", "Authorizing Official (AO)"),
        ("pr-2", "PRG-1090", "D. Okafor", "Lead Assessor (SCA)"),
        ("pr-3", "PRG-1090", "Nadia Fournier", "Assessor (SCA)"),
        ("pr-4", "PRG-1090", "Joel Barrantes", "ISSM"),
        ("pr-5", "PRG-1090", "Priya Raghavan", "ISSO"),
        ("pr-6", "PRG-1090", "Ray Colston", "System Owner (SO)"),
        ("pr-7", "PRG-1090", "Ingrid Solberg", "Security Engineer (ISSE)"),
        ("pr-8", "PRG-1090", "Wes Duarte", "Cyber Resiliency Lead"),
        ("pr-9", "PRG-1041", "D. Okafor", "Lead Assessor (SCA)"),
        ("pr-10", "PRG-1041", "R. Calloway", "Authorizing Official (AO)"),
        ("pr-11", "PRG-2101", "Sarah Chen", "Program Manager"),
        ("pr-12", "PRG-2101", "Dan Whitfield", "System Owner (SO)"),
        ("pr-13", "PRG-2101", "Elena Vasquez", "Lead Assessor (SCA)"),
        ("pr-14", "PRG-2101", "Nadia Fournier", "ISSO"),
        ("pr-15", "PRG-2102", "Hana Lindqvist", "System Owner (SO)"),
        ("pr-16", "PRG-2102", "Ray Colston", "Lead Assessor (SCA)"),
        ("pr-17", "PRG-2201", "Marcus Ryde", "System Owner (SO)"),
        ("pr-18", "PRG-2201", "Elena Vasquez", "Lead Assessor (SCA)"),
    ];
    for (id, pid, uname, rname) in proles {
        tx.execute(
            "INSERT INTO program_roles (id, program_id, user_name, rmf_role, assigned_at) VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, pid, uname, rname, "2026-09-14"],
        )?;
    }

    // Seed baseline starter sections/controls/gates for the 8 secondary programs
    for (id, code, name, host, owner, c, i, a) in [
        ("PRG-1041", "ATLAS", "Atlas Payments Platform", "AWS GovCloud (IL5)", "Ray Colston", "High", "High", "Moderate"),
        ("PRG-1028", "NDW", "Northwind Data Warehouse", "AWS Commercial", "Marcus Ryde", "Moderate", "Moderate", "Low"),
        ("PRG-1013", "IDP", "Corporate Identity Provider", "Azure Enterprise", "Victor Amsel", "High", "High", "High"),
        ("PRG-1007", "FOM", "Field Operations Mobile", "AWS Commercial", "Priya Raghavan", "Low", "Low", "Low"),
        ("PRG-0994", "LBG", "Legacy Billing Gateway", "On-Premise Data Center", "Joel Barrantes", "Moderate", "High", "Moderate"),
        ("PRG-2101", "CUSA-X800", "Customer A · X800 Rail Integration", "Air Defense · Lug & Rail", "Sarah Chen", "High", "High", "Moderate"),
        ("PRG-2102", "CUSB-X800", "Customer B · X800 Palletized Integration", "Air Defense · Palletized", "Hana Lindqvist", "High", "High", "High"),
        ("PRG-2201", "CUSC-G25", "Customer C · G25 Battery Control Fielding", "Mission Systems · Vehicle", "Marcus Ryde", "Moderate", "Moderate", "Moderate"),
    ] {
        seed_program_starters(tx, id, code, name, host, owner, c, i, a)?;
    }

    // Upgrade secondary program control postures so Home & Portfolio show varied, authentic RMF readiness
    tx.execute("UPDATE controls SET implementation_status='Implemented', assessment_status='Satisfied' WHERE program_id IN ('PRG-1013','PRG-1028')", [])?;
    tx.execute("UPDATE controls SET implementation_status='Implemented', assessment_status='Satisfied' WHERE program_id IN ('PRG-1041','PRG-2101') AND code != 'SI-2'", [])?;
    tx.execute("UPDATE controls SET implementation_status='Partially implemented', assessment_status='Partially satisfied' WHERE program_id='PRG-1041' AND code='SI-2'", [])?;
    tx.execute("UPDATE controls SET implementation_status='Implemented', assessment_status='Satisfied' WHERE program_id IN ('PRG-2102','PRG-2201') AND code IN ('AC-2','AC-3','AU-2','CM-2','IA-2')", [])?;
    tx.execute("UPDATE controls SET implementation_status='Partially implemented', assessment_status='Other than satisfied' WHERE program_id='PRG-0994' AND code IN ('RA-5','SI-2','CM-2')", [])?;
    tx.execute("UPDATE controls SET implementation_status='Implemented', assessment_status='Satisfied' WHERE program_id='PRG-0994' AND code IN ('AC-2','AC-3','AU-2')", [])?;
    // Advance earlier gates for Authorized/Active programs so timeline spreads cleanly across 2026-2027
    tx.execute("UPDATE lifecycle_gates SET status='Approved', decided_by='R. Calloway', decided_at='2026-09-18', decision_type='Approved' WHERE program_id IN ('PRG-1041','PRG-1013','PRG-1028') AND seq <= 7", [])?;
    tx.execute("UPDATE lifecycle_gates SET due_date='2027-01-12', status='In review' WHERE program_id='PRG-2101' AND code='ATO'", [])?;
    tx.execute("UPDATE lifecycle_gates SET status='Approved', decided_by='R. Calloway', decided_at='2026-08-20', decision_type='Approved' WHERE program_id='PRG-2101' AND seq <= 6", [])?;
    tx.execute("UPDATE lifecycle_gates SET due_date='2027-02-04' WHERE program_id='PRG-2102' AND code='TRR'", [])?;
    tx.execute("UPDATE lifecycle_gates SET status='Approved', decided_by='R. Calloway', decided_at='2026-09-01', decision_type='Approved' WHERE program_id='PRG-2102' AND seq <= 4", [])?;
    tx.execute("UPDATE lifecycle_gates SET due_date='2027-02-22' WHERE program_id='PRG-2201' AND code='IOC'", [])?;
    tx.execute("UPDATE lifecycle_gates SET status='Approved', decided_by='R. Calloway', decided_at='2026-10-05', decision_type='Approved' WHERE program_id='PRG-2201' AND seq <= 7", [])?;

    // 3. Systems (6 WS-X90 Subsystems + Customer/Atlas Systems)
    let systems = [
        ("SYS-WSX90-01", "PRG-1090", "SUB-01", "Mission Computing", "Primary Avionics", "NIST SP 800-53 Rev 5 High + CNSSI 1253", "Ingrid Solberg", "Active", "Mission Computer (LRU-001), Secure Boot Controller (LRU-002), and Cryptographic Services Module (LRU-003)."),
        ("SYS-WSX90-02", "PRG-1090", "SUB-02", "Navigation & Timing", "Avionics", "NIST SP 800-53 Rev 5 High", "Amara Bell", "Active", "Navigation Processor (LRU-004), Timing Receiver (LRU-005), and Sensor Interface (LRU-006)."),
        ("SYS-WSX90-03", "PRG-1090", "SUB-03", "Communications", "Cross-Domain / Comms", "NIST SP 800-53 Rev 5 High", "Wes Duarte", "Active", "Protected Network Gateway (LRU-007), Tactical Data Radio (LRU-008), and Ethernet Switch (LRU-009)."),
        ("SYS-WSX90-04", "PRG-1090", "SUB-04", "Payload Interface", "Payload", "NIST SP 800-53 Rev 5 High", "Sarah Chen", "Active", "Payload Interface Controller (LRU-010), Safety Interlock (LRU-011), and Telemetry Unit (LRU-012)."),
        ("SYS-WSX90-05", "PRG-1090", "SUB-05", "Platform Management", "Infrastructure", "NIST SP 800-53 Rev 5 High", "Priya Raghavan", "Active", "Platform Mgmt Controller (LRU-013), Maintenance Gateway (LRU-014), Secure Storage (LRU-015), Update Controller (LRU-016)."),
        ("SYS-WSX90-06", "PRG-1090", "SUB-06", "Ground Support", "Ground Support", "NIST SP 800-53 Rev 5 High", "Joel Barrantes", "Active", "Provisioning Workstation (LRU-017), Security Log Collector (LRU-018), Maintenance Laptop (LRU-019), Config Repo (LRU-020)."),
        ("SYS-ATLAS", "PRG-1041", "atlas-prod", "Atlas Production Enclave", "Major Application", "AWS GovCloud IL5 High", "Ray Colston", "Active", "Mission logistics & payment APIs deployed on hardened RHEL 9.4 nodes in GovCloud IL5."),
        ("SYS-IDP", "PRG-1013", "idp-core", "Enterprise Identity Core", "General Support System", "FedRAMP / DoD High Common Controls", "Victor Amsel", "Authorized", "Provides SSO, MFA, account provisioning, and PKI certificates across enterprise boundaries."),
        ("SYS-NDW", "PRG-1028", "ndw-analytics", "Northwind Analytics Store", "General Support System", "NIST SP 800-53 Rev 5 Moderate", "Marcus Ryde", "Authorized", "Telemetry analytics data warehouse running on AWS Commercial."),
        ("SYS-CUSA-X800", "PRG-2101", "X800-A-CUSA", "X800 Config A (Lug & Rail)", "Weapon Variant", "High + OVL-CUSA-SSRD", "Sarah Chen", "Active", "Config A variant replacing SE-MDL with CS-CWM Customer Waveform Module."),
        ("SYS-CUSA-R210", "PRG-2101", "R210-STD-CUSA", "R210 Launcher Electronics", "Launcher Subsystem", "NIST SP 800-53 Rev 5 High", "Dan Whitfield", "Active", "Rail launch power, umbilical controller, and BIT diagnostics."),
        ("SYS-CUSB-X800", "PRG-2102", "X800-C-CUSB", "X800 Config C (Palletized)", "Weapon Variant", "NIST SP 800-53 Rev 5 High", "Hana Lindqvist", "Active", "Palletized air-drop config integrating LC-PDU and PS-RSR Range Safety Receiver."),
        ("SYS-CUSC-G25", "PRG-2201", "G25-VEH-CUSC", "G25 Vehicle Launch Control", "Control Station", "NIST SP 800-53 Rev 5 Moderate", "Marcus Ryde", "Active", "Vehicle-mounted shelter adding CN-SAT Satellite Backhaul Terminal."),
    ];
    for (id, pid, code, name, kind, base, owner, st, desc) in systems {
        tx.execute(
            "INSERT INTO systems (id, program_id, code, name, kind, baseline_name, owner, status, description, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, pid, code, name, kind, base, owner, st, desc, "2026-09-14T10:00:00Z"],
        )?;
    }

    // 4. WS-X90 Controls: 24 Core Controls (preserving PRG-1090-ctl-24 = SI-2) + 14 Resiliency + 8 Inherited IDP controls
    let controls = [
        ("AC-2", "Account Management", "Access Control", "Implemented", "Satisfied", "Inherited", "Priya Raghavan", "Provisioning, role changes, and 35-day inactivity disablement inherited from PRG-1013 idp-core (IDP-CAP-ACCOUNTS) and enforced locally via LRU-013.", "AC-02_ODP[01]=24 hours; AC-02_ODP[02]=35 days"),
        ("AC-2(7)", "Privileged User Accounts", "Access Control", "Implemented", "Satisfied", "System-specific", "Joel Barrantes", "Privileged roles are bound to mission-specific RBAC groups enforced by Platform Management Controller (LRU-013).", "Quarterly review"),
        ("AC-3", "Access Enforcement", "Access Control", "Implemented", "Satisfied", "System-specific", "Ingrid Solberg", "Mandatory role-based access enforcement rejects unauthorized bus or maintenance commands and logs every denial.", "RBAC + Kernel SELinux enforcing"),
        ("AC-6", "Least Privilege", "Access Control", "Implemented", "Satisfied", "System-specific", "Ingrid Solberg", "Service and operator roles isolate cryptographic, flight software, and diagnostic privileges.", ""),
        ("AC-11", "Device Lock", "Access Control", "Partially implemented", "Partially satisfied", "System-specific", "Priya Raghavan", "Maintenance terminals lock after inactivity; ODP[02] timeout on LRU-014 pending update from 30m to 15m.", "AC-11_ODP[02]=15 minutes"),
        ("AC-17", "Remote Access", "Access Control", "Implemented", "Satisfied", "System-specific", "Joel Barrantes", "Remote maintenance passes exclusively via Maintenance Access Gateway (LRU-014) with hardware token MFA.", ""),
        ("AT-2", "Literacy Training and Awareness", "Awareness & Training", "Implemented", "Satisfied", "Inherited", "Joel Barrantes", "Enterprise Cyber Awareness completion tracked prior to CAC/network provisioning.", "Annual"),
        ("AU-2", "Event Logging", "Audit & Accountability", "Implemented", "Satisfied", "System-specific", "Victor Amsel", "Security-relevant events across all 20 LRUs stream to Security Log Collector (LRU-018).", ""),
        ("AU-6", "Audit Record Review, Analysis, and Reporting", "Audit & Accountability", "Partially implemented", "Partially satisfied", "System-specific", "Joel Barrantes", "Weekly automated correlation plus quarterly manual review; egress denial record metadata (FND-019) under update.", "Weekly"),
        ("AU-9", "Protection of Audit Information", "Audit & Accountability", "Implemented", "Satisfied", "System-specific", "Victor Amsel", "Audit store enforces append-only WORM storage keys held by independent ISSM hardware tokens.", ""),
        ("CA-2", "Control Assessments", "Assessment & Authorization", "Implemented", "Satisfied", "System-specific", "D. Okafor", "Independent NAVWAR SCA assessment completed Increment 1 (ASM-2026-001); Increment 2 active.", ""),
        ("CA-5", "Plan of Action and Milestones", "Assessment & Authorization", "Implemented", "Satisfied", "System-specific", "Ray Colston", "Open operational issues and assessment deficiencies tracked in POA&M with 30-day ISSM reviews.", "Monthly review"),
        ("CM-2", "Baseline Configuration", "Configuration Management", "Implemented", "Satisfied", "System-specific", "Ingrid Solberg", "Block 1 & Block 1.1 signed CycloneDX SBOM and hardware manifests maintained across 20 LRUs.", ""),
        ("CM-6", "Configuration Settings", "Configuration Management", "Partially implemented", "Other than satisfied", "System-specific", "Ingrid Solberg", "DISA RHEL 9 STIG hardening applied; CAT II exceptions tracked for tactical telemetry.", "STIG V2R1"),
        ("CM-7", "Least Functionality", "Configuration Management", "Implemented", "Satisfied", "System-specific", "Ingrid Solberg", "Unused ports, protocols, and compilers stripped from mission flight images.", ""),
        ("CP-4", "Contingency Plan Testing", "Contingency Planning", "Partially implemented", "Not assessed", "System-specific", "Amara Bell", "Whole-article failover drill queued ahead of Milestone C.", ""),
        ("IA-2", "Identification and Authentication (Organizational Users)", "Identification & Authentication", "Implemented", "Satisfied", "Inherited", "Priya Raghavan", "Phishing-resistant PIV/CAC hardware authentication inherited from PRG-1013 idp-core (IDP-CAP-MFA).", ""),
        ("IA-2(2)", "Multifactor Authentication to Non-Privileged Accounts", "Identification & Authentication", "Partially implemented", "Other than satisfied", "System-specific", "Priya Raghavan", "Flightline Maintenance Laptop (LRU-019) password-only logon flagged as FND-031.", ""),
        ("IA-5", "Authenticator Management", "Identification & Authentication", "Implemented", "Satisfied", "Inherited", "Victor Amsel", "Service X.509 device certificates issued via PRG-1013 IDP-CAP-PKI with 180-day automated rotation.", ""),
        ("RA-5", "Vulnerability Monitoring and Scanning", "Risk Assessment", "Partially implemented", "Other than satisfied", "System-specific", "Joel Barrantes", "Monthly ACAS scans execute; CVE-2024-6387 OpenSSH 9.6p1 open on LRU-001 pending CMP-X800-MC v2 adoption.", "Monthly scan; High <= 30 days"),
        ("SA-10", "Developer Configuration Management", "System & Services Acquisition", "Implemented", "Satisfied", "System-specific", "Wes Duarte", "Signed Git commits and reproducible CI attestation enforced across all builds.", ""),
        ("SC-7", "Boundary Protection", "System & Communications Protection", "Implemented", "Satisfied", "System-specific", "Joel Barrantes", "Protected Network Gateway (LRU-007) enforces default-deny egress across domains.", ""),
        ("SC-12", "Cryptographic Key Establishment and Management", "System & Communications Protection", "Implemented", "Satisfied", "System-specific", "Wes Duarte", "NSA Type 1 / FIPS 140-3 Level 3 key management enforced across mission bus.", ""),
        ("SI-2", "Flaw Remediation", "System & Information Integrity", "Partially implemented", "Not assessed", "System-specific", "Ingrid Solberg", "Security patches vetted within 14 days on test rig; OpenSSH 9.8p1 patch for CVE-2024-6387 staged on Mission Computer.", "SI-02_ODP=30 days (High)"),
        // 14 WS-X90 Cyber Resiliency Controls (OVL-WSX90-RESILIENCY)
        ("SA-24", "Design for Cyber Resiliency", "System & Services Acquisition", "Implemented", "Satisfied", "System-specific", "Ingrid Solberg", "WS-X90 architecture implements SP 800-160 v2r1 segmentation, heterogeneity, and verified failover goals.", "OVL-WSX90-RESILIENCY"),
        ("AC-4(21)", "Physical / Logical Separation of Information Flows", "Access Control", "Implemented", "Satisfied", "System-specific", "Wes Duarte", "Dedicated bus lanes isolate flight safety interlocks from payload telemetry.", ""),
        ("CP-11", "Alternate Communications Protocols", "Contingency Planning", "Implemented", "Satisfied", "System-specific", "Wes Duarte", "Tactical Data Radio (TDR-FW 8.3.0) falls back to anti-jam waveform under RF contested conditions.", ""),
        ("CP-12", "Safe Mode", "Contingency Planning", "Partially implemented", "Partially satisfied", "System-specific", "Ingrid Solberg", "Three firmware domains require safe-mode interlock verification under Block 1.1.", ""),
        ("CP-13", "Alternative Security Mechanisms", "Contingency Planning", "Implemented", "Satisfied", "System-specific", "Amara Bell", "Secondary offline key cache maintains command authentication during WAN disconnect.", ""),
        ("SC-7(22)", "Separate Subnets for Connecting to Different Security Domains", "System & Communications Protection", "Implemented", "Satisfied", "System-specific", "Wes Duarte", "Protected Network Gateway (PNG-FW 6.1.1) enforces VLAN/subnet isolation per domain.", ""),
        ("SC-29", "Heterogeneity", "System & Communications Protection", "Implemented", "Satisfied", "System-specific", "Ingrid Solberg", "Mission Computer (LRU-001) and Payload Controller (LRU-010) use distinct RTOS/kernel builds.", ""),
        ("SC-29(1)", "Virtualization Techniques", "System & Communications Protection", "Implemented", "Satisfied", "System-specific", "Ingrid Solberg", "Type-1 separation kernel isolates flight-critical partitions on MC-FW 4.3.0.", ""),
        ("SC-34", "Non-Modifiable Executable Programs", "System & Communications Protection", "Implemented", "Satisfied", "System-specific", "Ingrid Solberg", "Secure Boot Controller (SBC-FW 2.1.0) executes measured ROM boot of every partition.", ""),
        ("SC-36", "Distributed Processing and Storage", "System & Communications Protection", "Implemented", "Satisfied", "System-specific", "Priya Raghavan", "Secure Storage Module (SSM-FW 1.5.0) replicates state across dual canisters.", ""),
        ("SC-36(1)", "Polling Techniques", "System & Communications Protection", "Partially implemented", "Not assessed", "System-specific", "Amara Bell", "Cross-partition health polling cadence under Block 1.1 verification.", ""),
        ("SI-4(13)", "Analyze Traffic and Event Patterns", "System & Information Integrity", "Partially implemented", "Partially satisfied", "System-specific", "Joel Barrantes", "Security Log Collector (SLC 4.3.0 rule set 3.6) baselines outbound traffic per mission phase; REQ-262 objectives a[01]/c[01] satisfied, b[01] partial.", ""),
        ("SI-14", "Non-Persistence", "System & Information Integrity", "Partially implemented", "Other than satisfied", "System-specific", "Joel Barrantes", "Maintenance Laptop (LRU-019) non-persistent image 2026.10 staged pending Milestone C flightline rollout.", ""),
        ("SI-14(1)", "Refresh from Trusted Sources", "System & Information Integrity", "Implemented", "Satisfied", "System-specific", "Ingrid Solberg", "Configuration Repository (CFG-REPO 2.9.0) signs and refreshes golden flightline images on reboot.", ""),
        // Key Findings-Linked Controls
        ("AU-3", "Content of Audit Records", "Audit & Accountability", "Partially implemented", "Partially satisfied", "System-specific", "Victor Amsel", "Egress denial records missing destination port & rule ID fields (FND-019).", ""),
        ("AU-10", "Non-Repudiation", "Audit & Accountability", "Partially implemented", "Other than satisfied", "System-specific", "Victor Amsel", "Payload arm/release signing key rotation chain verification gap flagged in FND-025.", ""),
        ("SC-7(14)", "Protect Against Unauthorized Physical Connections", "System & Communications Protection", "Partially implemented", "Other than satisfied", "System-specific", "Joel Barrantes", "Maintenance Access Gateway (LRU-014) service connector tamper seal fix open (FND-020).", ""),
        ("SC-24", "Fail in Known State", "System & Communications Protection", "Partially implemented", "Other than satisfied", "System-specific", "Ingrid Solberg", "In-partition integrity failures must force known safe state (FND-022).", ""),
    ];
    for (idx, (code, title, _fam, imp, asmt, resp, owner, narr, param)) in controls.iter().enumerate() {
        let id = format!("PRG-1090-ctl-{:02}", idx + 1);
        let fam = canonical_control_family(code);
        tx.execute(
            "INSERT INTO controls (id, program_id, code, title, family, baseline_status, implementation_status, assessment_status, responsibility, owner, narrative, parameter_values, updated_at)
             VALUES (?1, 'PRG-1090', ?2, ?3, ?4, 'In baseline', ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![id, code, title, fam, imp, asmt, resp, owner, narr, param, ts],
        )?;
    }

    // 5. Requirements (WS-X90 + Atlas + Customer A/B/C)
    let reqs = [
        ("req-001", "PRG-1090", "REQ-001", "Provisioning & Account Lifecycle", "The Platform Management Controller (LRU-013) shall enforce dual-approval account creation, 35-day inactivity disablement, and full lifecycle logging.", "SUB-05 Platform Management", r#"["AC-2","AC-2(7)"]"#, "Priya Raghavan", "Approved"),
        ("req-002", "PRG-1090", "REQ-008", "Session Inactivity Lock", "Interactive maintenance sessions on LRU-013 and LRU-014 shall lock automatically after 15 minutes of inactivity.", "SUB-05 Platform Management", r#"["AC-11","AC-17"]"#, "Priya Raghavan", "Approved"),
        ("req-003", "PRG-1090", "REQ-014", "Role-Based Command Authorization", "Mission Computer software services shall validate caller RBAC token claims prior to executing any state-changing command.", "SUB-01 Mission Computing", r#"["AC-3","AC-6"]"#, "Ingrid Solberg", "Approved"),
        ("req-004", "PRG-1090", "REQ-029", "Centralized WORM Audit Offload", "All 20 LRUs shall stream RFC-5424 security events over mutual TLS to the Security Log Collector (LRU-018).", "SUB-06 Ground Support", r#"["AU-2","AU-6","AU-9"]"#, "Victor Amsel", "Approved"),
        ("req-005", "PRG-1090", "REQ-041", "Signed Baseline & Port Lock", "Production flight images shall contain only approved ports and cryptographically signed binary manifests.", "SUB-01 Mission Computing", r#"["CM-2","CM-6","CM-7"]"#, "Ingrid Solberg", "Approved"),
        ("req-006", "PRG-1090", "REQ-052", "Hardware Multifactor Maintenance Access", "Local and flightline maintenance interfaces shall require hardware PIV/CAC authentication prior to diagnostic access.", "SUB-06 Ground Support", r#"["IA-2","IA-2(2)","IA-5"]"#, "Priya Raghavan", "In review"),
        ("req-007", "PRG-1090", "REQ-064", "Timely Flaw Remediation & Vulnerability Scanning", "High-severity CVEs identified by ACAS or vendor advisories shall be patched or mitigated within 30 calendar days.", "SUB-01 Mission Computing", r#"["SI-2","RA-5"]"#, "Ingrid Solberg", "Approved"),
        ("req-008", "PRG-1090", "REQ-078", "Boundary Default-Deny & Key Isolation", "External interfaces shall traverse LRU-007 boundary firewall and encrypt data in transit using FIPS 140-3 modules.", "SUB-03 Communications", r#"["SC-7","SC-12","SC-7(22)"]"#, "Wes Duarte", "Approved"),
        ("req-009", "PRG-1090", "REQ-091", "Contingency Failover & Safe State", "In-partition integrity failures shall force a known safe state and recover mission telemetry within 120 seconds.", "SUB-01 Mission Computing", r#"["CP-4","CP-12","SC-24"]"#, "Amara Bell", "Approved"),
        ("req-010", "PRG-1090", "REQ-262", "Outbound Traffic Profiling by Mission Phase", "Security Log Collector (LRU-018) shall profile outbound traffic per mission phase and alert on deviations from baseline.", "SUB-06 Ground Support", r#"["SI-4(13)"]"#, "Joel Barrantes", "In review"),
        ("req-011", "PRG-1041", "REQ-0042", "Verified Boot Chain of Trust", "All Atlas compute nodes shall verify signed UEFI boot chain and hardware rollback fuses prior to key unsealing.", "atlas-prod", r#"["CM-2","SI-2"]"#, "Ray Colston", "Approved"),
        ("req-012", "PRG-2101", "CUSA-SSRD-3.1.1", "Rail Integration Waveform Isolation", "Customer Waveform Module (CS-CWM) shall enforce physical and logical separation from flight-safety bus traffic.", "X800-A-CUSA", r#"["AC-3","SC-7"]"#, "Sarah Chen", "Approved"),
        ("req-013", "PRG-2102", "CUSB-SRS-4.2.1", "Pallet Power & Range Safety Interlock", "Pallet Power Distribution Unit (LC-PDU) and Range Safety Receiver (PS-RSR) shall authenticate arming frames.", "X800-C-CUSB", r#"["IA-2","SC-7"]"#, "Hana Lindqvist", "Approved"),
        ("req-014", "PRG-2201", "CUSC-SSS-5.1.1", "Vehicle Shelter SATCOM Audit Synchronization", "G25 shelter and CN-SAT backhaul terminal shall synchronize immutable audit logs across tactical links.", "G25-VEH-CUSC", r#"["AU-2","CM-2"]"#, "Marcus Ryde", "Approved"),
    ];
    for (id, pid, code, title, stmt, alloc, ctls, owner, st) in reqs {
        tx.execute(
            "INSERT INTO requirements (id, program_id, code, title, statement, allocated_to, control_codes, owner, status, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, pid, code, title, stmt, alloc, ctls, owner, st, "2026-09-20T12:00:00Z"],
        )?;
    }

    // 6. Real sample files + Evidence artifacts
    let sample_txt = b"Mission Computer LRU-001 OpenSSH 9.8p1 staging test report\nAll regression checks passed on hardware rig #2.\n";
    tx.execute(
        "INSERT INTO files (id, name, mime, size, kind, entity_type, entity_id, uploaded_by, uploaded_at, data)
         VALUES ('file-seed-1', 'openssh-9.8p1-staging-verification.txt', 'text/plain', ?1, 'evidence', 'evidence', 'ev-001', 'Ingrid Solberg', '2026-11-15T14:20:00Z', ?2)",
        params![sample_txt.len() as i64, sample_txt.as_slice()],
    )?;

    let evidence = [
        ("ev-001", "PRG-1090", "EV-101", "OpenSSH 9.8p1 Patch Staging Verification Log", "Test report", "REQ-064", "SI-2", "Ingrid Solberg", "Pending review", Some("file-seed-1"), "openssh-9.8p1-staging-verification.txt", "2026-11-15", "2027-05-15", "", None, None),
        ("ev-002", "PRG-1090", "EV-102", "IDP-CORE + LRU-013 Privileged Account Export", "Configuration export", "REQ-001", "AC-2", "Priya Raghavan", "Accepted", None, "lru013-rbac-export-nov2026.json", "2026-11-04", "2027-02-04", "Verified dual approval and 35-day lock.", Some("Nadia Fournier"), Some("2026-11-06")),
        ("ev-003", "PRG-1090", "EV-103", "Mission Computer RBAC & Separation Kernel Proof", "Test report", "REQ-014", "SC-29(1)", "Ingrid Solberg", "Accepted", None, "mc-fw430-separation-kernel.pdf", "2026-10-28", "2027-10-28", "All 42 unauthorized cross-partition tests denied.", Some("D. Okafor"), Some("2026-11-02")),
        ("ev-004", "PRG-1090", "EV-104", "Firewall Rule Set Export — LRU-007 (PNG-FW 6.1.1)", "Configuration export", "REQ-078", "SC-7", "Wes Duarte", "Needs revision", None, "lru007-firewall-rules.xml", "2026-11-10", "2027-05-10", "Missing LRU-013 management VLAN ingress ruleset in export.", Some("Nadia Fournier"), Some("2026-11-14")),
        ("ev-005", "PRG-1090", "EV-105", "ACAS Enclave Scan Report (November 2026)", "Scan result", "REQ-064", "RA-5", "Joel Barrantes", "Accepted", None, "wsx90-acas-2026-11.nessus", "2026-11-12", "2026-12-12", "CVE-2024-6387 OpenSSH 9.6p1 tracked on LRU-001.", Some("D. Okafor"), Some("2026-11-13")),
        ("ev-006", "PRG-1090", "EV-106", "RHEL 9 Flightline STIG Checklist (v2r1)", "Scan result", "REQ-041", "CM-6", "Ingrid Solberg", "Pending review", None, "wsx90-rhel9-stig-v2r1.ckl", "2026-11-16", "2027-02-16", "", None, None),
        ("ev-007", "PRG-1090", "EV-107", "Security Log Collector WORM Storage Attestation", "Design document", "REQ-029", "AU-9", "Victor Amsel", "Accepted", None, "lru018-worm-attestation.pdf", "2026-10-19", "2027-10-19", "WORM lock and HSM key custody verified.", Some("Nadia Fournier"), Some("2026-10-24")),
        ("ev-008", "PRG-1090", "EV-108", "SLC 4.3.0 Mission-Phase Traffic Baseline (REQ-262)", "Test report", "REQ-262", "SI-4(13)", "Joel Barrantes", "Pending review", None, "slc-rule36-phase-baseline.pdf", "2026-11-14", "2027-05-14", "", None, None),
        ("ev-009", "PRG-1041", "EV-401", "Atlas GovCloud Boot Chain Verification Log", "Test report", "REQ-0042", "CM-2", "Ray Colston", "Accepted", None, "atlas-boot-chain-attestation.json", "2026-10-01", "2027-10-01", "Verified PCR measurements.", Some("D. Okafor"), Some("2026-10-02")),
        ("ev-010", "PRG-2101", "EV-2101", "CS-CWM Rail Separation Bus Oscilloscope Trace", "Test report", "CUSA-SSRD-3.1.1", "SC-7", "Sarah Chen", "Accepted", None, "cusa-x800-bus-isolation.pdf", "2026-11-08", "2027-11-08", "Verified electrical & logical bus isolation.", Some("Elena Vasquez"), Some("2026-11-10")),
    ];
    for (id, pid, code, title, kind, rq, ctl, owner, st, fid, fname, col, ren, rnote, rby, rat) in evidence {
        tx.execute(
            "INSERT INTO evidence (id, program_id, code, title, kind, requirement_code, control_code, owner, status, file_id, file_name, collected_at, renew_by, review_note, reviewed_by, reviewed_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16)",
            params![id, pid, code, title, kind, rq, ctl, owner, st, fid, fname, col, ren, rnote, rby, rat],
        )?;
    }

    // 7. Assessments
    let assessments = [
        ("asmt-1", "PRG-1090", "ASM-2026-002 · WS-X90 Expanded Control Set Assessment (Increment 2)", "SCA Assessment", "D. Okafor", "Active", "2026-09-14", "2026-12-04", "Evaluating expanded Block 1.1 & cyber resiliency controls ahead of Milestone C decision."),
        ("asmt-2", "PRG-1090", "ASM-2026-001 · WS-X90 Initial Authorization Security Assessment", "SCA Assessment", "D. Okafor", "Completed", "2026-08-03", "2026-08-21", "74 baseline controls assessed across 6 subsystems in support of Block 1 ATO with Conditions."),
        ("asmt-3", "PRG-1090", "WS-X90 Cooperative Vulnerability Identification (FY2027 CVI)", "Cyber T&E", "Wes Duarte", "Planned", "2027-01-11", "2027-02-05", "Planned Milestone C flightline adversarial evaluation on LRU-001 and LRU-014."),
        ("asmt-4", "PRG-1041", "TC-0034 · Atlas Mission API Adversarial Assessment", "Adversarial Assessment", "D. Okafor", "Completed", "2026-09-10", "2026-09-24", "Generated 120-day ATO condition findings on mission payment APIs."),
        ("asmt-5", "PRG-2101", "Customer A · X800 Rail Integration Delta Assessment", "Delta Assessment", "Elena Vasquez", "Completed", "2026-11-01", "2026-11-14", "Assessed OVL-CUSA-SSRD controls (+6 added) and CS-CWM bus boundary."),
    ];
    for (id, pid, title, kind, lead, st, ws, we, sum) in assessments {
        tx.execute(
            "INSERT INTO assessments (id, program_id, title, kind, lead_assessor, status, window_start, window_end, summary, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, pid, title, kind, lead, st, ws, we, sum, ts],
        )?;
    }

    // 8. Findings (Operational issues, SCA observations & CVE-2024-6387)
    let findings = [
        ("fnd-1", "PRG-1090", Some("asmt-1"), "CVE-2024-6387 OpenSSH 9.6p1 regreSSHion on Mission Computer (LRU-001)", "Vulnerability / SBOM", "High", "RA-5", "Mission Computer (LRU-001)", "Open", "Ingrid Solberg", "2026-12-10", "CycloneDX 1.5 SBOM & ACAS detected OpenSSH 9.6p1 (CVSS 8.1); resolved in CMP-X800-MC v2.0 (OpenSSH 9.8p1)."),
        ("fnd-2", "PRG-1090", Some("asmt-1"), "FND-031 · Flightline Maintenance Laptop uses password-only logon", "Assessment finding", "Critical", "IA-2(2)", "Maintenance Laptop (LRU-019)", "Open", "Priya Raghavan", "2026-12-10", "Offline flightline diagnostic session bypasses hardware token second factor."),
        ("fnd-3", "PRG-1090", Some("asmt-1"), "FND-025 · Payload arm/release records signed under rotated key without chain verification", "Assessment finding", "Critical", "AU-10", "Payload Interface Controller (LRU-010)", "Open", "Victor Amsel", "2026-12-15", "Key rotation boundary verification requires dual-signed manifest archive on LRU-018."),
        ("fnd-4", "PRG-1090", Some("asmt-1"), "FND-022 · In-partition integrity failures fail to force known safe state", "Assessment finding", "High", "SC-24", "Mission Computer (LRU-001)", "In remediation", "Ingrid Solberg", "2026-12-20", "Partition health monitor logs fault instead of tripping hardware safe-mode bus."),
        ("fnd-5", "PRG-1090", Some("asmt-1"), "FND-020 · Unsealed service connector on Maintenance Access Gateway", "Operational issue", "High", "SC-7(14)", "Maintenance Access Gateway (LRU-014)", "Open", "Joel Barrantes", "2026-12-22", "Physical chassis service port requires serialized tamper-evident interlock."),
        ("fnd-6", "PRG-1090", Some("asmt-1"), "FND-019 · Egress denial audit records omit destination port and rule ID", "Assessment finding", "Moderate", "AU-3", "Protected Network Gateway (LRU-007)", "Open", "Wes Duarte", "2027-01-10", "PNG-FW 6.1.1 audit schema omits rule identifier required by AU-3."),
        ("fnd-7", "PRG-1090", None, "Session lock timeout set to 30m instead of 15m ODP", "Assessment finding", "Moderate", "AC-11", "Platform Management Controller (LRU-013)", "Open", "Priya Raghavan", "2027-01-10", "PAM/tmux lock-after-time currently 1800s; STIG V-258042 remediation scheduled in build 4.3."),
        ("fnd-8", "PRG-1041", Some("asmt-4"), "Atlas mission API token replay window exceeds 120-day ATO condition SLA", "Assessment finding", "High", "SI-2", "Atlas Mission API", "Open", "Ray Colston", "2027-01-15", "Tighten JWT jti cache TTL under 120-day ATO condition."),
        ("fnd-9", "PRG-2101", Some("asmt-5"), "OBS-113 · CS-CWM telemetry schema validation missing on cold start", "SCA Observation", "Low", "CM-2", "Customer Waveform Module (CS-CWM)", "Open", "Sarah Chen", "2027-01-05", "Minor schema field check deferred to CUSA post-ATO maintenance release."),
    ];
    for (id, pid, aid, title, kind, sev, ctl, asset, st, owner, due, desc) in findings {
        tx.execute(
            "INSERT INTO findings (id, program_id, assessment_id, title, kind, severity, control_code, asset, status, owner, due_date, description, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![id, pid, aid, title, kind, sev, ctl, asset, st, owner, due, desc, "2026-11-12T09:00:00Z"],
        )?;
    }

    // 9. DISA RHEL 9 STIG Rules (keeping stig-3 & V-258042 + baseline DISA rules)
    let stig = [
        ("stig-1", "SV-257824r958390_rule", "V-257824", "CAT I", "RHEL 9 must implement NIST FIPS 140-3 validated cryptography", "SC-12", "Not a Finding", "fips-mode-setup --check returns FIPS mode enabled across LRU-001.", "Verified on MC-FW 4.2.1."),
        ("stig-2", "SV-257984r991589_rule", "V-257984", "CAT II", "RHEL 9 must not permit SSH GSSAPI authentication without explicit mission requirement", "AC-17", "Not a Finding", "GSSAPIAuthentication no confirmed in /etc/ssh/sshd_config.", ""),
        ("stig-3", "SV-258042r958420_rule", "V-258042", "CAT II", "RHEL 9 must enforce a 15-minute session lock across graphical and TTY maintenance terminals", "AC-11", "Open", "tmux lock-after-time currently 1800 seconds on LRU-014 image.", "Scheduled fix in Block 1.1 build."),
        ("stig-4", "SV-257777r958450_rule", "V-257777", "CAT I", "RHEL 9 vendor-supported security patches (CVE-2024-6387) must be installed within 30 days", "SI-2", "Open", "OpenSSH 9.6p1 affected by CVE-2024-6387 on LRU-001.", "OpenSSH 9.8p1 staged via CMP-X800-MC v2.0."),
        ("stig-5", "SV-258201r958488_rule", "V-258201", "CAT II", "RHEL 9 must lock accounts for 15 minutes after 3 consecutive invalid logon attempts (faillock)", "IA-2(2)", "Open", "LRU-019 flightline console password policy permits 5 retries without token check.", "Linked to FND-031."),
        ("stig-6", "SV-258011r958502_rule", "V-258011", "CAT II", "RHEL 9 auditd service must be active and configured on all mission nodes", "AU-2", "Not a Finding", "systemctl is-active auditd returns active.", ""),
        ("stig-7", "SV-258145r958540_rule", "V-258145", "CAT II", "RHEL 9 must offload audit records to centralized repository (LRU-018) in real time", "AU-9", "Not a Finding", "audisp-remote streaming to 10.42.4.18:6514 over TLS.", ""),
        ("stig-8", "SV-258089r958601_rule", "V-258089", "CAT III", "RHEL 9 must display the DoD Standard Mandatory Notice and Consent Banner prior to logon", "AC-8", "Not a Finding", "/etc/issue matches DoD consent banner verbatim.", ""),
    ];
    for (id, rid, vid, sev, title, ctl, st, fd, cm) in stig {
        tx.execute(
            "INSERT INTO stig_rules (id, program_id, system_id, rule_id, vuln_id, severity, title, control_code, status, finding_details, comments, updated_at)
             VALUES (?1, 'PRG-1090', 'SYS-WSX90-01', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, rid, vid, sev, title, ctl, st, fd, cm, ts],
        )?;
    }

    // 10. POA&M Items & Risks (aligned with portfolio scenario)
    let poams = [
        ("poam-1", "PRG-1090", "POAM-001", "Adopt Mission Computer v2 (OpenSSH 9.8p1) to close CVE-2024-6387", "SI-2", Some("fnd-1"), "High", "In progress", "Ingrid Solberg", "2026-12-10", "1. Set LoginGraceTime 0 interim config (Done)\n2. Adopt CMP-X800-MC v2.0 OpenSSH 9.8p1 (Pending)\n3. Re-scan LRU-001 via ACAS (Due Dec 10)", "40 hrs SSE / Rig #2"),
        ("poam-2", "PRG-1090", "POAM-002", "Enforce hardware token MFA across flightline Maintenance Laptop (LRU-019)", "IA-2(2)", Some("fnd-2"), "Critical", "Open", "Priya Raghavan", "2026-12-10", "1. Stage MLT non-persistent 2026.10 image\n2. Enable PIV smartcard PAM stack", "ISSO + Ground Support"),
        ("poam-3", "PRG-1090", "POAM-003", "Install tamper seal & interlock on MAG (LRU-014) service connector", "SC-7(14)", Some("fnd-5"), "High", "In progress", "Joel Barrantes", "2026-12-22", "1. Retrofit serialized chassis cover\n2. Verify physical tamper switch telemetry", "16 hrs Platform Hardware"),
        ("poam-4", "PRG-1090", "POAM-004", "Enforce safe-mode bus shutdown on partition integrity failure", "SC-24", Some("fnd-4"), "High", "Planned", "Ingrid Solberg", "2026-12-20", "1. Update MC-FW 4.3.0 health monitor\n2. Hardware-in-the-loop fault injection test", "32 hrs Firmware"),
        ("poam-5", "PRG-1041", "POAM-0071", "Remediate Atlas mission API replay window (120-day ATO condition)", "SI-2", Some("fnd-8"), "High", "In progress", "Ray Colston", "2027-01-15", "1. Deploy Redis jti cache TTL check\n2. Submit SCA verification artifact", "24 hrs Platform Eng"),
    ];
    for (id, pid, code, title, ctl, fid, sev, st, owner, due, ms, res) in poams {
        tx.execute(
            "INSERT INTO poam_items (id, program_id, code, title, control_code, finding_id, severity, status, owner, due_date, milestones, resources, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![id, pid, code, title, ctl, fid, sev, st, owner, due, ms, res, "2026-11-12T10:00:00Z"],
        )?;
    }

    let risks = [
        ("risk-1", "PRG-1090", "OpenSSH 9.6p1 regreSSHion vulnerability (CVE-2024-6387) exposes Mission Computer", "High", "Low", "High", "Open", "Ingrid Solberg", "SI-2", Some("fnd-1"), Some("poam-1"), "2026-12-10", None, "Mitigated temporarily via LoginGraceTime=0 and VLAN ACL; closed by CMP-X800-MC v2.0 adoption."),
        ("risk-2", "PRG-1090", "A password on its own reaches WS-X90 at the flightline (LRU-019)", "Critical", "Medium", "Critical", "Pending AO", "Priya Raghavan", "IA-2(2)", Some("fnd-2"), Some("poam-2"), "2026-12-10", Some("Requested"), "Requires physical aircraft access badge + two-person rule until non-persistent CAC image deploys."),
        ("risk-3", "PRG-1090", "A partition that has failed its own integrity check keeps flying the mission", "High", "Low", "High", "Open", "Ingrid Solberg", "SC-24", Some("fnd-4"), Some("poam-4"), "2026-12-20", None, "Tracked under Milestone C Block 1.1 partition fault-isolation update."),
        ("risk-4", "PRG-1090", "Payload arm and release records become unverifiable as signing keys rotate", "Critical", "Low", "Critical", "Open", "Victor Amsel", "AU-10", Some("fnd-3"), None, "2026-12-15", None, "Updating key rollover chain manifest exported to LRU-018 WORM audit log."),
        ("risk-5", "PRG-1090", "Unsealed service connector leaves a physical route into the maintenance path", "High", "Low", "High", "Mitigated", "Joel Barrantes", "SC-7(14)", Some("fnd-5"), Some("poam-3"), "2026-12-22", None, "Chassis interlock & tamper seal scheduled ahead of Milestone C."),
        ("risk-6", "PRG-1041", "RSK-0014 · Mission API token replay window exceeds GovCloud IL5 threshold", "High", "Low", "High", "Open", "Ray Colston", "SI-2", Some("fnd-8"), Some("poam-5"), "2027-01-15", Some("Condition of ATO"), "Bound by 120-day ATO condition expiring Jan 2027."),
    ];
    for (id, pid, title, sev, lik, imp, st, owner, ctl, fid, pmid, due, ao, rat) in risks {
        tx.execute(
            "INSERT INTO risks (id, program_id, title, severity, likelihood, impact, status, owner, control_code, finding_id, poam_id, due_date, ao_decision, rationale, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
            params![id, pid, title, sev, lik, imp, st, owner, ctl, fid, pmid, due, ao, rat, "2026-11-13T11:00:00Z"],
        )?;
    }

    // 11. Complete 15-Gate WS-X90 Acquisition & RMF Lifecycle (Milestone C In review Dec 10, 2026)
    let wsx_gates = [
        (1, "ASR", "Alternative Systems Review", "MSA", "Approved", "Ray Colston", "2025-03-12", Some("R. Calloway"), Some("2025-03-12"), Some("Approved"), ""),
        (2, "MSA", "Milestone A Decision", "MSA", "Approved", "Ray Colston", "2025-04-24", Some("R. Calloway"), Some("2025-04-24"), Some("Approved"), ""),
        (3, "CAT", "Categorize the System (SP 800-160 SR.1)", "MSA", "Approved", "Priya Raghavan", "2025-05-08", Some("R. Calloway"), Some("2025-05-08"), Some("Approved"), ""),
        (4, "SRR", "System Requirements Review", "TMRR", "Approved", "Ray Colston", "2025-06-19", Some("R. Calloway"), Some("2025-06-19"), Some("Approved"), ""),
        (5, "SEL", "Select Security Controls", "TMRR", "Approved", "Priya Raghavan", "2025-07-17", Some("Joel Barrantes"), Some("2025-07-17"), Some("Approved"), ""),
        (6, "PDR", "Preliminary Design Review", "TMRR", "Approved", "Ingrid Solberg", "2025-09-11", Some("R. Calloway"), Some("2025-09-11"), Some("Approved"), ""),
        (7, "MSB", "Milestone B Decision", "TMRR", "Approved", "Ray Colston", "2025-10-23", Some("R. Calloway"), Some("2025-10-23"), Some("Approved"), ""),
        (8, "CDR", "Critical Design Review", "EMD", "Approved", "Ingrid Solberg", "2026-01-29", Some("R. Calloway"), Some("2026-01-29"), Some("Approved"), ""),
        (9, "TRR", "Test Readiness Review", "EMD", "Approved", "D. Okafor", "2026-04-09", Some("D. Okafor"), Some("2026-04-09"), Some("Approved"), ""),
        (10, "SVR", "System Verification Review", "EMD", "Approved", "Amara Bell", "2026-06-25", Some("D. Okafor"), Some("2026-06-25"), Some("Approved"), ""),
        (11, "SAR", "Final Assessment & SAR Sign-off", "EMD", "Approved", "D. Okafor", "2026-08-28", Some("D. Okafor"), Some("2026-08-28"), Some("Approved"), ""),
        (12, "ATO", "Authority to Operate (ATO with Conditions)", "EMD", "Approved", "R. Calloway", "2026-09-18", Some("R. Calloway"), Some("2026-09-18"), Some("Approved with Conditions"), "Remediate Block 1.1 findings ahead of Milestone C."),
        (13, "MSC", "Milestone C Decision", "Production & Deployment", "In review", "Ray Colston", "2026-12-10", None, None, None, "Awaiting OpenSSH 9.8p1 (POAM-001) & Flightline MFA verification (POAM-002)."),
        (14, "IOC", "Initial Operational Capability", "Production & Deployment", "Planned", "Ray Colston", "2027-03-18", None, None, None, ""),
        (15, "AAR", "Annual Authorization Review", "O&S", "Planned", "Joel Barrantes", "2027-09-16", None, None, None, ""),
    ];
    for (seq, code, name, phase, st, owner, due, dby, dat, dtype, cond) in wsx_gates {
        let gid = format!("PRG-1090-gate-{}", code.to_lowercase());
        let criteria = serde_json::json!([
            { "label": format!("{code} cybersecurity exit criteria verified"), "done": st == "Approved" },
            { "label": "Control traceability and SCA evidence reviewed", "done": st == "Approved" }
        ])
        .to_string();
        tx.execute(
            "INSERT INTO lifecycle_gates (id, program_id, seq, code, name, phase, status, owner, due_date, decided_by, decided_at, decision_type, conditions, criteria_json)
             VALUES (?1, 'PRG-1090', ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![gid, seq, code, name, phase, st, owner, due, dby, dat, dtype, cond, criteria],
        )?;
    }

    // 12. WS-X90 SSP Sections & 3 Revisions (MAX(rev_number) == 3 preserved for tests.rs)
    let ssp_secs = [
        ("s1", "1 · System Identification & Mission Purpose", "WS-X90 Sentinel Mission System (PRG-1090) spans 6 subsystems and 20 LRUs from Mission Computing (SUB-01) through Ground Support (SUB-06). System Owner: Ray Colston; ISSM: Joel Barrantes; ISSO: Priya Raghavan.", "Reviewed"),
        ("s2", "2 · Security Categorization (FIPS 199 / CNSSI 1253)", "System Impact: Confidentiality HIGH · Integrity HIGH · Availability MODERATE.\n\nTailored with CNSSI 1253 Allocation, Mission Assurance, Deployed Platform, and WS-X90 Cyber Resiliency (560 controls).", "Approved"),
        ("s5", "5 · Authorization Boundary & Architecture", "Encompasses Mission Computer (LRU-001), Secure Boot (LRU-002), Protected Network Gateway (LRU-007), Maintenance Access Gateway (LRU-014), and Security Log Collector (LRU-018), inheriting 15 controls from PRG-1013 idp-core.", "Reviewed"),
        ("s8", "8 · Common Control Inheritance & Providers", "Hardware PIV/CAC MFA enforced via Enterprise Identity Provider (PRG-1013 idp-core / IDP-CAP-MFA) across ground support and maintenance interfaces.", "In progress"),
        ("s9", "9 · Continuous Monitoring (ConMon) Strategy", "Monthly ACAS and STIG scans plus 14 scheduled ConMon activities govern Block 1.1 ongoing authorization.", "In progress"),
        ("s11", "11 · Control Implementation Statements (All Baseline Controls)", "Aligned with NIST SP 800-160 Vol. 2 Rev. 1 goals: separation kernel (SC-29(1)), measured boot (SC-34), and traffic baselining (SI-4(13)).", "Draft"),
    ];
    for (skey, title, content, st) in ssp_secs {
        let id = format!("PRG-1090-ssp-{skey}");
        tx.execute(
            "INSERT INTO ssp_sections (id, program_id, section_key, title, content, status, updated_by, updated_at)
             VALUES (?1, 'PRG-1090', ?2, ?3, ?4, ?5, 'Priya Raghavan', '2026-11-16T15:00:00Z')",
            params![id, skey, title, content, st],
        )?;
    }
    let ssp_revs = [
        ("ssp-rev-1", 1, "Revision 1 · Initial Tailored Baseline", "Superseded", "Priya Raghavan", "Initial 546-control SRR/Milestone B baseline SSP.", "2025-10-20T10:00:00Z"),
        ("ssp-rev-2", 2, "Revision 2 · Authorized Block 1 SSP (ATO)", "Published", "R. Calloway", "560-control signed Block 1 SSP authorized Sep 18, 2026.", "2026-09-18T14:00:00Z"),
        ("ssp-rev-3", 3, "Revision 3 · Block 1.1 Working Draft (Milestone C)", "Draft", "Priya Raghavan", "Reflects MC-FW 4.3.0, OpenSSH 9.8p1, and Increment 2 control updates.", "2026-11-16T16:30:00Z"),
    ];
    for (id, num, title, st, by, sum, at) in ssp_revs {
        tx.execute(
            "INSERT INTO ssp_revisions (id, program_id, rev_number, title, status, created_by, summary, created_at)
             VALUES (?1, 'PRG-1090', ?2, ?3, ?4, ?5, ?6, ?7)",
            params![id, num, title, st, by, sum, at],
        )?;
    }

    // 13. Workspace & Program Tasks
    let tasks = [
        ("tsk-1", "PRG-1090", "Adopt Mission Computer v2 (OpenSSH 9.8p1) to clear CVE-2024-6387", "Remediation", "Open", "High", "Ingrid Solberg", "2026-12-08", Some("poam"), Some("poam-1"), "Confirm CVE-2024-6387 clears on LRU-001."),
        ("tsk-2", "PRG-1090", "Review Evidence EV-101 (OpenSSH 9.8p1 staging report)", "Evidence Review", "Open", "High", "Nadia Fournier", "2026-11-22", Some("evidence"), Some("ev-001"), "Verify staging test hashes before Increment 2 closeout."),
        ("tsk-3", "PRG-1090", "Prepare Milestone C Decision Readiness Package", "Gate Deliverable", "In progress", "High", "Ray Colston", "2026-12-10", Some("gate"), Some("PRG-1090-gate-msc"), "Close POAM-001 and POAM-002 ahead of Milestone C board."),
        ("tsk-4", "PRG-1090", "Verify SLC 4.3.0 phase traffic baseline (REQ-262 / SI-4(13))", "ConMon Check", "Open", "Medium", "Joel Barrantes", "2026-12-01", Some("evidence"), Some("ev-008"), "Confirm all 3 mission-phase baseline profiles."),
        ("tsk-5", "PRG-1090", "Re-export LRU-007 firewall rules including management VLAN", "Evidence Revision", "Open", "Medium", "Wes Duarte", "2026-11-25", Some("evidence"), Some("ev-004"), "Address SCA revision request."),
        ("tsk-6", "PRG-1090", "Update RHEL 9 STIG V-258042 after Block 1.1 session lock patch", "STIG", "Blocked", "Medium", "Joel Barrantes", "2026-12-05", Some("stig"), Some("stig-3"), "Waiting on build 4.3.0 freeze."),
        ("tsk-7", "PRG-2101", "Complete Customer A X800 Rail ATO signature check", "Gate Deliverable", "In progress", "High", "Sarah Chen", "2027-01-10", Some("gate"), Some("PRG-2101-gate-ato"), "Verify CS-CWM observation OBS-113 disposition."),
    ];
    for (id, pid, title, kind, st, prio, owner, due, stype, sid, notes) in tasks {
        tx.execute(
            "INSERT INTO tasks (id, program_id, title, kind, status, priority, owner, due_date, source_type, source_id, notes, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![id, pid, title, kind, st, prio, owner, due, stype, sid, notes, "2026-11-14T08:30:00Z"],
        )?;
    }

    // 14. Comments
    let comments = [
        ("cmt-1", "evidence", "ev-004", "Nadia Fournier", "Assessor (SCA)", "External", "@Wes Duarte export covers mission bus rules, please attach LRU-013 management VLAN rules.", "2026-11-14T09:12:00Z"),
        ("cmt-2", "evidence", "ev-001", "Ingrid Solberg", "Security Engineer (ISSE)", "Internal", "Regression run passed cleanly on Test Rig #2 with CMP-X800-MC v2.0 OpenSSH 9.8p1.", "2026-11-15T15:05:00Z"),
        ("cmt-3", "finding", "fnd-1", "Joel Barrantes", "ISSM", "Internal", "Tracked under POAM-001 ahead of Milestone C (Dec 10).", "2026-11-13T11:20:00Z"),
    ];
    for (id, et, eid, auth, role, vis, body, at) in comments {
        tx.execute(
            "INSERT INTO comments (id, entity_type, entity_id, author, author_role, visibility, body, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![id, et, eid, auth, role, vis, body, at],
        )?;
    }

    // 15. Initial Audit Events
    let events = [
        ("Priya Raghavan", "ssp.revision", "ssp", "ssp-rev-3", Some("PRG-1090"), "Updated WS-X90 SSP Revision 3 (Block 1.1 Milestone C Draft)", "2026-11-16T16:30:00Z"),
        ("Ingrid Solberg", "evidence.upload", "evidence", "ev-001", Some("PRG-1090"), "Uploaded OpenSSH 9.8p1 staging verification report (EV-101)", "2026-11-15T14:20:00Z"),
        ("Nadia Fournier", "evidence.review", "evidence", "ev-004", Some("PRG-1090"), "Requested revision on EV-104 (LRU-007 PNG-FW 6.1.1 export)", "2026-11-14T09:15:00Z"),
        ("Sarah Chen", "package.submit", "authorization", "PRG-2101-auth-pkg", Some("PRG-2101"), "Submitted Customer A · X800 Rail Integration ATO package to AO", "2026-11-12T10:05:00Z"),
        ("R. Calloway", "gate.approve", "gate", "PRG-1090-gate-ato", Some("PRG-1090"), "Issued ATO with Conditions for WS-X90 Block 1 (expires 2029-09-17)", "2026-09-18T17:00:00Z"),
    ];
    for (actor, act, et, eid, pid, sum, at) in events {
        tx.execute(
            "INSERT INTO audit_events (actor, action, entity_type, entity_id, program_id, summary, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![actor, act, et, eid, pid, sum, at],
        )?;
    }

    crate::db::seed_extended::seed_extended(tx)?;

    tx.execute(
        "INSERT OR REPLACE INTO workspace_prefs (key, value_json, updated_at) VALUES ('seed_corpus_version', ?1, ?2)",
        params![format!("\"{SEED_CORPUS_VERSION}\""), ts],
    )?;

    Ok(())
}
