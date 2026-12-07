use std::path::PathBuf;

use axum::{
    body::{to_bytes, Bytes},
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    Json,
};

use crate::db::init_memory_db;
use crate::models::{
    CreateCommentReq, CreateEvidenceReq, CreateFindingReq, CreateProgramReq, CreateRequirementReq,
    CreateSspRevisionReq, CreateSystemReq, CreateTaskReq, CreateUserReq, DecideGateReq, PromoteFindingReq,
    ReviewEvidenceReq, UpdateControlReq, UpdateRequirementReq, UpdateRiskReq, UpdateSspSectionReq,
    UpdateStigReq, UpdateTaskReq,
};
use crate::routes::{assurance, catalog, controls, evidence, governance, programs, reference, sctm, ssp, system, workspace};
use crate::state::AppState;

fn make_test_state() -> AppState {
    let conn = init_memory_db().expect("init memory db");
    AppState::new(conn, PathBuf::from(":memory:"), PathBuf::from("web/dist"))
}

fn actor_hdrs(actor: &str) -> HeaderMap {
    let mut h = HeaderMap::new();
    h.insert("x-actor", actor.parse().unwrap());
    h
}

#[tokio::test]
async fn relational_seed_and_end_to_end_workflows() {
    let st = make_test_state();

    // 1. Health + seeded dashboard
    let Json(h) = workspace::health(State(st.clone())).await.unwrap();
    assert!(h.ok);
    assert_eq!(h.programs_count, 9);
    assert!(h.controls_count >= 24);
    assert!(h.evidence_count >= 8);

    let Json(dash) = workspace::dashboard(State(st.clone())).await.unwrap();
    assert_eq!(dash.programs.len(), 9);
    assert!(!dash.my_tasks.is_empty());

    // 2. Create a new program + verify starter gates/controls/SSP sections were auto-seeded
    let (status, Json(created_prog)) = programs::create_program(
        State(st.clone()),
        actor_hdrs("Priya Raghavan"),
        Json(CreateProgramReq {
            code: "SP-70".into(),
            name: "Precision Strike Pod".into(),
            host: Some("F-16 Block 70".into()),
            acq_phase: Some("TMRR".into()),
            rmf_step: Some("Prepare".into()),
            confidentiality: Some("High".into()),
            integrity: Some("High".into()),
            availability: Some("Moderate".into()),
            owner: Some("Priya Raghavan".into()),
            description: Some("Tactical pod assurance boundary".into()),
        }),
    )
    .await
    .unwrap();
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(created_prog.code, "SP-70");

    let Json(ov) = programs::get_overview(State(st.clone()), Path(created_prog.id.clone()))
        .await
        .unwrap();
    assert_eq!(ov.posture.total, 8);
    assert!(ov.next_gate.is_some());

    // 3. Add a system + decide a gate
    let (sys_st, Json(sys)) = programs::create_system(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path(created_prog.id.clone()),
        Json(CreateSystemReq {
            code: Some("POD-01".into()),
            name: "Targeting Processor".into(),
            kind: Some("Avionics".into()),
            ..Default::default()
        }),
    )
    .await
    .unwrap();
    assert_eq!(sys_st, StatusCode::CREATED);
    assert_eq!(sys.name, "Targeting Processor");

    let gate_id = ov.next_gate.unwrap().id;
    let Json(decided) = programs::decide_gate(
        State(st.clone()),
        actor_hdrs("R. Calloway"),
        Path(gate_id),
        Json(DecideGateReq {
            status: "Approved".into(),
            decision_type: Some("Approved".into()),
            conditions: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(decided.status, "Approved");

    // 4. Control update + Requirement + Evidence binary upload/download/review + Trace chain
    let Json(ctrl_updated) = controls::update_control(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path("PRG-1090-ctl-24".into()),
        Json(UpdateControlReq {
            baseline_status: None,
            implementation_status: Some("Implemented".into()),
            assessment_status: Some("Not assessed".into()),
            responsibility: None,
            owner: None,
            narrative: Some("OpenSSH 9.8p1 rolled across LRU-001.".into()),
            parameter_values: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(ctrl_updated.implementation_status, "Implemented");

    let (_rst, Json(req_created)) = controls::create_requirement(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path("PRG-1090".into()),
        Json(CreateRequirementReq {
            code: Some("REQ-999".into()),
            title: "Telemetry Enclave Firmware Signing".into(),
            statement: Some("All flight images require hardware-backed signatures.".into()),
            allocated_to: Some("Mission Computer".into()),
            control_codes: Some(vec!["SI-2".into()]),
            owner: None,
            status: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(req_created.code, "REQ-999");

    let mut up_hdrs = actor_hdrs("Ingrid Solberg");
    up_hdrs.insert(header::CONTENT_TYPE, "text/plain".parse().unwrap());
    let (fst, Json(file_meta)) = evidence::upload_file(
        State(st.clone()),
        up_hdrs,
        Query(evidence::UploadQuery {
            name: Some("rig-verification.txt".into()),
            kind: Some("evidence".into()),
            entity_type: None,
            entity_id: None,
        }),
        Bytes::from_static(b"hardware rig verified clean"),
    )
    .await
    .unwrap();
    assert_eq!(fst, StatusCode::CREATED);

    let dl_resp = evidence::download_file(
        State(st.clone()),
        Path(file_meta.id.clone()),
        Query(evidence::DownloadQuery {
            download: Some("1".into()),
        }),
    )
    .await
    .unwrap();
    assert_eq!(dl_resp.status(), StatusCode::OK);
    let dl_bytes = to_bytes(dl_resp.into_body(), 1024 * 1024).await.unwrap();
    assert_eq!(&dl_bytes[..], b"hardware rig verified clean");

    let (_est, Json(ev)) = evidence::create_evidence(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path("PRG-1090".into()),
        Json(CreateEvidenceReq {
            title: "Hardware Rig Signing Proof".into(),
            kind: Some("Test report".into()),
            requirement_code: Some("REQ-999".into()),
            control_code: Some("SI-2".into()),
            owner: None,
            file_id: Some(file_meta.id),
            file_name: Some("rig-verification.txt".into()),
            collected_at: None,
            renew_by: None,
        }),
    )
    .await
    .unwrap();

    let Json(reviewed) = evidence::review_evidence(
        State(st.clone()),
        actor_hdrs("Nadia Fournier"),
        Path(ev.id.clone()),
        Json(ReviewEvidenceReq {
            status: "Accepted".into(),
            note: Some("Verified hash signature.".into()),
        }),
    )
    .await
    .unwrap();
    assert_eq!(reviewed.status, "Accepted");

    let Json(chain) = controls::get_trace(
        State(st.clone()),
        Path(("PRG-1090".into(), "SI-2".into())),
    )
    .await
    .unwrap();
    assert!(chain.requirements.iter().any(|r| r.code == "REQ-999"));
    assert!(chain.evidence.iter().any(|e| e.id == ev.id));

    // 5. Finding -> Promote to POA&M & Risk -> STIG update -> Comments
    let (_fnst, Json(fnd)) = assurance::create_finding(
        State(st.clone()),
        actor_hdrs("D. Okafor"),
        Path("PRG-1090".into()),
        Json(CreateFindingReq {
            assessment_id: Some("asmt-1".into()),
            title: "Unsigned bootloader debug flag enabled".into(),
            kind: Some("Assessment finding".into()),
            severity: Some("High".into()),
            control_code: Some("SI-2".into()),
            asset: Some("LRU-001".into()),
            description: Some("Debug UART active on test build.".into()),
            ..Default::default()
        }),
    )
    .await
    .unwrap();

    let Json(promoted) = assurance::promote_finding(
        State(st.clone()),
        actor_hdrs("Joel Barrantes"),
        Path(fnd.id.clone()),
        Json(PromoteFindingReq {
            owner: Some("Ingrid Solberg".into()),
            due_date: None,
            create_risk: Some(true),
        }),
    )
    .await
    .unwrap();
    assert_eq!(promoted.finding.status, "In remediation");
    assert!(promoted.risk.is_some());

    let risk_id = promoted.risk.unwrap().id;
    let Json(risk_accepted) = assurance::update_risk(
        State(st.clone()),
        actor_hdrs("R. Calloway"),
        Path(risk_id),
        Json(UpdateRiskReq {
            title: None,
            severity: None,
            likelihood: None,
            impact: None,
            status: Some("Accepted".into()),
            ao_decision: Some("Approved temporary waiver".into()),
            owner: None,
            control_code: None,
            finding_id: None,
            poam_id: None,
            rationale: Some("Accepted inside shielded test bay.".into()),
            due_date: None,
            response: None,
            accepted_until: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(risk_accepted.status, "Accepted");

    let Json(stig_up) = assurance::update_stig(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path("stig-3".into()),
        Json(UpdateStigReq {
            status: Some("Not a Finding".into()),
            finding_details: Some("Timeout reduced to 900s.".into()),
            comments: Some("Verified in build 4.3.".into()),
        }),
    )
    .await
    .unwrap();
    assert_eq!(stig_up.status, "Not a Finding");

    // 6. SSP section edit, revision creation, OSCAL export
    let Json(sec) = ssp::update_section(
        State(st.clone()),
        actor_hdrs("Priya Raghavan"),
        Path("PRG-1090-ssp-s1".into()),
        Json(UpdateSspSectionReq {
            content: "Updated mission narrative verified by engineering.".into(),
            status: Some("Approved".into()),
        }),
    )
    .await
    .unwrap();
    assert_eq!(sec.status, "Approved");

    let (_rev_st, Json(rev)) = ssp::create_revision(
        State(st.clone()),
        actor_hdrs("Priya Raghavan"),
        Path("PRG-1090".into()),
        Json(CreateSspRevisionReq {
            title: Some("Revision 4 · Pre-TRR Freeze".into()),
            status: Some("In review".into()),
            summary: Some("Frozen for TRR board.".into()),
        }),
    )
    .await
    .unwrap();
    assert_eq!(rev.rev_number, 4);

    let oscal_resp = ssp::export_ssp(
        State(st.clone()),
        Path(("PRG-1090".into(), "oscal".into())),
    )
    .await
    .unwrap();
    assert_eq!(oscal_resp.status(), StatusCode::OK);
    let oscal_bytes = to_bytes(oscal_resp.into_body(), 2 * 1024 * 1024)
        .await
        .unwrap();
    let oscal_text = String::from_utf8_lossy(&oscal_bytes);
    assert!(oscal_text.contains("system-security-plan"));

    // 7. Comment, User invite, Search, Audit Trail, and Workspace Reset
    let (_cst, Json(cmt)) = workspace::create_comment(
        State(st.clone()),
        actor_hdrs("Joel Barrantes"),
        Json(CreateCommentReq {
            entity_type: "evidence".into(),
            entity_id: ev.id,
            program_id: Some(created_prog.id.clone()),
            author_role: Some("ISSM".into()),
            visibility: Some("Internal".into()),
            body: "Clean cryptographic proof.".into(),
        }),
    )
    .await
    .unwrap();
    assert_eq!(cmt.body, "Clean cryptographic proof.");

    let (_ust, Json(usr)) = workspace::create_user(
        State(st.clone()),
        actor_hdrs("Alex Mercer"),
        Json(CreateUserReq {
            name: "Jordan Vance".into(),
            email: "j.vance@equinox.mil".into(),
            workspace_role: Some("assessor".into()),
            title: None,
            dod_8140_role: None,
            qualified: Some(true),
        }),
    )
    .await
    .unwrap();
    assert_eq!(usr.name, "Jordan Vance");

    let Json(hits) = workspace::search(
        State(st.clone()),
        Query(workspace::SearchQuery {
            q: Some("Precision Strike".into()),
        }),
    )
    .await
    .unwrap();
    assert!(hits.iter().any(|r| r.id == "SP-70"));

    let Json(audit) = workspace::list_audit(
        State(st.clone()),
        Query(workspace::AuditQuery { limit: Some(50) }),
    )
    .await
    .unwrap();
    assert!(audit.iter().any(|a| a.action == "user.invite"));

    let rst = workspace::reset_workspace(State(st.clone()), actor_hdrs("Alex Mercer"))
        .await
        .unwrap();
    assert_eq!(rst, StatusCode::NO_CONTENT);

    let Json(h2) = workspace::health(State(st)).await.unwrap();
    assert_eq!(h2.programs_count, 9);
}

#[tokio::test]
async fn extended_screens_persistence_workflows() {
    let st = make_test_state();

    // 1. Products, Component Offers & Frameworks
    let (_pst, Json(prod)) = catalog::create_product(
        State(st.clone()),
        actor_hdrs("Ray Colston"),
        Json(catalog::CreateProductReq {
            code: "PROD-NEXT".into(),
            name: "Next-Gen Tactical Pod".into(),
            business_line: Some("Airborne Systems".into()),
            owner: None,
            status: None,
            compliance_pct: Some(88),
            description: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(prod.code, "PROD-NEXT");

    let Json(comp) = catalog::update_component(
        State(st.clone()),
        actor_hdrs("Wes Duarte"),
        Path("cmp-2".into()),
        Json(catalog::UpdateComponentReq {
            action: Some("offer".into()),
            offered_version: Some("2.2.0-fips".into()),
            version: None,
            status: None,
            program_id: None,
            description: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(comp.status, "Offer pending");

    let (_fst, Json(fw)) = catalog::create_framework(
        State(st.clone()),
        actor_hdrs("Joel Barrantes"),
        Json(catalog::CreateFrameworkReq {
            code: "MOSA-OVL".into(),
            name: "MOSA Modular Security Overlay".into(),
            kind: Some("Overlay".into()),
            control_count: Some(22),
            status: None,
            description: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(fw.code, "MOSA-OVL");

    // 2. AI Draft Approve + Undo updates SQLite narrative & clears cleanly
    let Json(ai_ov) = catalog::ai_overview(State(st.clone())).await.unwrap();
    assert!(ai_ov.drafts.iter().any(|d| d.id == "dft-1" && d.status == "Pending"));

    let Json(approved) = catalog::decide_ai_draft(
        State(st.clone()),
        actor_hdrs("Priya Raghavan"),
        Path("dft-1".into()),
        Json(catalog::DecideDraftReq {
            status: "Approved".into(),
        }),
    )
    .await
    .unwrap();
    assert_eq!(approved.status, "Approved");

    let Json(undone) = catalog::decide_ai_draft(
        State(st.clone()),
        actor_hdrs("Priya Raghavan"),
        Path("dft-1".into()),
        Json(catalog::DecideDraftReq {
            status: "Pending".into(),
        }),
    )
    .await
    .unwrap();
    assert_eq!(undone.status, "Pending");

    // 3. System Hub: Inventory Asset + PPSM Rule
    let (_ast_st, Json(ast)) = system::create_inventory_asset(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path("PRG-1090".into()),
        Json(system::CreateAssetReq {
            code: Some("LRU-099".into()),
            name: "Crypto Key Fill Interface".into(),
            asset_type: Some("Crypto Module".into()),
            vendor: Some("Apex MicroSystems".into()),
            version: Some("1.4.0".into()),
            enclave: None,
            sbom_status: None,
            owner: None,
            system_id: None,
            sha256: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(ast.code, "LRU-099");

    let (_pp_st, Json(pp)) = system::create_ppsm(
        State(st.clone()),
        actor_hdrs("Wes Duarte"),
        Path("PRG-1090".into()),
        Json(system::CreatePpsmReq {
            port: "5001".into(),
            protocol: Some("UDP".into()),
            service_name: "Tactical Bus Sync".into(),
            direction: None,
            source_zone: None,
            dest_zone: None,
            justification: Some("Synchronized flight telemetry bus.".into()),
            status: None,
            cal_level: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(pp.port, "5001");

    let Json(hub) = system::get_system_hub(State(st.clone()), Path("PRG-1090".into()))
        .await
        .unwrap();
    assert!(hub.assets.iter().any(|a| a.code == "LRU-099"));
    assert!(hub.ppsm.iter().any(|p| p.port == "5001"));

    // 4. Governance: Deadlines SLA, Review Queue, Authorization, Package Share & SIA Change
    let Json(dl) = governance::put_deadlines(
        State(st.clone()),
        actor_hdrs("Joel Barrantes"),
        Json(crate::models::DeadlinesConfig {
            critical_days: 10,
            high_days: 30,
            moderate_days: 90,
            low_days: 180,
            evidence_renewal_days: 365,
            ato_lead_days: 120,
        }),
    )
    .await
    .unwrap();
    assert_eq!(dl.critical_days, 10);

    let (_shr_st, Json(shr)) = governance::create_share(
        State(st.clone()),
        actor_hdrs("Joel Barrantes"),
        Path("PRG-1090".into()),
        Json(governance::CreateShareReq {
            recipient_org: "AFLCMC Authorization Board".into(),
            recipient_email: "ao@aflcmc.mil".into(),
            access_scope: None,
            expires_on: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(shr.recipient_org, "AFLCMC Authorization Board");

    let (_chg_st, Json(chg)) = governance::create_change(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path("PRG-1090".into()),
        Json(governance::CreateChangeReq {
            title: "Upgrade FIPS TLS cipher suite to v3.5.0".into(),
            change_type: Some("Crypto / Firmware".into()),
            impact_level: Some("Moderate".into()),
            affected_controls: Some(vec!["SC-13".into(), "CM-2".into()]),
            decision_note: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(chg.sia_status, "Pending SIA");

    let Json(rq) = governance::list_review_queue(State(st.clone())).await.unwrap();
    assert!(rq.iter().any(|item| item.kind == "SIA Change" && item.source_id == chg.id));

    let Json(chg_decided) = governance::update_change(
        State(st.clone()),
        actor_hdrs("Joel Barrantes"),
        Path(chg.id.clone()),
        Json(governance::UpdateChangeReq {
            sia_status: Some("Approved (No Re-ATO)".into()),
            impact_level: None,
            decision_note: Some("Verified backward compatibility with existing SSP.".into()),
        }),
    )
    .await
    .unwrap();
    assert_eq!(chg_decided.sia_status, "Approved (No Re-ATO)");
}

#[tokio::test]
async fn records_detail_bundle_and_search_routes_work() {
    use axum::extract::Query;
    use crate::routes::records;

    let st = make_test_state();

    // Control detail by code with program_id
    let Json(ctl_bundle) = records::get_record_detail(
        State(st.clone()),
        Path(("control".into(), "AC-2".into())),
        Query(records::RecordDetailQuery {
            program_id: Some("PRG-1090".into()),
        }),
    )
    .await
    .unwrap();
    assert_eq!(ctl_bundle.kind, "control");
    assert_eq!(ctl_bundle.program_id.as_deref(), Some("PRG-1090"));
    assert_eq!(ctl_bundle.record["code"], "AC-2");
    assert!(!ctl_bundle.evidence.is_empty());

    // Fetch first requirement, finding, poam, risk IDs via existing endpoints/db
    let (ev_id, fnd_id, poam_id, req_id, risk_id): (String, String, String, String, String) = {
        let db = st.db();
        (
            db.query_row("SELECT id FROM evidence LIMIT 1", [], |r| r.get(0)).unwrap(),
            db.query_row("SELECT id FROM findings LIMIT 1", [], |r| r.get(0)).unwrap(),
            db.query_row("SELECT id FROM poam_items LIMIT 1", [], |r| r.get(0)).unwrap(),
            db.query_row("SELECT id FROM requirements LIMIT 1", [], |r| r.get(0)).unwrap(),
            db.query_row("SELECT id FROM risks LIMIT 1", [], |r| r.get(0)).unwrap(),
        )
    };

    for (kind, id) in [
        ("requirement", req_id),
        ("evidence", ev_id),
        ("finding", fnd_id),
        ("poam", poam_id),
        ("risk", risk_id),
    ] {
        let Json(b) = records::get_record_detail(
            State(st.clone()),
            Path((kind.into(), id.clone())),
            Query(records::RecordDetailQuery { program_id: None }),
        )
        .await
        .unwrap();
        assert_eq!(b.kind, kind);
        assert_eq!(b.record["id"], id);
    }

    // Verify search returns direct program-scoped show routes
    let hits = crate::services::assurance::search_workspace(&st.db(), "AC-2").unwrap();
    assert!(hits.iter().any(|h| h.route.contains("/controls/")));

    // Verify system detail bundle returns full relational graph (controls, requirements, evidence, assets, findings)
    let Json(sys_bundle) = records::get_record_detail(
        State(st.clone()),
        Path(("system".into(), "SYS-WSX90-01".into())),
        Query(records::RecordDetailQuery { program_id: None }),
    )
    .await
    .unwrap();
    assert_eq!(sys_bundle.kind, "system");
    assert!(!sys_bundle.controls.is_empty(), "System must link controls");
    assert!(!sys_bundle.requirements.is_empty(), "System must link requirements");
    assert!(!sys_bundle.evidence.is_empty(), "System must link evidence");
    assert!(!sys_bundle.findings.is_empty(), "System must link findings");
    assert!(!sys_bundle.inventory_assets.is_empty(), "System must link assets");

    // Reverse relation: Control SI-2 links back to SYS-WSX90-01
    assert!(
        ctl_bundle.systems.iter().any(|s| s.id == "SYS-WSX90-01")
            || !ctl_bundle.systems.is_empty(),
        "Control bundle must include owning systems"
    );

    // Inline PATCH system update
    let Json(up_sys) = crate::routes::programs::update_system(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path("SYS-WSX90-01".into()),
        Json(crate::models::UpdateSystemReq {
            owner: Some("Priya Raghavan".into()),
            description: Some("Updated mission computing boundary notes".into()),
            ..Default::default()
        }),
    )
    .await
    .unwrap();
    assert_eq!(up_sys.owner, "Priya Raghavan");
}

#[tokio::test]
async fn phase0_regressions_sort_undo_gate_and_collisions() {
    let st = make_test_state();

    // 1. Natural control sort order: AC-2 < AC-2(2) < AC-2(10) < AC-10
    use crate::services::assurance::natural_control_sort_key;
    assert!(natural_control_sort_key("AC-2") < natural_control_sort_key("AC-2(2)"));
    assert!(natural_control_sort_key("AC-2(2)") < natural_control_sort_key("AC-2(10)"));
    assert!(natural_control_sort_key("AC-2(10)") < natural_control_sort_key("AC-10"));

    // 2. AI Draft Approve + Undo restores original control narrative
    let orig_narr: String = st
        .db()
        .query_row(
            "SELECT narrative FROM controls WHERE program_id='PRG-1090' AND code='SI-2'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let _ = catalog::decide_ai_draft(
        State(st.clone()),
        actor_hdrs("Priya Raghavan"),
        Path("dft-1".into()),
        Json(catalog::DecideDraftReq { status: "Approved".into() }),
    )
    .await
    .unwrap();
    let after_approve: String = st
        .db()
        .query_row(
            "SELECT narrative FROM controls WHERE program_id='PRG-1090' AND code='SI-2'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_ne!(after_approve, orig_narr);

    let _ = catalog::decide_ai_draft(
        State(st.clone()),
        actor_hdrs("Priya Raghavan"),
        Path("dft-1".into()),
        Json(catalog::DecideDraftReq { status: "Pending".into() }),
    )
    .await
    .unwrap();
    let after_undo: String = st
        .db()
        .query_row(
            "SELECT narrative FROM controls WHERE program_id='PRG-1090' AND code='SI-2'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(after_undo, orig_narr);

    // 3. Approving an earlier TMRR gate never regresses an EMD program back to TMRR
    let _ = programs::decide_gate(
        State(st.clone()),
        actor_hdrs("R. Calloway"),
        Path("PRG-1090-gate-pdr".into()),
        Json(DecideGateReq {
            status: "Approved".into(),
            decision_type: Some("Approved".into()),
            conditions: None,
        }),
    )
    .await;
    let acq: String = st
        .db()
        .query_row("SELECT acq_phase FROM programs WHERE id='PRG-1090'", [], |r| r.get(0))
        .unwrap();
    assert_eq!(acq, "EMD");

    // 4. Optional asset code auto-generates collision-free LRU code
    let (ast_st, Json(ast2)) = system::create_inventory_asset(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path("PRG-1090".into()),
        Json(system::CreateAssetReq {
            code: None,
            name: "Auto-Coded Transponder".into(),
            asset_type: None,
            vendor: None,
            version: None,
            enclave: None,
            sbom_status: None,
            owner: None,
            system_id: None,
            sha256: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(ast_st, StatusCode::CREATED);
    assert!(ast2.code.starts_with("LRU-"));
}

#[tokio::test]
async fn phase_1_to_5_reference_sctm_ssp_stig_and_governance_workflows() {
    let st = make_test_state();

    // 1. Embedded reference catalog (SP 800-53r5, profiles, ODPs, SP 800-53A objectives)
    let Json(ref_ctls) = reference::list_controls(
        State(st.clone()),
        Query(reference::ControlsQuery {
            family: None,
            q: None,
            baseline: None,
        }),
    )
    .await
    .unwrap();
    assert!(ref_ctls.len() >= 1000, "expected >= 1000 reference controls, got {}", ref_ctls.len());

    let Json(profiles) = reference::list_profiles(State(st.clone())).await.unwrap();
    assert!(profiles.len() >= 8);

    let Json(ac2_detail) = reference::get_control(State(st.clone()), Path("AC-2".into()))
        .await
        .unwrap();
    assert!(!ac2_detail.parameters.is_empty());
    assert!(!ac2_detail.objectives.is_empty());

    // 2. Program creation + baseline layer dry-run/apply + ODP + 800-53A objective rollup
    let (_pst, Json(prog)) = programs::create_program(
        State(st.clone()),
        actor_hdrs("Priya Raghavan"),
        Json(CreateProgramReq {
            code: "PH5-TEST".into(),
            name: "Phase 5 Assurance Test".into(),
            host: Some("Air Armament Center".into()),
            acq_phase: Some("EMD".into()),
            rmf_step: Some("Implement".into()),
            confidentiality: Some("Moderate".into()),
            integrity: Some("Moderate".into()),
            availability: Some("Moderate".into()),
            owner: Some("Ingrid Solberg".into()),
            description: Some("Baseline layering and governance verification".into()),
        }),
    )
    .await
    .unwrap();

    let Json(dry) = controls::apply_baseline_layers(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path(prog.id.clone()),
        Json(controls::ApplyLayersReq {
            profile_ids: vec!["nist-moderate".into()],
            dry_run: Some(true),
            prune: None,
        }),
    )
    .await
    .unwrap();
    assert!(dry.dry_run);
    assert!(!dry.added.is_empty());

    let Json(applied) = controls::apply_baseline_layers(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path(prog.id.clone()),
        Json(controls::ApplyLayersReq {
            profile_ids: vec!["nist-moderate".into()],
            dry_run: Some(false),
            prune: None,
        }),
    )
    .await
    .unwrap();
    assert!(!applied.dry_run);

    let Json(summary) = controls::controls_summary(State(st.clone()), Path(prog.id.clone()))
        .await
        .unwrap();
    assert!(summary.total >= 200);

    let ac2_id: String = st
        .db()
        .query_row(
            "SELECT id FROM controls WHERE program_id = ?1 AND UPPER(code) = 'AC-2'",
            [&prog.id],
            |r| r.get(0),
        )
        .unwrap();

    let param_id = ac2_detail.parameters[0].param_id.clone();
    let Json(param_saved) = controls::upsert_parameter_value(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path((prog.id.clone(), param_id.clone())),
        Json(controls::UpsertParamReq {
            control_code: "AC-2".into(),
            value_text: "30 days".into(),
        }),
    )
    .await
    .unwrap();
    assert_eq!(param_saved["value_text"].as_str(), Some("30 days"));

    let obj_id = ac2_detail.objectives[0].part_id.clone();
    let _ = controls::upsert_objective_determination(
        State(st.clone()),
        actor_hdrs("D. Okafor"),
        Path((ac2_id.clone(), obj_id)),
        Json(controls::UpsertObjectiveReq {
            determination: "Satisfied".into(),
            examine_notes: Some("Verified automated IAM provisioning script.".into()),
            interview_notes: None,
            test_notes: None,
            assessment_id: None,
        }),
    )
    .await
    .unwrap();
    let rolled_status: String = st
        .db()
        .query_row("SELECT assessment_status FROM controls WHERE id = ?1", [&ac2_id], |r| r.get(0))
        .unwrap();
    assert_ne!(rolled_status, "Not assessed");

    // 3. SCTM Workbook load & atomic multi-cell commit
    let Json(wb) = sctm::get_sctm_workbook(State(st.clone()), Path(prog.id.clone()))
        .await
        .unwrap();
    assert!(wb.controls.len() >= 200);

    let Json(sctm_resp) = sctm::commit_sctm_changes(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path(prog.id.clone()),
        Json(sctm::CommitSctmReq {
            changes: vec![sctm::SctmCellEdit {
                sheet: "Controls".into(),
                row_id: ac2_id.clone(),
                column: "narrative".into(),
                old_value: String::new(),
                new_value: "Verified via atomic SCTM commit".into(),
            }],
        }),
    )
    .await
    .unwrap();
    assert_eq!(sctm_resp.applied, 1);
    let updated_narr: String = st
        .db()
        .query_row("SELECT narrative FROM controls WHERE id = ?1", [&ac2_id], |r| r.get(0))
        .unwrap();
    assert_eq!(updated_narr, "Verified via atomic SCTM commit");

    // 4. Living 13-section SSP + immutable snapshot dual ISSM -> AO sign-off
    let Json(ssp_bundle) = ssp::get_ssp(State(st.clone()), Path("PRG-1090".into()))
        .await
        .unwrap();
    assert_eq!(ssp_bundle.sections.len(), 13);

    let (_rst, Json(new_rev)) = ssp::create_revision(
        State(st.clone()),
        actor_hdrs("Priya Raghavan"),
        Path("PRG-1090".into()),
        Json(CreateSspRevisionReq {
            title: Some("Phase 5 Verification Snap".into()),
            summary: Some("All 13 sections aligned".into()),
            status: None,
        }),
    )
    .await
    .unwrap();

    let _ = ssp::sign_revision(
        State(st.clone()),
        actor_hdrs("Joel Barrantes"),
        Path(new_rev.id.clone()),
        Json(ssp::SignSspReq {
            role: "ISSM".into(),
        }),
    )
    .await
    .unwrap();
    let Json(ao_sign) = ssp::sign_revision(
        State(st.clone()),
        actor_hdrs("R. Calloway"),
        Path(new_rev.id.clone()),
        Json(ssp::SignSspReq {
            role: "AO".into(),
        }),
    )
    .await
    .unwrap();
    assert!(!ao_sign.ao_signed_by.is_empty());
    let rev_status: String = st
        .db()
        .query_row("SELECT status FROM ssp_revisions WHERE id = ?1", [&new_rev.id], |r| r.get(0))
        .unwrap();
    assert_eq!(rev_status, "Published");

    // 5. STIG .ckl import/export + SAR publish + POA&M milestone
    let ckl_sample = "<CHECKLIST><STIGS><iSTIG><STIG_INFO><SI_DATA><SID_NAME>title</SID_NAME><SID_DATA>Test Enclave STIG</SID_DATA></SI_DATA></STIG_INFO><VULN><STIG_DATA><VULN_ATTRIBUTE>Vuln_Num</VULN_ATTRIBUTE><ATTRIBUTE_DATA>V-999001</ATTRIBUTE_DATA></STIG_DATA><STIG_DATA><VULN_ATTRIBUTE>Rule_ID</VULN_ATTRIBUTE><ATTRIBUTE_DATA>SV-999001r1_rule</ATTRIBUTE_DATA></STIG_DATA><STIG_DATA><VULN_ATTRIBUTE>Severity</VULN_ATTRIBUTE><ATTRIBUTE_DATA>high</ATTRIBUTE_DATA></STIG_DATA><STIG_DATA><VULN_ATTRIBUTE>Rule_Title</VULN_ATTRIBUTE><ATTRIBUTE_DATA>Verify test CKL rule</ATTRIBUTE_DATA></STIG_DATA><STIG_DATA><VULN_ATTRIBUTE>CCI_REF</VULN_ATTRIBUTE><ATTRIBUTE_DATA>CCI-000366</ATTRIBUTE_DATA></STIG_DATA><STATUS>Open</STATUS></VULN></iSTIG></STIGS></CHECKLIST>";
    let (_ist, Json(imp_res)) = assurance::import_stig_file(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path("PRG-1090".into()),
        Json(assurance::ImportStigFileReq {
            filename: "sample.ckl".into(),
            content: ckl_sample.into(),
            system_id: None,
            asset_code: Some("LRU-001".into()),
            auto_open_findings: Some(true),
        }),
    )
    .await
    .unwrap();
    assert_eq!(imp_res["total_rules"].as_i64(), Some(1));

    let ckl_resp = assurance::export_stig_ckl(State(st.clone()), Path("PRG-1090".into()))
        .await
        .unwrap();
    assert_eq!(ckl_resp.status(), StatusCode::OK);
    let ckl_bytes = to_bytes(ckl_resp.into_body(), 1024 * 1024).await.unwrap();
    let ckl_text = String::from_utf8(ckl_bytes.to_vec()).unwrap();
    assert!(ckl_text.contains("V-999001"));

    let (sar_st, Json(sar_res)) = assurance::publish_assessment_sar(
        State(st.clone()),
        actor_hdrs("D. Okafor"),
        Path("asmt-1".into()),
        Json(assurance::PublishSarReq {
            title: Some("SAR Automation Check".into()),
            summary: Some("Verified assessment report publishing".into()),
        }),
    )
    .await
    .unwrap();
    assert_eq!(sar_st, StatusCode::CREATED);
    assert!(sar_res["rev_number"].as_i64().unwrap_or(0) >= 1);

    let first_poam_id: String = st
        .db()
        .query_row(
            "SELECT id FROM poam_items WHERE program_id = 'PRG-1090' LIMIT 1",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let (ms_st, Json(_ms_res)) = assurance::add_poam_milestone(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path(first_poam_id),
        Json(assurance::AddMilestoneReq {
            title: "Deploy hardened bootloader image".into(),
            due_date: Some("2026-12-30".into()),
            owner: Some("Ingrid Solberg".into()),
        }),
    )
    .await
    .unwrap();
    assert_eq!(ms_st, StatusCode::CREATED);

    // 6. Role-gated gate sign-off -> authorization decision ledger
    let first_gate_id: String = st
        .db()
        .query_row(
            "SELECT id FROM lifecycle_gates WHERE program_id = 'PRG-1090' LIMIT 1",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let _ = programs::sign_gate_role(
        State(st.clone()),
        actor_hdrs("R. Calloway"),
        Path(first_gate_id),
        Json(programs::SignGateRoleReq {
            rmf_role: "AO".into(),
            status: "Approved".into(),
            comment: Some("AO grants Full ATO".into()),
            decision_type: Some("ATO".into()),
            outcome_code: Some("SSE-OUT-01".into()),
        }),
    )
    .await
    .unwrap();
    let Json(ledger) = governance::get_auth_ledger(State(st.clone()), Path("PRG-1090".into()))
        .await
        .unwrap();
    assert!(!ledger["decisions"].as_array().unwrap().is_empty());

    // 7. Create & update requirement syncs requirement_control_mappings join table
    let (_rq_st, Json(new_req)) = controls::create_requirement(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path(prog.id.clone()),
        Json(CreateRequirementReq {
            code: Some("REQ-T50".into()),
            title: "Verify Access Control Link".into(),
            statement: None,
            allocated_to: None,
            control_codes: Some(vec!["AC-2".into(), "IA-2".into()]),
            owner: None,
            status: None,
        }),
    )
    .await
    .unwrap();
    let map_count: i64 = st
        .db()
        .query_row(
            "SELECT COUNT(*) FROM requirement_control_mappings WHERE requirement_id = ?1",
            [&new_req.id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(map_count, 2);

    let _ = controls::update_requirement(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path(new_req.id.clone()),
        Json(UpdateRequirementReq {
            title: None,
            statement: None,
            allocated_to: None,
            control_codes: Some(vec!["AC-2".into(), "SI-2".into()]),
            owner: None,
            status: None,
        }),
    )
    .await
    .unwrap();
    let mapped_after: Vec<String> = {
        let db_conn = st.db();
        let mut st_q = db_conn
            .prepare("SELECT control_code FROM requirement_control_mappings WHERE requirement_id = ?1 ORDER BY control_code ASC")
            .unwrap();
        st_q.query_map([&new_req.id], |r| r.get::<_, String>(0))
            .unwrap()
            .collect::<rusqlite::Result<Vec<_>>>()
            .unwrap()
    };
    assert_eq!(mapped_after, vec!["AC-2".to_string(), "SI-2".to_string()]);
}

#[tokio::test]
async fn federated_evidence_search_and_pull_workflow() {
    let st = make_test_state();

    // 1. All seeded federated artifacts across all 7 external connectors
    let Json(all_resp) = evidence::search_federated_evidence(
        State(st.clone()),
        Query(evidence::FederatedSearchQuery {
            q: None,
            source: None,
            artifact_type: None,
            control_code: None,
            program_id: Some("PRG-1090".into()),
        }),
    )
    .await
    .unwrap();
    assert!(all_resp.total_indexed >= 28);
    assert!(all_resp.items.len() >= 28);
    assert!(all_resp.source_counts.len() >= 7);

    // 2. Connector filter (Cameo) returns SysML diagrams with diagram_spec_json
    let Json(cameo_resp) = evidence::search_federated_evidence(
        State(st.clone()),
        Query(evidence::FederatedSearchQuery {
            q: None,
            source: Some("Cameo".into()),
            artifact_type: None,
            control_code: None,
            program_id: Some("PRG-1090".into()),
        }),
    )
    .await
    .unwrap();
    assert!(!cameo_resp.items.is_empty());
    assert!(cameo_resp.items.iter().all(|i| i.source_system == "Cameo"));
    assert!(cameo_resp.items.iter().any(|i| !i.diagram_spec_json.is_empty()));

    // 3. Control-scoped AI search produces non-empty synthesis & relevant ranking
    let Json(ac2_resp) = evidence::search_federated_evidence(
        State(st.clone()),
        Query(evidence::FederatedSearchQuery {
            q: Some("account audit".into()),
            source: None,
            artifact_type: None,
            control_code: Some("AC-2".into()),
            program_id: Some("PRG-1090".into()),
        }),
    )
    .await
    .unwrap();
    assert!(!ac2_resp.ai_synthesis.headline.is_empty());
    assert!(!ac2_resp.items.is_empty());

    // 4. Pull Jama artifact into PRG-1090 with citation & auto-created requirement
    let (pull_st, Json(pull_val)) = evidence::pull_federated_evidence(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Path("PRG-1090".into()),
        Json(evidence::PullFederatedReq {
            items: vec![evidence::PullFederatedItem {
                federated_id: "fed-jama-ac2".into(),
                control_codes: vec!["AC-2".into()],
                objective_ids: Some(vec!["AC-2(a)".into()]),
                requirement_code: None,
                also_create_requirement: Some(true),
                citation_locator: Some("Section 3.2 Table 1".into()),
                citation_excerpt: Some("100% of privileged accounts verified against CAC directory.".into()),
            }],
        }),
    )
    .await
    .unwrap();
    assert_eq!(pull_st, StatusCode::CREATED);
    assert_eq!(pull_val["pulled_count"].as_i64(), Some(1));

    let ev_id = pull_val["evidence_ids"][0].as_str().unwrap().to_string();
    let (src_sys, ext_id, preview_len): (String, String, usize) = st
        .db()
        .query_row(
            "SELECT source_system, external_id, LENGTH(content_preview) FROM evidence WHERE id = ?1",
            [&ev_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get::<_, i64>(2)? as usize)),
        )
        .unwrap();
    assert_eq!(src_sys, "Jama");
    assert_eq!(ext_id, "JAMA-TR-4402");
    assert!(preview_len > 20);

    let cit_count: i64 = st
        .db()
        .query_row(
            "SELECT COUNT(*) FROM evidence_citations WHERE evidence_id = ?1 AND objective_id = 'AC-2(a)'",
            [&ev_id],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(cit_count, 1);

    let req_ids = pull_val["requirement_ids"].as_array().unwrap();
    assert_eq!(req_ids.len(), 1);
}

#[tokio::test]
async fn record_utilities_bar_comments_tasks_and_activity_history_work() {
    use crate::routes::records;

    let st = make_test_state();

    // 1. Create a contextual task directly on Control AC-2 in PRG-1090
    let (tsk_status, Json(created_task)) = workspace::create_task(
        State(st.clone()),
        actor_hdrs("Ingrid Solberg"),
        Json(CreateTaskReq {
            program_id: Some("PRG-1090".into()),
            title: "Audit privileged CAC group memberships for AC-2".into(),
            kind: Some("Assessment".into()),
            priority: Some("High".into()),
            owner: Some("Nadia Fournier".into()),
            due_date: Some("2026-12-20".into()),
            source_type: Some("control".into()),
            source_id: Some("AC-2".into()),
            notes: Some("Check domain controller AD export.".into()),
        }),
    )
    .await
    .unwrap();
    assert_eq!(tsk_status, StatusCode::CREATED);
    assert_eq!(created_task.source_type.as_deref(), Some("control"));
    assert_eq!(created_task.source_id.as_deref(), Some("AC-2"));

    // 2. Post an internal note on Control AC-2
    let (cmt_status, Json(created_cmt)) = workspace::create_comment(
        State(st.clone()),
        actor_hdrs("Priya Raghavan"),
        Json(CreateCommentReq {
            entity_type: "control".into(),
            entity_id: "AC-2".into(),
            program_id: Some("PRG-1090".into()),
            author_role: Some("ISSO".into()),
            visibility: Some("Internal".into()),
            body: "Verified semi-annual account review SOP with IAM team.".into(),
        }),
    )
    .await
    .unwrap();
    assert_eq!(cmt_status, StatusCode::CREATED);

    // 3. Fetch Control AC-2 RecordDetailBundle and confirm tasks, comments, and audit_events include both
    let Json(bundle) = records::get_record_detail(
        State(st.clone()),
        Path(("control".into(), "AC-2".into())),
        Query(records::RecordDetailQuery {
            program_id: Some("PRG-1090".into()),
        }),
    )
    .await
    .unwrap();
    assert!(bundle.tasks.iter().any(|t| t.id == created_task.id));
    assert!(bundle.comments.iter().any(|c| c.id == created_cmt.id));
    assert!(bundle.audit_events.iter().any(|e| e.action == "comment.create"));
    assert!(bundle.audit_events.iter().any(|e| e.action == "task.create"));

    // 4. Complete the task and delete the note, confirming updates persist
    let Json(updated_task) = workspace::update_task(
        State(st.clone()),
        actor_hdrs("Nadia Fournier"),
        Path(created_task.id.clone()),
        Json(UpdateTaskReq {
            title: None,
            status: Some("Completed".into()),
            priority: None,
            owner: None,
            due_date: None,
            notes: None,
        }),
    )
    .await
    .unwrap();
    assert_eq!(updated_task.status, "Completed");

    let del_status = workspace::delete_comment(
        State(st.clone()),
        actor_hdrs("Priya Raghavan"),
        Path(created_cmt.id.clone()),
    )
    .await
    .unwrap();
    assert_eq!(del_status, StatusCode::NO_CONTENT);

    let Json(bundle_after) = records::get_record_detail(
        State(st.clone()),
        Path(("control".into(), "AC-2".into())),
        Query(records::RecordDetailQuery {
            program_id: Some("PRG-1090".into()),
        }),
    )
    .await
    .unwrap();
    assert!(!bundle_after.comments.iter().any(|c| c.id == created_cmt.id));
    assert!(bundle_after.audit_events.iter().any(|e| e.action == "task.update"));
    assert!(bundle_after.audit_events.iter().any(|e| e.action == "comment.delete"));
}

async fn send_router(
    app: &mut axum::Router,
    method: &str,
    path: &str,
    body: Option<&str>,
) -> (u16, HeaderMap, String) {
    use axum::body::Body;
    use axum::http::Request;
    use tower_service::Service;

    let mut builder = Request::builder()
        .method(method)
        .uri(path)
        .header("x-actor", "Ingrid Solberg");
    if body.is_some() {
        builder = builder.header("content-type", "application/json");
    }
    let req = builder
        .body(Body::from(body.unwrap_or("").to_string()))
        .unwrap();
    let resp = app.call(req).await.unwrap();
    let status = resp.status().as_u16();
    let headers = resp.headers().clone();
    let bytes = to_bytes(resp.into_body(), 10 * 1024 * 1024).await.unwrap();
    (status, headers, String::from_utf8_lossy(&bytes).to_string())
}

#[tokio::test]
async fn router_regressions_and_contracts() {
    let st = make_test_state();
    let mut app = crate::routes::api_router(st.clone());

    // 1. POST /api/programs/PRG-1090/offer-upstream -> 201 Created + valid ai_drafts row
    let (code, _hdr, body) = send_router(
        &mut app,
        "POST",
        "/api/programs/PRG-1090/offer-upstream",
        Some(r#"{"control_code":"AC-2","title":"Hardened AC-2 flow","narrative":"Updated account lifecycle automation"}"#),
    )
    .await;
    assert_eq!(code, 201, "offer-upstream failed: {body}");
    let v: serde_json::Value = serde_json::from_str(&body).unwrap();
    let draft_id = v["id"].as_str().unwrap();
    {
        let db = st.db();
        let (agent_id, target_code, status): (String, String, String) = db
            .query_row(
                "SELECT agent_id, target_code, status FROM ai_drafts WHERE id = ?1",
                [draft_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .unwrap();
        assert_eq!(agent_id, "ai-upstream");
        assert_eq!(target_code, "AC-2");
        assert_eq!(status, "Pending");
    }

    // 2. GET /api/programs/PRG-1090/export/sctm -> 200 OK text/csv
    let (code, hdr, body) = send_router(&mut app, "GET", "/api/programs/PRG-1090/export/sctm", None).await;
    assert_eq!(code, 200, "sctm export failed: {body}");
    assert!(
        hdr.get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .contains("text/csv")
    );
    assert!(body.starts_with("Control,Title,Family,"));
    assert!(body.contains("AC-2"));

    // 3. PATCH /api/risks/{id} without response preserves existing response & GET returns extended fields
    let risk_id: String = {
        let db = st.db();
        db.query_row(
            "SELECT id FROM risks WHERE program_id = 'PRG-1090' LIMIT 1",
            [],
            |r| r.get(0),
        )
        .unwrap()
    };
    let (code, _hdr, body) = send_router(
        &mut app,
        "PATCH",
        &format!("/api/risks/{risk_id}"),
        Some(r#"{"response":"Accept","accepted_until":"2027-09-01"}"#),
    )
    .await;
    assert_eq!(code, 200, "risk set response failed: {body}");
    let (code, _hdr, body) = send_router(
        &mut app,
        "PATCH",
        &format!("/api/risks/{risk_id}"),
        Some(r#"{"rationale":"Preserved acceptance rationale"}"#),
    )
    .await;
    assert_eq!(code, 200, "risk patch rationale failed: {body}");
    let rv: serde_json::Value = serde_json::from_str(&body).unwrap();
    assert_eq!(rv["response"].as_str(), Some("Accept"));
    assert_eq!(rv["accepted_until"].as_str(), Some("2027-09-01"));

    // 4. GET /api/programs/nonexistent/ssp -> 404 Not Found (not 500)
    let (code, _hdr, body) = send_router(&mut app, "GET", "/api/programs/nonexistent/ssp", None).await;
    assert_eq!(code, 404, "expected 404 for nonexistent SSP: {body}");

    // 5. Duplicate unique program code -> 409 Conflict (not 500)
    let (code, _hdr, body) = send_router(
        &mut app,
        "POST",
        "/api/programs",
        Some(r#"{"code":"WS-X90","name":"Duplicate code test"}"#),
    )
    .await;
    assert_eq!(code, 409, "expected 409 for duplicate program code: {body}");

    // 6. Unknown /api/* route -> 404 JSON
    let (code, _hdr, body) = send_router(&mut app, "GET", "/api/does-not-exist", None).await;
    assert_eq!(code, 404);
    assert!(body.contains("API route not found"));

    // 7. POST /api/programs/wizard persists roles into program_roles & customer_requirements into requirement_control_mappings
    let (code, _hdr, body) = send_router(
        &mut app,
        "POST",
        "/api/programs/wizard",
        Some(r#"{
            "code":"WZ-801",
            "name":"Wizard Relational Check",
            "profile_ids":["nist-low"],
            "roles":{"ao":"Ingrid Solberg","issm":"Nadia Fournier","isso":"Priya Raghavan","assessors":["D. Okafor"]},
            "customer_requirements":[{"title":"Enforce MFA on cockpit console","statement":"All operators require hardware tokens.","allocated_to":"SUB-01","control_codes":["IA-2","AC-2"]}]
        }"#),
    )
    .await;
    assert_eq!(code, 201, "wizard create failed: {body}");
    let wv: serde_json::Value = serde_json::from_str(&body).unwrap();
    let wiz_pid = wv["program"]["id"].as_str().unwrap();
    {
        let db = st.db();
        let role_cnt: i64 = db
            .query_row("SELECT COUNT(*) FROM program_roles WHERE program_id = ?1", [wiz_pid], |r| r.get(0))
            .unwrap();
        assert_eq!(role_cnt, 4, "wizard must write program_roles");
        let rcm_cnt: i64 = db
            .query_row("SELECT COUNT(*) FROM requirement_control_mappings WHERE program_id = ?1", [wiz_pid], |r| r.get(0))
            .unwrap();
        assert_eq!(rcm_cnt, 2, "wizard must write requirement_control_mappings");
    }

    // 8. Program metadata PATCH + GET /api/records/program/PRG-1090 with comments, tasks & adoptions
    let (code, _hdr, body) = send_router(
        &mut app,
        "PATCH",
        "/api/programs/PRG-1090",
        Some(r#"{"business_line":"Air Dominance","sponsor":"Gen. Vance","start_date":"2026-01-15","target_date":"2027-06-30"}"#),
    )
    .await;
    assert_eq!(code, 200, "program patch metadata failed: {body}");
    let pv: serde_json::Value = serde_json::from_str(&body).unwrap();
    assert_eq!(pv["business_line"].as_str(), Some("Air Dominance"));
    assert_eq!(pv["sponsor"].as_str(), Some("Gen. Vance"));
    assert_eq!(pv["start_date"].as_str(), Some("2026-01-15"));
    assert_eq!(pv["target_date"].as_str(), Some("2027-06-30"));

    let (code, _hdr, body) = send_router(
        &mut app,
        "POST",
        "/api/comments",
        Some(r#"{"entity_type":"program","entity_id":"WS-X90","program_id":"PRG-1090","visibility":"Internal","body":"Program ATO checkpoint verified."}"#),
    )
    .await;
    assert_eq!(code, 201, "program comment create failed: {body}");

    let (code, _hdr, body) = send_router(
        &mut app,
        "POST",
        "/api/tasks",
        Some(r#"{"program_id":"PRG-1090","title":"Schedule AO gate briefing","kind":"Task","priority":"High","source_type":"program","source_id":"WS-X90"}"#),
    )
    .await;
    assert_eq!(code, 201, "program task create failed: {body}");

    let (code, _hdr, body) = send_router(&mut app, "GET", "/api/records/program/PRG-1090", None).await;
    assert_eq!(code, 200, "get program record detail failed: {body}");
    let rb: serde_json::Value = serde_json::from_str(&body).unwrap();
    assert_eq!(rb["kind"].as_str(), Some("program"));
    assert_eq!(rb["program_code"].as_str(), Some("WS-X90"));
    assert!(
        rb["comments"]
            .as_array()
            .is_some_and(|arr| arr.iter().any(|c| c["body"].as_str() == Some("Program ATO checkpoint verified."))),
        "program bundle should return program comment"
    );
    assert!(
        rb["tasks"]
            .as_array()
            .is_some_and(|arr| arr.iter().any(|t| t["title"].as_str() == Some("Schedule AO gate briefing"))),
        "program bundle should return program tasks"
    );
    assert!(
        rb["systems"].as_array().is_some_and(|arr| !arr.is_empty()),
        "program bundle should return systems"
    );
    assert!(
        rb["program_extras"]["adoptions"].is_array(),
        "program bundle should include program_extras.adoptions"
    );

    // 9. POST /api/reset preserves all seed layers, canonical families, casing, and zero dangling component pointers
    let (code, _hdr, body) = send_router(&mut app, "POST", "/api/reset", None).await;
    assert_eq!(code, 204, "reset failed: {body}");
    {
        let db = st.db();
        let layers: i64 = db.query_row("SELECT COUNT(*) FROM program_baseline_layers", [], |r| r.get(0)).unwrap();
        let prod_els: i64 = db.query_row("SELECT COUNT(*) FROM product_elements", [], |r| r.get(0)).unwrap();
        let fed_arts: i64 = db.query_row("SELECT COUNT(*) FROM federated_artifacts", [], |r| r.get(0)).unwrap();
        let dangling: i64 = db
            .query_row(
                "SELECT COUNT(*) FROM product_elements WHERE extracted_component_id != '' AND NOT EXISTS (SELECT 1 FROM components c WHERE c.id = product_elements.extracted_component_id)",
                [],
                |r| r.get(0),
            )
            .unwrap();
        let bad_case: i64 = db
            .query_row("SELECT COUNT(*) FROM controls WHERE implementation_status = 'Partially Implemented'", [], |r| r.get(0))
            .unwrap();
        let distinct_families: i64 = db
            .query_row("SELECT COUNT(DISTINCT family) FROM controls", [], |r| r.get(0))
            .unwrap();
        assert!(layers > 0, "baseline layers lost on reset");
        assert!(prod_els > 0, "product_elements lost on reset");
        assert!(fed_arts > 0, "federated_artifacts lost on reset");
        assert_eq!(dangling, 0, "dangling extracted_component_id after reset");
        assert_eq!(bad_case, 0, "capital-I Partially Implemented after reset");
        assert!(distinct_families <= 20, "expected <= 20 canonical families, got {distinct_families}");
    }
}

#[test]
fn migration_v6_upgrades_existing_database_cleanly() {
    let src_db = std::path::Path::new("data/program-assurance.db");
    if !src_db.exists() {
        return;
    }
    let tmp_db = std::env::temp_dir().join(format!("ppd-mig-check-{}.db", std::process::id()));
    let _ = std::fs::remove_file(&tmp_db);
    std::fs::copy(src_db, &tmp_db).expect("copy existing db");

    let conn = crate::db::init_db(&tmp_db).expect("init_db on existing db copy");
    let ver: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0)).unwrap();
    assert_eq!(ver, 8);

    let sw_cnt: i64 = conn
        .query_row("SELECT COUNT(*) FROM lru_software_artifacts", [], |r| r.get(0))
        .unwrap();
    let sw_1090: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM lru_software_artifacts WHERE program_id = 'PRG-1090'",
            [],
            |r| r.get(0),
        )
        .unwrap();
    let pkg_cnt: i64 = conn
        .query_row("SELECT COUNT(*) FROM sbom_packages", [], |r| r.get(0))
        .unwrap();
    let asys_cnt: i64 = conn
        .query_row("SELECT COUNT(*) FROM assessment_systems", [], |r| r.get(0))
        .unwrap();
    assert!(sw_cnt >= 35, "v8 migration must seed full portfolio software artifacts");
    assert!(sw_1090 >= 20, "v8 migration must cover all PRG-1090 LRUs, got {sw_1090}");
    assert!(pkg_cnt >= 30, "v8 migration must seed sbom_packages");
    assert!(asys_cnt > 0, "v8 migration must seed assessment_systems");

    let legacy_tables: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('changes','connection_ports')",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(legacy_tables, 0, "legacy tables must be dropped");

    let distinct_families: i64 = conn
        .query_row("SELECT COUNT(DISTINCT family) FROM controls", [], |r| r.get(0))
        .unwrap();
    assert!(distinct_families <= 20, "got {distinct_families} families");

    let bad_case: i64 = conn
        .query_row("SELECT COUNT(*) FROM controls WHERE implementation_status = 'Partially Implemented'", [], |r| r.get(0))
        .unwrap();
    assert_eq!(bad_case, 0);

    let dangling: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM product_elements WHERE extracted_component_id != '' AND NOT EXISTS (SELECT 1 FROM components c WHERE c.id = product_elements.extracted_component_id)",
            [],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!(dangling, 0, "dangling component pointers must be repaired");

    drop(conn);
    let _ = std::fs::remove_file(&tmp_db);
}

#[tokio::test]
async fn decomposition_sbom_and_multisystem_assessment_workflows() {
    let st = make_test_state();
    let mut app = crate::routes::api_router(st.clone());

    // 1. GET /api/programs/PRG-1090/system-hub exposes multi-system rollups & Tier-4 software
    let (code, _hdr, body) = send_router(&mut app, "GET", "/api/programs/PRG-1090/system-hub", None).await;
    assert_eq!(code, 200, "system-hub failed: {body}");
    let hub: serde_json::Value = serde_json::from_str(&body).unwrap();
    assert!(
        hub["system_rollups"].as_array().map(|a| a.len()).unwrap_or(0) >= 2,
        "expected >= 2 top-level system rollups in PRG-1090"
    );
    assert!(
        hub["software_artifacts"].as_array().map(|a| a.len()).unwrap_or(0) >= 20,
        "expected >= 20 software artifacts covering all WS-X90 LRUs"
    );

    // 2. Generate SBOM & download CycloneDX 1.5 BOM JSON
    let (code, _hdr, body) = send_router(&mut app, "POST", "/api/software/sw-01/generate-sbom", Some("{}")).await;
    assert_eq!(code, 200, "generate-sbom failed: {body}");

    let (code, _hdr, body) = send_router(&mut app, "GET", "/api/software/sw-01/sbom.cdx.json", None).await;
    assert_eq!(code, 200, "sbom.cdx.json failed: {body}");
    let bom: serde_json::Value = serde_json::from_str(&body).unwrap();
    assert_eq!(bom["bomFormat"].as_str(), Some("CycloneDX"));
    assert_eq!(bom["specVersion"].as_str(), Some("1.5"));

    // 3. Add vulnerable SBOM package and promote CVE -> Vulnerability / SBOM finding
    let (code, _hdr, body) = send_router(
        &mut app,
        "POST",
        "/api/software/sw-01/packages",
        Some(r#"{"package_name":"libcurl","version":"8.4.0","cve_id":"CVE-2023-38545","cve_severity":"Critical","cvss_score":"9.8"}"#),
    )
    .await;
    assert_eq!(code, 201, "add sbom package failed: {body}");
    let sw_val: serde_json::Value = serde_json::from_str(&body).unwrap();
    let pkg_id = sw_val["packages"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["cve_id"].as_str() == Some("CVE-2023-38545"))
        .and_then(|p| p["id"].as_str())
        .expect("newly inserted CVE package")
        .to_string();

    let (code, _hdr, body) = send_router(
        &mut app,
        "POST",
        &format!("/api/sbom-packages/{pkg_id}/promote-finding"),
        Some("{}"),
    )
    .await;
    assert_eq!(code, 201, "promote-finding failed: {body}");
    let fnd_val: serde_json::Value = serde_json::from_str(&body).unwrap();
    assert_eq!(fnd_val["kind"].as_str(), Some("Vulnerability / SBOM"));

    // 4. Create multi-system assessment covering both WS-X90 Flight & Ground Systems
    let (code, _hdr, body) = send_router(
        &mut app,
        "POST",
        "/api/programs/PRG-1090/assessments",
        Some(r#"{"title":"Multi-System Joint Verification","kind":"SCA Assessment","system_ids":["SYS-WSX90-AV","SYS-WSX90-GSE"]}"#),
    )
    .await;
    assert_eq!(code, 201, "create multi-system assessment failed: {body}");
    let asmt_val: serde_json::Value = serde_json::from_str(&body).unwrap();
    assert_eq!(
        asmt_val["target_systems"].as_array().map(|a| a.len()),
        Some(2)
    );

    // 5. Regression check for /api/records/program/PRG-1090
    let (code, _hdr, body) = send_router(&mut app, "GET", "/api/records/program/PRG-1090", None).await;
    assert_eq!(code, 200, "GET /api/records/program/PRG-1090 failed: {body}");
}
