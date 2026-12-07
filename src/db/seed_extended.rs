use rusqlite::{params, Transaction};
use serde_json::json;

use crate::error::AppResult;
use crate::state::now_iso;

pub fn seed_program_starters(
    tx: &Transaction<'_>,
    program_id: &str,
    code: &str,
    name: &str,
    host: &str,
    _owner: &str,
) -> AppResult<()> {
    let ts = now_iso();
    let itcsc_items = [
        (
            "boundary_desc",
            "Authorization Boundary Definition",
            format!("{code} ({name}) processing, storage, and tactical bus interfaces hosted on {host}."),
        ),
        (
            "mission_essential",
            "Mission Essential Functions (MEF)",
            "Primary tactical telemetry, encrypted command ingress, and mission data logging.".to_string(),
        ),
        (
            "crypto_posture",
            "Cryptographic & Key Management",
            "NSA Type-1 / FIPS 140-3 validated modules with offline zeroize procedure.".to_string(),
        ),
        (
            "supply_chain",
            "SCRM & Criticality Analysis (CPI)",
            "All Tier-1 avionics and FPGA bitstreams tracked under signed CycloneDX SBOM provenance.".to_string(),
        ),
    ];
    for (skey, label, val) in itcsc_items {
        let id = format!("{program_id}-itcsc-{skey}");
        tx.execute(
            "INSERT OR IGNORE INTO itcsc_fields (id, program_id, section_key, label, value, status, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, 'Draft', ?6)",
            params![id, program_id, skey, label, val, ts],
        )?;
    }

    let auth_id = format!("{program_id}-auth-pkg");
    tx.execute(
        "INSERT OR IGNORE INTO authorization_packages (id, program_id, decision_type, decision_status, ao_name, sca_recommendation, issued_on, expires_on, conditions, readiness_pct, updated_at)
         VALUES (?1, ?2, 'ATO', 'In Preparation', 'R. Calloway', 'Pending Assessment', '', '', '', 45, ?3)",
        params![auth_id, program_id, ts],
    )?;

    Ok(())
}

pub fn seed_extended(tx: &Transaction<'_>) -> AppResult<()> {
    let ts = now_iso();

    // 1. Products (All 4 Supabase Business Line Products across AD & MS)
    let products = [
        (
            "prod-x800",
            "X800",
            "X800 Missile",
            "AD · Air Defense",
            "Priya Raghavan",
            "Active",
            89,
            "Airborne effector platform with 3 launch configurations (A Lug & Rail, B Eject, C Palletized) and v2 Health Monitoring Unit.",
        ),
        (
            "prod-r210",
            "R210",
            "R210 Launcher Electronics Unit",
            "AD · Air Defense",
            "Priya Raghavan",
            "Active",
            92,
            "Rail and pallet launcher power distribution, umbilical controller, and built-in test firmware suite.",
        ),
        (
            "prod-g40",
            "G40",
            "G40 Ground Terminal",
            "MS · Mission Systems",
            "Marcus Ryde",
            "Active",
            94,
            "Mission planning workstation, datalink relay, and shelter power unit supporting Fixed Site and Transportable fielding.",
        ),
        (
            "prod-g25",
            "G25",
            "G25 Launch Control Station",
            "MS · Mission Systems",
            "Marcus Ryde",
            "Active",
            86,
            "Operator launch control shelter and vehicle-mounted station with centralized audit collection and boundary firewall.",
        ),
    ];
    for (id, code, name, bl, owner, st, pct, desc) in products {
        tx.execute(
            "INSERT OR IGNORE INTO products (id, code, name, business_line, owner, status, compliance_pct, description, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, code, name, bl, owner, st, pct, desc, ts],
        )?;
    }

    // 2. Shared Components (keeping ID 'cmp-2' for tests.rs; Mission Computer v2 offer for CVE-2024-6387)
    let components = [
        ("cmp-1", "CMP-X800-MC", "Mission Computer (x800-components)", "Avionics Compute", "1.0.0", "2.0.0", "Ingrid Solberg", "Offer pending", json!(["PRG-1090", "PRG-2101", "PRG-2102"]).to_string(), "Upgrades OpenSSH 9.6p1 -> 9.8p1 resolving CVE-2024-6387 across LRU-001 and X800 variants."),
        ("cmp-2", "CMP-G25-ALC", "Audit Log Collector (g25-components)", "Telemetry / Audit", "4.2.1", "", "Joel Barrantes", "Active", json!(["PRG-1090", "PRG-2201"]).to_string(), "WORM audit forwarder and SLC rule engine deployed on LRU-018 and G25 launch control stations."),
        ("cmp-3", "CMP-X800-OFP", "Operational Flight Program", "Flight Software", "4.3.0", "", "Sarah Chen", "Adopted", json!(["PRG-1090", "PRG-2101"]).to_string(), "ARINC-653 partitioned flight control kernel with measured partition handoff."),
        ("cmp-4", "CMP-X800-CSM", "Cryptographic Services Module", "Cryptography", "3.4.2", "", "Victor Amsel", "Adopted", json!(["PRG-1090", "PRG-2101", "PRG-2102"]).to_string(), "NSA Type-1 & FIPS 140-3 cert #4812 validated crypto module."),
        ("cmp-5", "CMP-X800-SBC", "UEFI Secure Boot Controller", "Firmware", "2.1.0", "", "Dan Whitfield", "Adopted", json!(["PRG-1090", "PRG-2101", "PRG-2102"]).to_string(), "Measured ROM boot and TPM 2.0 PCR sealing verified under SC-34."),
        ("cmp-6", "CMP-X800-TDR", "Tactical Datalink Radio", "Communications", "8.3.0", "", "Wes Duarte", "Adopted", json!(["PRG-1090", "PRG-2102"]).to_string(), "Alternate jam-resistant fallback waveform module (CP-11)."),
        ("cmp-7", "CMP-R210-LCF", "Launcher Controller Firmware", "Launcher Software", "2.4.0", "", "Dan Whitfield", "Adopted", json!(["PRG-2101"]).to_string(), "Rail umbilical power and squib safety interlock firmware."),
        ("cmp-8", "CMP-014", "Corporate Identity Provider (idp-core)", "Shared Identity", "4.2.0", "", "Victor Amsel", "Active", json!(["PRG-1090", "PRG-1041", "PRG-1028", "PRG-2101"]).to_string(), "Common control provider delivering SSO, MFA, account lifecycle, and PKI across 15 controls."),
        ("cmp-9", "CMP-021", "AWS GovCloud IL5 Landing Zone", "Cloud Infrastructure", "9.6.0", "", "Marcus Ryde", "Active", json!(["PRG-1041"]).to_string(), "FedRAMP High & DoD IL5 VPC boundary with centralized CloudTrail & GuardDuty offload."),
        ("cmp-10", "CMP-032", "Sierra Vista Data Center", "Physical Hosting", "FedRAMP High", "", "Ray Colston", "Active", json!(["PRG-1028", "PRG-0994"]).to_string(), "Physical perimeter, dual power, and environmental controls for on-premise hosting."),
        ("cmp-11", "CMP-041", "Production Code Signing Enclave", "DevSecOps", "2.0.1", "", "Victor Amsel", "Active", json!(["PRG-1090", "PRG-2101", "PRG-2102"]).to_string(), "HSM-backed CI artifact and CycloneDX SBOM signing service."),
        ("cmp-12", "CMP-047", "Module Provisioning & Fusing Line", "Manufacturing", "Rev B", "", "Elena Vasquez", "Active", json!(["PRG-1090", "PRG-2101"]).to_string(), "Factory key-injection and fuse-blowing fixture verification line."),
    ];
    for (id, code, name, kind, ver, offered, owner, st, adopted, desc) in components {
        tx.execute(
            "INSERT OR IGNORE INTO components (id, code, name, kind, version, offered_version, owner, status, adopted_programs, description, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![id, code, name, kind, ver, offered, owner, st, adopted, desc, ts],
        )?;
    }

    // 3. Suppliers (6 Supabase Vendors + Hardware/BOM Manufacturers)
    let suppliers = [
        ("sup-1", "SUP-NORTHWIND", "Northwind Analytics", "CMMC Level 2", 104, "Cleared", "Low", "assurance@northwind.example", "Telemetry & analytics platform supplier; annual attestations current."),
        ("sup-2", "SUP-LARKSPUR", "Larkspur Cloud", "CMMC Level 3", 109, "Cleared", "Low", "fedramp@larkspurcloud.example", "GovCloud managed enclave partner supporting Atlas IL5 workloads."),
        ("sup-3", "SUP-COBALT", "Cobalt Mail", "CMMC Level 2", 98, "Monitoring", "Moderate", "secops@cobaltmail.example", "Notification & secure messaging relay; tracking DKIM key rotation SLA."),
        ("sup-4", "SUP-MERIDIAN", "Meridian Payroll", "CMMC Level 1", 88, "Monitoring", "Moderate", "compliance@meridian.example", "Administrative support system isolated from mission enclaves."),
        ("sup-5", "SUP-TESSELLATE", "Tessellate Support", "CMMC Level 2", 102, "Cleared", "Low", "field-ops@tessellate.example", "Flightline depot maintenance fixture tooling vendor."),
        ("sup-6", "SUP-PINEHURST", "Pinehurst Legal", "CMMC Level 1", 95, "Cleared", "Low", "privacy@pinehurst.example", "External ATO counsel and data-sharing NDA custodian."),
        ("sup-7", "SUP-DELL", "Dell Technologies Federal", "CMMC Level 3", 110, "Cleared", "Low", "federal-scrm@dell.example", "PowerEdge R760 server & provisioning workstation supplier (PRG-1041 / LRU-017)."),
        ("sup-8", "SUP-CISCO", "Cisco Systems Federal", "CMMC Level 3", 110, "Cleared", "Low", "psirt-fed@cisco.example", "Catalyst 9300 boundary switching hardware (PRG-1041 / LRU-009)."),
        ("sup-9", "SUP-APEX", "Apex MicroSystems Defense", "CMMC Level 2", 108, "Cleared", "Low", "scrm@apexdefense.example", "Hardened Mission Computer cards (LRU-001); C3PAO valid through 2027-09."),
        ("sup-10", "SUP-HELIX", "Helix Silicon Foundry", "CMMC Level 3", 110, "Cleared", "Low", "assurance@helixfoundry.example", "DMEA-accredited domestic trusted ASIC fabrication facility."),
    ];
    for (id, code, name, cmmc, score, scrm, risk, contact, notes) in suppliers {
        tx.execute(
            "INSERT OR IGNORE INTO suppliers (id, code, name, cmmc_level, nist_171_score, scrm_status, risk_level, contact, notes, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, code, name, cmmc, score, scrm, risk, contact, notes, ts],
        )?;
    }

    // 4. All 18 Supabase Reference Baselines, Catalogs, Frameworks, Overlays & Supplements
    let frameworks = [
        ("fw-1", "NIST-SP-800-53B-LOW", "NIST SP 800-53 Rev 5 Low Baseline", "Baseline", 149, "Active", json!(["PRG-1007"]).to_string(), "OSCAL 5.2.0 Low-impact profile (149 security controls)."),
        ("fw-2", "NIST-SP-800-53B-MOD", "NIST SP 800-53 Rev 5 Moderate Baseline", "Baseline", 287, "Active", json!(["PRG-1028", "PRG-0994", "PRG-2201"]).to_string(), "OSCAL 5.2.0 Moderate-impact profile (287 controls)."),
        ("fw-3", "NIST-SP-800-53B-HIGH", "NIST SP 800-53 Rev 5 High Baseline", "Baseline", 370, "Active", json!(["PRG-1090", "PRG-1041", "PRG-1013", "PRG-2101", "PRG-2102"]).to_string(), "OSCAL 5.2.0 High-impact baseline profile (370 controls)."),
        ("fw-4", "NIST-SP-800-53B-PRIV", "NIST SP 800-53 Rev 5 Privacy Baseline", "Baseline", 96, "Active", json!(["PRG-1013", "PRG-1041"]).to_string(), "OSCAL 5.2.0 PII & privacy processing baseline (96 controls)."),
        ("fw-5", "NIST-800-53-R5", "NIST SP 800-53 Rev. 5 + 800-53A v5.2.0 Catalog", "Catalog", 1196, "Active", json!(["PRG-1090", "PRG-1041", "PRG-2101"]).to_string(), "Full OSCAL control & assessment procedure catalog across 20 families."),
        ("fw-6", "DISA-CCI-2024", "DISA Control Correlation Identifier (CCI) List", "Catalog", 5100, "Active", json!(["PRG-1090", "PRG-2101", "PRG-2102"]).to_string(), "2024 DISA CCI list mapping STIG requirements to 3,817 NIST SP 800-53 control links."),
        ("fw-7", "NIST-800-160-V1R1", "NIST SP 800-160 Vol. 1 Rev. 1 Life Cycle Processes", "Framework", 215, "Active", json!(["PRG-1090"]).to_string(), "30 system life cycle engineering processes and 181 security outcomes."),
        ("fw-8", "NIST-800-160-V2R1-CREF", "NIST SP 800-160 Vol. 2 Rev. 1 Cyber Resiliency", "Framework", 265, "Active", json!(["PRG-1090", "PRG-2101"]).to_string(), "4 goals, 8 objectives, 14 techniques, and 50 approaches mapped to 265 SP 800-53 controls."),
        ("fw-9", "NIST-800-160-V2R1-ATK", "MITRE ATT&CK Enterprise Mapping (SP 800-160 App. F)", "Framework", 186, "Active", json!(["PRG-1090", "PRG-1041"]).to_string(), "14 ATT&CK tactics, 184 techniques, and 144 mitigations linked to 186 SP 800-53 controls."),
        ("fw-10", "NIST-800-160-V2R1-ICS", "MITRE ATT&CK for ICS Mapping (SP 800-160 App. G)", "Framework", 129, "Active", json!(["PRG-1090", "PRG-2201"]).to_string(), "12 ICS tactics, 79 embedded/ICS techniques, and 88 mitigations across 129 controls."),
        ("fw-11", "OVL-CNSSI-1253", "CNSSI 1253 National Security System Allocation", "Overlay", 554, "Active", json!(["PRG-1090", "PRG-2101", "PRG-2102"]).to_string(), "NSS H/H/M allocation adding 201 controls and removing 17 over the High baseline."),
        ("fw-12", "OVL-MISSION-ASSURANCE", "Mission Assurance Overlay", "Overlay", 8, "Active", json!(["PRG-1090"]).to_string(), "Adds SC-39, SI-16, SR-11 (+3) and removes AC-18* wireless (-5) for flight boundaries."),
        ("fw-13", "OVL-DEPLOYED-PLATFORM", "Deployed Platform Tactical Overlay", "Overlay", 3, "Active", json!(["PRG-1090", "PRG-2201"]).to_string(), "Adds PE-18, CP-10, and MA-5 for deployed austere flightline environments."),
        ("fw-14", "OVL-CUSTOMER-A", "Customer A Tactical Tailoring", "Overlay", 6, "Active", json!(["PRG-1090"]).to_string(), "Customer A mission partner tailoring (+2 CA-8, RA-5; -4 AC-20* external sharing)."),
        ("fw-15", "OVL-WSX90-RESILIENCY", "WS-X90 Cyber Resiliency Program Tailoring", "Overlay", 14, "Active", json!(["PRG-1090"]).to_string(), "Tailors 14 cyber resiliency controls (SA-24, SC-29(1), SC-34, SC-36, SI-4(13), SI-14(1)) taking WS-X90 to 560."),
        ("fw-16", "OVL-CUSA-SSRD", "Customer A Rail Integration SSRD Overlay", "Overlay", 8, "Active", json!(["PRG-2101"]).to_string(), "Customer A Rail Integration requirements (+6 CM-14, SI-7(6), SC-12(2), AC-4(21), SC-32, SR-4; -2 PE-17, SC-15)."),
        ("fw-17", "SUP-COMPANY-A", "Equinox Corporate Security Supplement", "Supplement", 24, "Active", json!(["PRG-1041", "PRG-1028", "PRG-1013"]).to_string(), "Corporate enterprise security baseline supplement for cloud and analytics enclaves."),
        ("fw-18", "SUP-EUROPE", "Europe Operations & NATO Host Supplement", "Supplement", 18, "Active", json!(["PRG-2102"]).to_string(), "GDPR and NATO host-nation cross-border telemetry & logging supplement."),
    ];
    for (id, code, name, kind, count, st, applied, desc) in frameworks {
        tx.execute(
            "INSERT OR IGNORE INTO frameworks_overlays (id, code, name, kind, control_count, status, applied_programs, description, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, code, name, kind, count, st, applied, desc, ts],
        )?;
    }

    // 5. Integrations (Scanner Imports, CycloneDX SBOM & eMASS)
    let integrations = [
        ("int-1", "INT-ACAS", "Tenable ACAS / Nessus", "Vulnerability Scanner", "Connected", "https://acas.enclave.local/api/v2", "2026-11-16T06:00:00Z", 1284, "Nightly WS-X90 & Atlas IL5 credentialed scans (including CVE-2024-6387 detection)."),
        ("int-2", "INT-STIG", "DISA STIG Viewer (.ckl)", "Baseline Compliance", "Connected", "https://stig.equinox.mil/api/ckl", "2026-11-16T08:30:00Z", 412, "Imports RHEL 9 STIG checklists across LRU-001, LRU-014, and Atlas golden images."),
        ("int-3", "INT-OSCAP", "OpenSCAP Compliance Runner", "Automated Benchmark", "Connected", "https://openscap.enclave.local/xccdf", "2026-11-15T22:00:00Z", 286, "Automated Win11/RHEL9 XCCDF scans mapped to CM-6 and CM-7."),
        ("int-4", "INT-SBOM", "CycloneDX 1.5 SBOM Pipeline", "SBOM & Supply Chain", "Connected", "https://gitlab.equinox.mil/api/v4/sbom", "2026-11-16T12:15:00Z", 38, "Ingests BOM-0001..BOM-0005 and LRU-001 / LRU-010 cryptographic component manifests."),
        ("int-5", "INT-SIEM", "Splunk / Security Log Collector", "Continuous Monitoring", "Connected", "https://slc.enclave.local:6514", "2026-11-16T14:00:00Z", 89, "Streams AU-2/AU-9 audit logs and SLC 4.3.0 phase baseline alerts (SI-4(13))."),
        ("int-6", "INT-EMASS", "DoD eMASS OSCAL Exporter", "Authorization Registry", "Disconnected", "https://emass.csd.disa.mil/api", "2026-11-01T08:00:00Z", 0, "Exports OSCAL 1.1.2 SSP, SAR, and POA&M bundles for PEO Digital AO submission."),
    ];
    for (id, code, name, cat, st, ep, sync, cnt, note) in integrations {
        tx.execute(
            "INSERT OR IGNORE INTO integrations (id, code, name, category, status, endpoint, last_sync, synced_items, config_note, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, code, name, cat, st, ep, sync, cnt, note, ts],
        )?;
    }

    // 6. Data Calls
    let dc1_q = json!([
        {"id": "q1", "question": "Confirm OpenSSH 9.8p1 fleet adoption plan for CVE-2024-6387 on LRU-001.", "answer": "CMP-X800-MC v2.0 (OpenSSH 9.8p1) published Nov 12 and pending Milestone C adoption under POAM-001.", "status": "Answered"},
        {"id": "q2", "question": "Verify flightline Maintenance Laptop (LRU-019) non-persistent image CAC enforcement.", "answer": "Non-persistent image 2026.10 staged in Config Repo (CFG-REPO 2.9.0); rollout before Dec 10.", "status": "Needs review"},
        {"id": "q3", "question": "Confirm Customer A X800 Rail SSRD overlay delta assessment sign-off.", "answer": "OBS-113 disposition reviewed by Elena Vasquez.", "status": "Answered"}
    ]).to_string();
    let dc2_q = json!([
        {"id": "q1", "question": "Confirm PRG-1013 idp-core inheritance coverage for all 15 AC/IA/SC controls.", "answer": "IDP-CAP-SSO, IDP-CAP-MFA, IDP-CAP-ACCOUNTS, and IDP-CAP-PKI inherited cleanly by WS-X90 & Atlas.", "status": "Answered"},
        {"id": "q2", "question": "Verify SPRS compliance status for domestic avionics and foundry suppliers.", "answer": "Apex MicroSystems (108/110) and Helix Silicon (110/110) current.", "status": "Answered"}
    ]).to_string();
    tx.execute(
        "INSERT OR IGNORE INTO data_calls (id, code, requester, title, due_date, status, owner, questions_json, updated_at)
         VALUES ('dc-1', 'DC-2026-11', 'NAVWAR SCA Increment 2', 'WS-X90 Milestone C & CVE-2024-6387 Readiness Call', '2026-12-05', 'In progress', 'Priya Raghavan', ?1, ?2)",
        params![dc1_q, ts],
    )?;
    tx.execute(
        "INSERT OR IGNORE INTO data_calls (id, code, requester, title, due_date, status, owner, questions_json, updated_at)
         VALUES ('dc-2', 'DC-2026-09', 'PEO Digital AO Board', 'Common Control Inheritance & SCRM Verification', '2026-11-30', 'Ready for review', 'Joel Barrantes', ?1, ?2)",
        params![dc2_q, ts],
    )?;

    // 7. Reports
    let reports = [
        ("rep-1", "RPT-EXEC", "Executive Portfolio Posture & Gate Brief", "Executive Posture", "JSON", "Weekly (Mon)", "2026-11-16T08:00:00Z", "Ray Colston", "PRG-1090"),
        ("rep-2", "RPT-OSCAL", "OSCAL 1.1.2 System Security Plan (Rev 3)", "OSCAL SSP", "JSON", "On demand", "2026-11-15T16:30:00Z", "Priya Raghavan", "PRG-1090"),
        ("rep-3", "RPT-SAR", "Increment 2 Security Assessment Report (SAR)", "SCA Report", "JSON", "Per Increment", "2026-11-12T10:15:00Z", "D. Okafor", "PRG-1090"),
        ("rep-4", "RPT-POAM", "eMASS POA&M & Critical Findings Export", "POA&M Register", "CSV", "Monthly", "2026-11-14T10:15:00Z", "Nadia Fournier", "PRG-1090"),
    ];
    for (id, code, title, kind, fmt, sched, lg, by, pid) in reports {
        tx.execute(
            "INSERT OR IGNORE INTO reports (id, code, title, kind, format, schedule, last_generated, generated_by, program_id)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, code, title, kind, fmt, sched, lg, by, pid],
        )?;
    }

    // 8. AI Agents, Runs & Drafts (preserving dft-1 Pending for tests.rs)
    let agents = [
        ("ai-1", "AGT-SSP", "SSP Narrative Drafter", "Control & SSP Authoring", 1, "Assure-Reasoning-2.5", "2026-11-16T14:10:00Z", 14, "Synthesizes evidence artifacts, STIG outputs, and Block 1.1 baseline versions into NIST SP 800-53 control narratives."),
        ("ai-2", "AGT-TRACE", "Traceability & Gap Analyst", "Requirement → Control Mapping", 1, "Assure-Reasoning-2.5", "2026-11-15T18:00:00Z", 9, "Identifies unmapped requirements, partial objective coverage (e.g. REQ-262), and stale evidence."),
        ("ai-3", "AGT-SIA", "ConMon Security Impact Assessor", "Change & SIA Triage", 1, "Assure-Fast-2.0", "2026-11-16T09:45:00Z", 11, "Evaluates SBOM CVE updates (CVE-2024-6387) and Block 1.1 firmware upgrades for ATO security impact."),
        ("ai-upstream", "AGT-UPSTREAM", "Upstream Component Sync", "Component Reuse & Upstream Offers", 1, "Deterministic Diff", "", 0, "Queues program-level control narrative improvements for upstream component maintainers."),
    ];
    for (id, code, name, cap, en, model, lr, rc, desc) in agents {
        tx.execute(
            "INSERT OR IGNORE INTO ai_agents (id, code, name, capability, enabled, model_name, last_run_at, runs_count, description)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, code, name, cap, en, model, lr, rc, desc],
        )?;
    }
    tx.execute(
        "INSERT OR IGNORE INTO ai_runs (id, agent_id, program_id, trigger_note, status, items_drafted, started_at, finished_at)
         VALUES ('run-1', 'ai-1', 'PRG-1090', 'CMP-X800-MC v2.0 (OpenSSH 9.8p1) narrative refresh', 'Completed', 2, '2026-11-16T14:09:40Z', '2026-11-16T14:10:00Z')",
        [],
    )?;
    tx.execute(
        "INSERT OR IGNORE INTO ai_runs (id, agent_id, program_id, trigger_note, status, items_drafted, started_at, finished_at)
         VALUES ('run-2', 'ai-3', 'PRG-1090', 'Block 1.1 firmware & SBOM delta scan', 'Completed', 1, '2026-11-16T09:44:30Z', '2026-11-16T09:45:00Z')",
        [],
    )?;
    let drafts = [
        ("dft-1", "ai-1", "PRG-1090", "control", "SI-2", "Update SI-2 narrative with CMP-X800-MC v2.0 (OpenSSH 9.8p1) verification", "OpenSSH 9.8p1 build passed regression on Test Rig #2 (EV-101), closing CVE-2024-6387 ahead of Milestone C under POAM-001.", "Derived from EV-101 staging artifact and x800-components v2 offer.", "Pending"),
        ("dft-2", "ai-2", "PRG-1090", "control", "SI-4(13)", "Document REQ-262 mission-phase traffic baselining on SLC 4.3.0", "Security Log Collector (SLC 4.3.0 rule set 3.6) captures normal outbound profiles per mission phase for objectives a[01] and c[01]; remaining sub-objective b[01] queued for Increment 2.", "Correlated from EV-108 and REQ-262 objective mapping.", "Pending"),
        ("dft-3", "ai-3", "PRG-1090", "ssp", "s5", "Update SSP Section 5 with Block 1.1 ConMon & ATO Conditions", "Integrates 14 ongoing ConMon schedule checks and closes Milestone C conditions on POAM-001/POAM-002.", "Synchronized with Block 1.1 change impact CHG-2026-14.", "Pending"),
    ];
    for (id, aid, pid, ttype, tcode, title, prop, rat, st) in drafts {
        tx.execute(
            "INSERT OR IGNORE INTO ai_drafts (id, agent_id, program_id, target_type, target_code, title, proposed_text, rationale, status, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, aid, pid, ttype, tcode, title, prop, rat, st, ts],
        )?;
    }

    // 9. Enclaves & Common Control Providers (IDP-CORE + Enterprise Services)
    let enclaves = [
        ("enc-1", "SYS-WSX90", "WS-X90 Deployed Platform Enclave", "CUI // Mission Critical", "CUI // SP-CTI // NOFORN", "IL5", "Tactical Platform & Ground Support", "Active"),
        ("enc-2", "AWS-GOV-IL5", "Atlas GovCloud IL5 Enclave", "CUI / IL5", "CUI // SP-CTI", "IL5", "AWS GovCloud (US-West)", "Active"),
        ("enc-3", "AZURE-ENT-IDP", "Enterprise Identity Azure Enclave", "CUI / Core Services", "CUI // BASIC", "IL4", "Azure Government", "Active"),
        ("enc-4", "EQUINOX-SIL", "Equinox SIL Integration & Test Lab", "CUI", "CUI // BASIC", "IL4", "Hardware-in-the-Loop Verification Lab", "Active"),
    ];
    for (id, code, name, cls, banner, il, host, st) in enclaves {
        tx.execute(
            "INSERT OR IGNORE INTO enclaves (id, code, name, classification, marking_banner, impact_level, host_env, status, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, code, name, cls, banner, il, host, st, ts],
        )?;
    }

    let providers = [
        ("prv-1", "PRG-1013", "Corporate Identity Provider (idp-core)", "Common Control Provider", json!(["AC-2", "AC-2(1)", "AC-2(3)", "AC-7", "AC-12", "IA-2", "IA-2(1)", "IA-2(8)", "IA-4", "IA-5", "IA-5(1)", "IA-5(2)", "IA-8", "SC-17"]).to_string(), "Authorized", "2028-11-03", "Victor Amsel", "Provides IDP-CAP-SSO, IDP-CAP-MFA, IDP-CAP-ACCOUNTS, and IDP-CAP-PKI across 15 inherited controls."),
        ("prv-2", "CMP-021", "AWS GovCloud IL5 Landing Zone", "Cloud Enclave", json!(["PE-3", "PE-6", "SC-7(5)", "AU-9"]).to_string(), "Authorized", "2029-10-01", "Marcus Ryde", "Provides FedRAMP High & IL5 network perimeter, KMS, and immutable logging for PRG-1041 Atlas."),
        ("prv-3", "CMP-032", "Sierra Vista Data Center", "Physical Hosting", json!(["PE-1", "PE-2", "PE-3", "PE-13", "CP-10"]).to_string(), "Authorized", "2028-06-30", "Ray Colston", "FedRAMP High P-ATO facility physical perimeter, power, and cooling."),
        ("prv-4", "CMP-008", "Enterprise Security Policy Set", "Governance Provider", json!(["PL-1", "AT-2", "AT-3", "IR-4", "IR-6"]).to_string(), "Authorized", "2027-12-15", "Sarah Chen", "Organization-wide annual cyber awareness, IR triage, and RMF policy governance."),
    ];
    for (id, code, name, ptype, ctls, st, exp, owner, notes) in providers {
        tx.execute(
            "INSERT OR IGNORE INTO common_providers (id, code, name, provider_type, inherited_controls, status, ato_expires, owner, notes, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, code, name, ptype, ctls, st, exp, owner, notes, ts],
        )?;
    }

    // 10. Workspace Preferences for Deadlines & Notifications
    tx.execute(
        "INSERT OR IGNORE INTO workspace_prefs (key, value_json, updated_at)
         VALUES ('deadlines_config', ?1, ?2)",
        params![
            json!({
                "critical_days": 15,
                "high_days": 30,
                "moderate_days": 90,
                "low_days": 180,
                "evidence_renewal_days": 365,
                "ato_lead_days": 120
            })
            .to_string(),
            ts
        ],
    )?;
    tx.execute(
        "INSERT OR IGNORE INTO workspace_prefs (key, value_json, updated_at)
         VALUES ('notifications_config', ?1, ?2)",
        params![
            json!({
                "digest_frequency": "Daily morning brief",
                "review_alerts": true,
                "sla_warnings": true,
                "sia_alerts": true,
                "ai_approval_alerts": true,
                "channel_email": "assurance-ops@equinox.mil"
            })
            .to_string(),
            ts
        ],
    )?;

    // 11. All 20 WS-X90 LRUs + Atlas & Customer Integration Inventory Assets
    let assets = [
        ("ast-01", "PRG-1090", "LRU-001", "Mission Computer", "Hardware LRU (SUB-01)", "Apex MicroSystems", "MC-FW 4.2.1 -> 4.3.0 (OpenSSH 9.8p1)", "SYS-WSX90", "Update offered", "Ingrid Solberg", "Active"),
        ("ast-02", "PRG-1090", "LRU-002", "Secure Boot Controller", "Firmware LRU (SUB-01)", "Equinox Defense", "SBC-FW 2.0.7 -> 2.1.0", "SYS-WSX90", "Verified", "Dan Whitfield", "Active"),
        ("ast-03", "PRG-1090", "LRU-003", "Cryptographic Services Module", "Crypto LRU (SUB-01)", "Equinox Defense", "CSM-FW 3.4.2", "SYS-WSX90", "Verified", "Victor Amsel", "Active"),
        ("ast-04", "PRG-1090", "LRU-004", "Navigation Processor", "Avionics LRU (SUB-02)", "Apex MicroSystems", "NAV-FW 1.9.0", "SYS-WSX90", "Verified", "Amara Bell", "Active"),
        ("ast-05", "PRG-1090", "LRU-005", "Timing Receiver", "Avionics LRU (SUB-02)", "Helix Silicon Foundry", "TR-FW 5.1.3", "SYS-WSX90", "Verified", "Amara Bell", "Active"),
        ("ast-06", "PRG-1090", "LRU-006", "Navigation Sensor Interface", "Avionics LRU (SUB-02)", "Apex MicroSystems", "NSI-FW 1.2.0", "SYS-WSX90", "Verified", "Amara Bell", "Active"),
        ("ast-07", "PRG-1090", "LRU-007", "Protected Network Gateway", "Network Guard (SUB-03)", "Equinox Defense", "PNG-FW 6.0.4 -> 6.1.1", "SYS-WSX90", "Verified", "Wes Duarte", "Active"),
        ("ast-08", "PRG-1090", "LRU-008", "Tactical Data Radio", "Comms LRU (SUB-03)", "Equinox Defense", "TDR-FW 8.2.0 -> 8.3.0", "SYS-WSX90", "Verified", "Wes Duarte", "Active"),
        ("ast-09", "PRG-1090", "LRU-009", "Internal Ethernet Switch", "Network Switch (SUB-03)", "Cisco Systems Federal", "IES-OS 15.2(7)", "SYS-WSX90", "Verified", "Joel Barrantes", "Active"),
        ("ast-10", "PRG-1090", "LRU-010", "Payload Interface Controller", "Payload LRU (SUB-04)", "Equinox Defense", "PIC-FW 2.6.1", "SYS-WSX90", "Verified", "Sarah Chen", "Active"),
        ("ast-11", "PRG-1090", "LRU-011", "Payload Safety Interlock", "Safety LRU (SUB-04)", "Equinox Defense", "PSI-FW 1.0.9", "SYS-WSX90", "Verified", "Sarah Chen", "Active"),
        ("ast-12", "PRG-1090", "LRU-012", "Payload Telemetry Unit", "Telemetry LRU (SUB-04)", "Equinox Defense", "PTU-FW 3.3.0", "SYS-WSX90", "Verified", "Sarah Chen", "Active"),
        ("ast-13", "PRG-1090", "LRU-013", "Platform Management Controller", "Controller LRU (SUB-05)", "Apex MicroSystems", "PMC-SW 4.2.1", "SYS-WSX90", "Verified", "Priya Raghavan", "Active"),
        ("ast-14", "PRG-1090", "LRU-014", "Maintenance Access Gateway", "Bastion LRU (SUB-05)", "Equinox Defense", "MAG-FW 2.2.5 -> 2.3.0", "SYS-WSX90", "Pending update", "Joel Barrantes", "Active"),
        ("ast-15", "PRG-1090", "LRU-015", "Secure Storage Module", "Storage LRU (SUB-05)", "Equinox Defense", "SSM-FW 1.4.0 -> 1.5.0", "SYS-WSX90", "Verified", "Priya Raghavan", "Active"),
        ("ast-16", "PRG-1090", "LRU-016", "Update & Recovery Controller", "Recovery LRU (SUB-05)", "Equinox Defense", "URC-FW 3.0.2", "SYS-WSX90", "Verified", "Ingrid Solberg", "Active"),
        ("ast-17", "PRG-1090", "LRU-017", "Provisioning Workstation", "Ground Host (SUB-06)", "Dell Technologies Federal", "PWS image 2026.06 -> 2026.10", "EQUINOX-SIL", "Verified", "Joel Barrantes", "Active"),
        ("ast-18", "PRG-1090", "LRU-018", "Security Log Collector", "SIEM Edge (SUB-06)", "Equinox Defense", "SLC 4.2.1 -> 4.3.0 (rule 3.6)", "SYS-WSX90", "Verified", "Joel Barrantes", "Active"),
        ("ast-19", "PRG-1090", "LRU-019", "Maintenance Laptop", "Flightline Tool (SUB-06)", "Dell Technologies Federal", "MLT 2026.06 -> non-persistent 2026.10", "EQUINOX-SIL", "Needs remediation", "Priya Raghavan", "Active"),
        ("ast-20", "PRG-1090", "LRU-020", "Configuration Repository", "Repo Server (SUB-06)", "Equinox Defense", "CFG-REPO 2.8.0 -> 2.9.0", "EQUINOX-SIL", "Verified", "Ingrid Solberg", "Active"),
        ("ast-21", "PRG-1041", "ATL-API", "Atlas Mission API", "Cloud Workload", "Larkspur Cloud", "mission-api 2.14.0 (RHEL 9.4)", "AWS-GOV-IL5", "Verified", "Ray Colston", "Active"),
        ("ast-22", "PRG-2101", "CS-CWM", "Customer Waveform Module", "Added Rail LRU", "Equinox Defense", "CWM-FW 1.4.0", "SYS-WSX90", "Verified", "Sarah Chen", "Active"),
        ("ast-23", "PRG-2102", "LC-PDU", "Pallet Power Distribution Unit", "Added Pallet LRU", "Equinox Defense", "PDU-FW 2.1.0", "SYS-WSX90", "Verified", "Hana Lindqvist", "Active"),
        ("ast-24", "PRG-2201", "CN-SAT", "Satellite Backhaul Terminal", "SATCOM Terminal", "Equinox Defense", "SAT-FW 3.0.1", "SYS-WSX90", "Verified", "Marcus Ryde", "Active"),
    ];
    for (id, pid, code, name, atype, vend, ver, enc, sbom, owner, st) in assets {
        tx.execute(
            "INSERT OR IGNORE INTO inventory_assets (id, program_id, code, name, asset_type, vendor, version, enclave, sbom_status, owner, status, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![id, pid, code, name, atype, vend, ver, enc, sbom, owner, st, ts],
        )?;
    }

    let inters = [
        ("intc-1", "PRG-1090", "ISA-001", "Ground-Support Partner Telemetry Exchange", "Interim Approval", "Outbound", "CUI // CTI", "Pending renewal", "2026-12-20", "Ray Colston", "Interim approval active; unsigned ISA split risk tracked."),
        ("intc-2", "PRG-1090", "ISA-002", "Corporate Identity Provider (PRG-1013 idp-core)", "Common Control MOU", "Bidirectional", "CUI", "Active", "2028-11-03", "Victor Amsel", "OIDC, PIV OCSP, and account provisioning across 15 inherited controls."),
        ("intc-3", "PRG-1090", "ISA-003", "NAVWAR Fleet Test Range Instrumentation Bus", "Test Range Agreement", "Bidirectional", "CUI", "Active", "2027-08-15", "Amara Bell", "Controlled telemetry bus for Increment 2 and CVI testing."),
    ];
    for (id, pid, code, partner, atype, dir, cls, st, exp, owner, notes) in inters {
        tx.execute(
            "INSERT OR IGNORE INTO interconnections (id, program_id, code, partner_system, agreement_type, direction, classification, status, expires_on, owner, notes, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![id, pid, code, partner, atype, dir, cls, st, exp, owner, notes, ts],
        )?;
    }

    let ppsm = [
        ("ppsm-1", "PRG-1090", "443", "TCP", "HTTPS / TLS 1.3 Telemetry API", "Outbound", "LRU-007 Guard", "Partner Telemetry Hub", "Signed mission debrief export (ISA-001)", "Approved"),
        ("ppsm-2", "PRG-1090", "8443", "TCP", "OIDC / PKI Identity Federation", "Bidirectional", "LRU-013 PMC", "PRG-1013 idp-core", "Inherited SSO/MFA & X.509 validation", "Approved"),
        ("ppsm-3", "PRG-1090", "6514", "TCP", "Syslog over Mutual TLS", "Bidirectional", "All 20 LRUs", "LRU-018 SLC Collector", "Tamper-evident AU-2/AU-9 audit streaming", "Approved"),
        ("ppsm-4", "PRG-1090", "22", "TCP", "SSH Maintenance Bastion", "Inbound", "Maint Jump VLAN", "LRU-014 MAG", "Hardware-token SSH diagnostics (OpenSSH 9.8p1)", "Approved"),
    ];
    for (id, pid, port, proto, svc, dir, sz, dz, just, st) in ppsm {
        tx.execute(
            "INSERT OR IGNORE INTO ppsm_entries (id, program_id, port, protocol, service_name, direction, source_zone, dest_zone, justification, status, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![id, pid, port, proto, svc, dir, sz, dz, just, st, ts],
        )?;
    }

    let itcsc_1090 = [
        ("boundary_desc", "Authorization Boundary Definition", "6 tactical subsystems (SUB-01..SUB-06) and 20 LRUs (LRU-001..LRU-020) operating under CNSSI 1253 High/High/Moderate categorization.", "Verified"),
        ("mission_essential", "Mission Essential Functions (MEF)", "Separation-kernel mission execution, anti-jam communications fallback (CP-11), and non-modifiable measured boot (SC-34).", "Verified"),
        ("crypto_posture", "Cryptographic & Key Management", "FIPS 140-3 cert #4812 & NSA Type-1 modules across LRU-003 CSM; key rollover audit fix open under FND-025.", "Verified"),
        ("supply_chain", "SCRM & Criticality Analysis (CPI)", "CycloneDX 1.5 SBOMs active across LRU-001 & LRU-010; upgrading OpenSSH 9.6p1 -> 9.8p1 via CMP-X800-MC v2.0.", "In review"),
    ];
    for (skey, label, val, st) in itcsc_1090 {
        let id = format!("PRG-1090-itcsc-{skey}");
        tx.execute(
            "INSERT OR IGNORE INTO itcsc_fields (id, program_id, section_key, label, value, status, updated_at)
             VALUES (?1, 'PRG-1090', ?2, ?3, ?4, ?5, ?6)",
            params![id, skey, label, val, st, ts],
        )?;
    }

    // 12. Security Plans & Policies
    let plans = [
        ("pln-1", "PRG-1090", "ISCP-1090", "Information System Contingency Plan (ISCP)", "Contingency Plan", "v2.4", "Approved", "Amara Bell", "2027-06-01", "## Whole-Article Contingency\n- RTO: 120s dual-canister storage failover (SC-36).\n- Safe-mode telemetry fallback under contested RF (CP-11/CP-12)."),
        ("pln-2", "PRG-1090", "IRP-1090", "Cyber Incident Response Plan (IRP)", "Incident Response Plan", "v2.1", "Approved", "Joel Barrantes", "2027-05-15", "## Spillage & Escalation\n- Escalate within 15m via LRU-018 SIEM rule set 3.6.\n- Forensic custody preserved on WORM storage before zeroize."),
        ("pln-3", "PRG-1090", "CMP-1090", "Configuration Management Plan (Block 1 -> 1.1)", "Configuration Management Plan", "v3.0", "In review", "Ingrid Solberg", "2027-03-20", "## Block 1.1 CCB Baseline\n- Tracks firmware updates across MC-FW 4.3.0, SBC-FW 2.1.0, PNG-FW 6.1.1, and TDR-FW 8.3.0."),
        ("pln-4", "PRG-1090", "CONMON-1090", "Continuous Monitoring Strategy", "ConMon Plan", "v2.0", "Approved", "Priya Raghavan", "2027-04-10", "## Ongoing Authorization\n- 14 scheduled ConMon checks spanning weekly ACAS scans, monthly STIGs, quarterly RBAC & audit reviews, and annual cyber resiliency drills."),
    ];
    for (id, pid, code, title, ptype, ver, st, owner, rdue, content) in plans {
        tx.execute(
            "INSERT OR IGNORE INTO security_plans (id, program_id, code, title, plan_type, version, status, owner, review_due, content, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![id, pid, code, title, ptype, ver, st, owner, rdue, content, ts],
        )?;
    }

    let policies = [
        ("pol-1", "PRG-1090", "POL-IDP-01", "Inherited Identity & Hardware MFA Policy", "Access Control", json!(["AC-2", "IA-2", "IA-2(2)"]).to_string(), "Effective", "Priya Raghavan", "2027-04-01", "Enforces PRG-1013 idp-core PIV/CAC hardware authentication across ground and flightline maintenance interfaces."),
        ("pol-2", "PRG-1090", "POL-VULN-02", "SBOM & Vulnerability SLA Policy", "Flaw Remediation", json!(["RA-5", "SI-2", "CM-6"]).to_string(), "Effective", "Joel Barrantes", "2027-05-01", "Requires CycloneDX SBOM checks and 15d Critical / 30d High remediation."),
        ("pol-3", "PRG-1090", "POL-RESIL-03", "Cyber Resiliency & Separation Kernel Policy", "Cyber Resiliency", json!(["SA-24", "SC-29(1)", "SC-34"]).to_string(), "Effective", "Ingrid Solberg", "2027-02-15", "Mandates measured ROM boot and ARINC-653 partition isolation across Mission Computing."),
    ];
    for (id, pid, code, title, cat, ctls, st, owner, nrev, sum) in policies {
        tx.execute(
            "INSERT OR IGNORE INTO policies (id, program_id, code, title, category, mapped_controls, status, owner, next_review, summary, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![id, pid, code, title, cat, ctls, st, owner, nrev, sum, ts],
        )?;
    }

    // 13. ConMon Checks (WS-X90 schedule), Cyber T&E & MITRE ATT&CK Techniques (Supabase showcase)
    let conmon = [
        ("cm-1", "PRG-1090", "CMN-01", "Monthly ACAS Vulnerability Scan (SBOM + Hosts)", "Monthly", "RA-5", "Tenable ACAS", "2026-11-12", "2026-12-12", "Attention", "Joel Barrantes"),
        ("cm-2", "PRG-1090", "CMN-02", "Monthly RHEL 9 STIG Check (Blocked on LRU-010 window)", "Monthly", "CM-6", "DISA STIG Viewer", "2026-11-05", "2026-12-05", "Attention", "Ingrid Solberg"),
        ("cm-3", "PRG-1090", "CMN-03", "Monthly POA&M Milestone & Condition Review", "Monthly", "CA-5", "Program Board", "2026-11-10", "2026-12-10", "Pass", "Ray Colston"),
        ("cm-4", "PRG-1090", "CMN-04", "Quarterly Privileged Account & IDP-CORE Sync", "Quarterly", "AC-2", "PRG-1013 idp-core", "2026-10-01", "2027-01-01", "Pass", "Priya Raghavan"),
        ("cm-5", "PRG-1090", "CMN-05", "Quarterly WORM Audit Sampling & Traffic Baseline", "Quarterly", "SI-4(13)", "LRU-018 SLC 4.3.0", "2026-10-15", "2027-01-15", "Pass", "Victor Amsel"),
        ("cm-6", "PRG-1090", "CMN-06", "Quarterly Block 1.1 Hardware/Firmware CCB Audit", "Quarterly", "CM-2", "CFG-REPO 2.9.0", "2026-10-20", "2027-01-20", "Pass", "Ingrid Solberg"),
        ("cm-7", "PRG-1090", "CMN-07", "Annual Cyber Resiliency & Safe-Mode Exercise", "Annual", "SA-24", "SIL Test Rig", "2026-08-21", "2027-08-21", "Pass", "Amara Bell"),
        ("cm-8", "PRG-1090", "CMN-08", "Annual Contingency Whole-Article Failover Test", "Annual", "CP-4", "SIL Test Rig", "2026-06-25", "2027-06-25", "Pass", "Amara Bell"),
    ];
    for (id, pid, code, title, freq, ctl, src, lr, nd, res, owner) in conmon {
        tx.execute(
            "INSERT OR IGNORE INTO conmon_checks (id, program_id, code, title, frequency, control_code, automation_source, last_run, next_due, result, owner)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![id, pid, code, title, freq, ctl, src, lr, nd, res, owner],
        )?;
    }

    let cyber_te = [
        ("cte-1", "PRG-1090", "CTE-P3", "Phase 3 · Initial Authorization SCA & CVI", "WS-X90 Block 1 Security Verification", "CVI", "Completed", "D. Okafor", "2026-08-03 → 2026-08-21", 6, "Assessed 74 controls across SUB-01..SUB-06 establishing Block 1 ATO with Conditions."),
        ("cte-2", "PRG-1090", "CTE-P4", "Phase 4 · Expanded Control Set Assessment (Inc 2)", "Block 1.1 Separation & Telemetry Validation", "CVPA", "In progress", "D. Okafor", "2026-09-14 → 2026-12-04", 5, "Increment 1 published Nov 12; Increment 2 evaluating SA-24, SC-29(1), SI-4(13), and OpenSSH 9.8p1."),
        ("cte-3", "PRG-1090", "CTE-FY27", "Phase 5 · FY2027 Cooperative Vulnerability ID", "Flightline Operational Red/Blue Exercise", "AA", "Planned", "Wes Duarte", "2027-01-11 → 2027-02-05", 0, "Milestone C follow-on flightline testing of LRU-001 and LRU-019."),
        ("cte-4", "PRG-1041", "TC-0034", "Phase 5 · Atlas Mission API Adversarial Assessment", "GovCloud IL5 Payment API Penetration Test", "AA", "Completed", "D. Okafor", "2026-09-10 → 2026-09-24", 2, "Generated 120-day ATO condition findings on Mission API."),
    ];
    for (id, pid, code, phase, title, etype, st, lead, win, fc, sum) in cyber_te {
        tx.execute(
            "INSERT OR IGNORE INTO cyber_te_campaigns (id, program_id, code, phase, title, event_type, status, lead, window, findings_count, summary)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![id, pid, code, phase, title, etype, st, lead, win, fc, sum],
        )?;
    }

    let threats = [
        ("thr-1", "PRG-1090", "T1133", "Initial Access", "External Remote Maintenance & Bastion Services", "Medium", "High", json!(["AC-17", "IA-2(2)", "SI-2"]).to_string(), "Partially mitigated", "OpenSSH 9.8p1 upgrade + LRU-019 flightline MFA rollout close remote & portable vectors."),
        ("thr-2", "PRG-1090", "T1200", "Initial Access", "Hardware Additions via Unsealed Maintenance Connector", "Low", "High", json!(["SC-7(14)", "PE-3"]).to_string(), "Partially mitigated", "FND-020 hardware tamper seal scheduled on LRU-014."),
        ("thr-3", "PRG-1090", "T1542", "Persistence", "Pre-OS Boot / Unsigned Firmware Implant", "Low", "Critical", json!(["SC-34", "CM-2", "SA-10"]).to_string(), "Mitigated", "Secure Boot Controller (SBC-FW 2.1.0) measures every partition on startup."),
        ("thr-4", "PRG-1090", "T1078", "Privilege Escalation", "Valid Accounts on Flightline & Management Planes", "Medium", "High", json!(["AC-2", "AC-2(7)", "IA-2"]).to_string(), "Mitigated", "PRG-1013 idp-core hardware CAC/MFA enforced on LRU-013 and LRU-014."),
        ("thr-5", "PRG-1090", "T1552", "Credential Access", "Unsecured Credentials in Legacy Telemetry Scripts", "Low", "High", json!(["IA-5", "SC-12"]).to_string(), "Mitigated", "FIPS 140-3 cert #4812 HSM key custody across CSM-FW 3.4.2."),
        ("thr-6", "PRG-1090", "T1048", "Exfiltration", "Exfiltration Over Alternative Protocol / Unprofiled Bus", "Medium", "High", json!(["SI-4(13)", "SC-7(22)"]).to_string(), "Partially mitigated", "SLC 4.3.0 rule set 3.6 profiles outbound mission phase traffic (REQ-262)."),
        ("thr-7", "PRG-1090", "T1070", "Defense Evasion", "Indicator Removal & Audit Key Manipulation", "Low", "Critical", json!(["AU-9", "AU-10"]).to_string(), "Partially mitigated", "WORM log store on LRU-018 protected by HSM custody; AU-10 signing chain tracked in FND-025."),
        ("thr-8", "PRG-1090", "T1195", "Initial Access", "Supply Chain Compromise in Third-Party Libraries", "Medium", "Critical", json!(["RA-5", "SI-2", "CM-2"]).to_string(), "Partially mitigated", "CycloneDX 1.5 SBOMs caught CVE-2024-6387; remediated via CMP-X800-MC v2.0."),
    ];
    for (id, pid, mid, tac, name, lik, imp, ctls, st, notes) in threats {
        tx.execute(
            "INSERT OR IGNORE INTO threat_techniques (id, program_id, mitre_id, tactic, name, likelihood, impact, mapped_controls, mitigation_status, notes)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, pid, mid, tac, name, lik, imp, ctls, st, notes],
        )?;
    }

    // 14. Authorization Packages across all 9 Programs + 5 Package Room Shares + SIA Loop
    let auth_pkgs = [
        ("PRG-1090-auth-pkg", "PRG-1090", "ATO with Conditions", "ATO with Conditions", "R. Calloway", "Recommend ATO with Conditions (Clear POAM-001/002 before Milestone C)", "2026-09-18", "2029-09-17", "Remediate CVE-2024-6387 (CMP-X800-MC v2.0) and flightline Maintenance Laptop MFA ahead of Milestone C (Dec 10).", 86),
        ("PRG-1041-auth-pkg", "PRG-1041", "ATO with Conditions", "ATO with Conditions", "R. Calloway", "Approve 36-Month ATO with 120-Day API Condition", "2026-10-02", "2029-10-01", "Remediate adversarial assessment mission API findings within 120 days.", 89),
        ("PRG-1028-auth-pkg", "PRG-1028", "ATO", "Authorized", "R. Calloway", "Approve ATO (3-Year Term)", "2026-02-14", "2029-02-14", "Maintain quarterly AWS Commercial ConMon posture.", 95),
        ("PRG-1013-auth-pkg", "PRG-1013", "ATO", "Authorized", "R. Calloway", "Approve Common Control Provider ATO", "2025-11-03", "2028-11-03", "Publish inheritance SLA metrics for 15 shared AC/IA/SC controls.", 97),
        ("PRG-1007-auth-pkg", "PRG-1007", "ATO", "In Preparation", "R. Calloway", "Pending Assessment", "", "", "Compiling Low-baseline mobile enclave narratives.", 48),
        ("PRG-0994-auth-pkg", "PRG-0994", "ATO Renewal", "Denied", "R. Calloway", "Do Not Authorize — EOS Operating System", "2023-06-01", "2026-05-31", "Denied 2026-06-12: Operating system reached end-of-support with no compensating controls. Migrate billing to PRG-1041 Atlas.", 34),
        ("PRG-2101-auth-pkg", "PRG-2101", "ATO", "In Review", "R. Calloway", "Recommend Approval (Minor OBS-113 Condition)", "2026-11-12", "", "Submitted to AO board awaiting signature for X800 Config A Rail fielding.", 91),
        ("PRG-2102-auth-pkg", "PRG-2102", "ATO", "In Assessment", "R. Calloway", "Pending Increment 1 SAR", "", "", "Finalizing LC-PDU and PS-RSR testing.", 74),
        ("PRG-2201-auth-pkg", "PRG-2201", "ATO", "In Assessment", "R. Calloway", "Pending Vehicle SATCOM Testing", "", "", "Completing CN-SAT audit offload testing.", 78),
    ];
    for (id, pid, dtype, dst, ao, sca, ion, exp, cond, pct) in auth_pkgs {
        tx.execute(
            "INSERT OR REPLACE INTO authorization_packages (id, program_id, decision_type, decision_status, ao_name, sca_recommendation, issued_on, expires_on, conditions, readiness_pct, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![id, pid, dtype, dst, ao, sca, ion, exp, cond, pct, ts],
        )?;
    }

    let shares = [
        ("acc-01", "PRG-1090", "NAVWAR Independent SCA (D. Okafor)", "d.okafor@navwar.mil", "Full Package + Increment 2 SAR & Raw Evidence", "2027-06-01", "Active", "Joel Barrantes"),
        ("acc-02", "PRG-1090", "NAVWAR SCA Verification Team (A. Whitfield)", "a.whitfield@navwar.mil", "Assessment Evidence & DISA STIG Checklists", "2027-03-01", "Active", "Priya Raghavan"),
        ("acc-03", "PRG-1090", "PEO Digital Authorizing Official (R. Calloway)", "r.calloway@equinox.mil", "AO Executive Decision Package (SSP + SAR + POA&M)", "2029-09-17", "Active", "Joel Barrantes"),
        ("acc-04", "PRG-1090", "PEO Digital AODR Office (M. Prieto)", "m.prieto@peodigital.mil", "ConMon Status, Risks & POA&M Conditions", "2027-09-16", "Active", "Ray Colston"),
        ("acc-05", "PRG-1090", "Defense Counterintelligence & Security Agency (H. Zheng)", "h.zheng@dcsa.mil", "Read-Only Enclave Boundary & SCRM Package", "2027-01-31", "Active", "Joel Barrantes"),
    ];
    for (id, pid, org, email, scope, exp, st, by) in shares {
        tx.execute(
            "INSERT OR IGNORE INTO package_shares (id, program_id, recipient_org, recipient_email, access_scope, expires_on, status, created_by, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, pid, org, email, scope, exp, st, by, ts],
        )?;
    }

    let changes = [
        ("chg-1", "PRG-1090", "CHG-2026-14", "Adopt CMP-X800-MC v2.0 (OpenSSH 9.8p1) across Block 1.1 Mission Computer", "Component Offer / Patch", "Significant", json!(["SI-2", "RA-5", "CM-2"]).to_string(), "Pending SIA", "Ingrid Solberg", "Resolves CVE-2024-6387; requires ISSM SIA sign-off prior to Milestone C.", "2026-11-15"),
        ("chg-2", "PRG-1090", "CHG-2026-11", "Deploy PNG-FW 6.1.1 separate domain VLANs on LRU-007", "Architecture / Network", "Minor", json!(["SC-7", "SC-7(22)", "CM-6"]).to_string(), "Approved (No Re-ATO)", "Joel Barrantes", "Improves cross-domain isolation; recorded in SSP Rev 3.", "2026-11-10"),
    ];
    for (id, pid, code, title, ctype, imp, ctls, sst, an, note, rep) in changes {
        tx.execute(
            "INSERT OR IGNORE INTO change_impacts (id, program_id, code, title, change_type, impact_level, affected_controls, sia_status, analyst, decision_note, reported_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
            params![id, pid, code, title, ctype, imp, ctls, sst, an, note, rep, ts],
        )?;
    }

    Ok(())
}
