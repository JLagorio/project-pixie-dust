use rusqlite::{params, Connection};

use crate::error::AppResult;
use crate::services::assurance::canonical_control_family;
use crate::state::now_iso;

pub fn migrate(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "
        CREATE TABLE IF NOT EXISTS users (
            id              TEXT PRIMARY KEY,
            name            TEXT NOT NULL UNIQUE,
            email           TEXT NOT NULL,
            workspace_role  TEXT NOT NULL DEFAULT 'editor',
            title           TEXT NOT NULL DEFAULT '',
            dod_8140_role   TEXT NOT NULL DEFAULT '',
            qualified       INTEGER NOT NULL DEFAULT 1,
            created_at      TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS programs (
            id              TEXT PRIMARY KEY,
            code            TEXT NOT NULL UNIQUE,
            name            TEXT NOT NULL,
            host            TEXT NOT NULL DEFAULT '',
            acq_phase       TEXT NOT NULL DEFAULT 'EMD',
            rmf_step        TEXT NOT NULL DEFAULT 'Assess',
            confidentiality TEXT NOT NULL DEFAULT 'High',
            integrity       TEXT NOT NULL DEFAULT 'High',
            availability    TEXT NOT NULL DEFAULT 'Moderate',
            owner           TEXT NOT NULL DEFAULT '',
            status          TEXT NOT NULL DEFAULT 'Active',
            description     TEXT NOT NULL DEFAULT '',
            archived        INTEGER NOT NULL DEFAULT 0,
            created_at      TEXT NOT NULL,
            updated_at      TEXT NOT NULL,
            business_line   TEXT NOT NULL DEFAULT 'AD',
            sponsor         TEXT NOT NULL DEFAULT '',
            start_date      TEXT NOT NULL DEFAULT '',
            target_date     TEXT NOT NULL DEFAULT '',
            roles_json      TEXT NOT NULL DEFAULT '{}'
        );

        CREATE TABLE IF NOT EXISTS program_roles (
            id          TEXT PRIMARY KEY,
            program_id  TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            user_name   TEXT NOT NULL,
            rmf_role    TEXT NOT NULL,
            assigned_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS systems (
            id                TEXT PRIMARY KEY,
            program_id        TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            code              TEXT NOT NULL,
            name              TEXT NOT NULL,
            kind              TEXT NOT NULL DEFAULT 'Subsystem',
            baseline_name     TEXT NOT NULL DEFAULT 'NIST SP 800-53 Rev 5 High',
            owner             TEXT NOT NULL DEFAULT '',
            status            TEXT NOT NULL DEFAULT 'Active',
            description       TEXT NOT NULL DEFAULT '',
            created_at        TEXT NOT NULL,
            parent_system_id  TEXT NOT NULL DEFAULT '',
            boundary_status   TEXT NOT NULL DEFAULT 'In Boundary',
            product_id        TEXT NOT NULL DEFAULT '',
            assessment_status TEXT NOT NULL DEFAULT 'In Assessment'
        );

        CREATE TABLE IF NOT EXISTS controls (
            id                    TEXT PRIMARY KEY,
            program_id            TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            code                  TEXT NOT NULL,
            title                 TEXT NOT NULL,
            family                TEXT NOT NULL,
            baseline_status       TEXT NOT NULL DEFAULT 'In baseline',
            implementation_status TEXT NOT NULL DEFAULT 'Partially implemented',
            assessment_status     TEXT NOT NULL DEFAULT 'Not assessed',
            responsibility        TEXT NOT NULL DEFAULT 'System-specific',
            owner                 TEXT NOT NULL DEFAULT '',
            narrative             TEXT NOT NULL DEFAULT '',
            parameter_values      TEXT NOT NULL DEFAULT '',
            updated_at            TEXT NOT NULL,
            sort_key              TEXT NOT NULL DEFAULT '',
            provider_id           TEXT NOT NULL DEFAULT '',
            tailoring_rationale   TEXT NOT NULL DEFAULT '',
            UNIQUE(program_id, code)
        );

        CREATE TABLE IF NOT EXISTS requirements (
            id            TEXT PRIMARY KEY,
            program_id    TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            code          TEXT NOT NULL,
            title         TEXT NOT NULL,
            statement     TEXT NOT NULL DEFAULT '',
            allocated_to  TEXT NOT NULL DEFAULT '',
            control_codes TEXT NOT NULL DEFAULT '[]',
            owner         TEXT NOT NULL DEFAULT '',
            status        TEXT NOT NULL DEFAULT 'Approved',
            created_at    TEXT NOT NULL,
            origin        TEXT NOT NULL DEFAULT 'Customer-specific',
            UNIQUE(program_id, code)
        );

        CREATE TABLE IF NOT EXISTS files (
            id          TEXT PRIMARY KEY,
            name        TEXT NOT NULL,
            mime        TEXT NOT NULL,
            size        INTEGER NOT NULL,
            kind        TEXT NOT NULL DEFAULT 'attachment',
            entity_type TEXT,
            entity_id   TEXT,
            uploaded_by TEXT NOT NULL,
            uploaded_at TEXT NOT NULL,
            data        BLOB NOT NULL
        );

        CREATE TABLE IF NOT EXISTS evidence (
            id               TEXT PRIMARY KEY,
            program_id       TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            code             TEXT NOT NULL,
            title            TEXT NOT NULL,
            kind             TEXT NOT NULL DEFAULT 'Document',
            requirement_code TEXT NOT NULL DEFAULT '',
            control_code     TEXT NOT NULL DEFAULT '',
            owner            TEXT NOT NULL DEFAULT '',
            status           TEXT NOT NULL DEFAULT 'Pending review',
            file_id          TEXT REFERENCES files(id) ON DELETE SET NULL,
            file_name        TEXT NOT NULL DEFAULT '',
            collected_at     TEXT NOT NULL,
            renew_by         TEXT NOT NULL DEFAULT '',
            review_note      TEXT NOT NULL DEFAULT '',
            reviewed_by      TEXT,
            reviewed_at      TEXT,
            source_system    TEXT NOT NULL DEFAULT 'Local',
            external_id      TEXT NOT NULL DEFAULT '',
            external_url     TEXT NOT NULL DEFAULT '',
            content_preview  TEXT NOT NULL DEFAULT '',
            diagram_spec_json TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS assessments (
            id            TEXT PRIMARY KEY,
            program_id    TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            title         TEXT NOT NULL,
            kind          TEXT NOT NULL DEFAULT 'SCA Assessment',
            lead_assessor TEXT NOT NULL DEFAULT '',
            status        TEXT NOT NULL DEFAULT 'Active',
            window_start  TEXT NOT NULL,
            window_end    TEXT NOT NULL,
            summary       TEXT NOT NULL DEFAULT '',
            created_at    TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS findings (
            id                 TEXT PRIMARY KEY,
            program_id         TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            assessment_id      TEXT REFERENCES assessments(id) ON DELETE SET NULL,
            title              TEXT NOT NULL,
            kind               TEXT NOT NULL DEFAULT 'Operational issue',
            severity           TEXT NOT NULL DEFAULT 'Moderate',
            control_code       TEXT NOT NULL DEFAULT '',
            asset              TEXT NOT NULL DEFAULT '',
            status             TEXT NOT NULL DEFAULT 'Open',
            owner              TEXT NOT NULL DEFAULT '',
            due_date           TEXT NOT NULL DEFAULT '',
            description        TEXT NOT NULL DEFAULT '',
            created_at         TEXT NOT NULL,
            deactivated_reason TEXT NOT NULL DEFAULT '',
            reactivate_on      TEXT NOT NULL DEFAULT '',
            system_id          TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS stig_rules (
            id              TEXT PRIMARY KEY,
            program_id      TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            system_id       TEXT NOT NULL DEFAULT '',
            rule_id         TEXT NOT NULL,
            vuln_id         TEXT NOT NULL,
            severity        TEXT NOT NULL DEFAULT 'CAT II',
            title           TEXT NOT NULL,
            control_code    TEXT NOT NULL DEFAULT '',
            status          TEXT NOT NULL DEFAULT 'Open',
            finding_details TEXT NOT NULL DEFAULT '',
            comments        TEXT NOT NULL DEFAULT '',
            updated_at      TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS risks (
            id             TEXT PRIMARY KEY,
            program_id     TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            title          TEXT NOT NULL,
            severity       TEXT NOT NULL DEFAULT 'Moderate',
            likelihood     TEXT NOT NULL DEFAULT 'Low',
            impact         TEXT NOT NULL DEFAULT 'Moderate',
            status         TEXT NOT NULL DEFAULT 'Open',
            owner          TEXT NOT NULL DEFAULT '',
            control_code   TEXT NOT NULL DEFAULT '',
            finding_id     TEXT,
            poam_id        TEXT,
            due_date       TEXT NOT NULL DEFAULT '',
            ao_decision    TEXT,
            rationale      TEXT NOT NULL DEFAULT '',
            created_at     TEXT NOT NULL,
            response       TEXT NOT NULL DEFAULT 'Mitigate',
            accepted_until TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS poam_items (
            id           TEXT PRIMARY KEY,
            program_id   TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            code         TEXT NOT NULL,
            title        TEXT NOT NULL,
            control_code TEXT NOT NULL DEFAULT '',
            finding_id   TEXT,
            severity     TEXT NOT NULL DEFAULT 'Moderate',
            status       TEXT NOT NULL DEFAULT 'In progress',
            owner        TEXT NOT NULL DEFAULT '',
            due_date     TEXT NOT NULL DEFAULT '',
            milestones   TEXT NOT NULL DEFAULT '',
            resources    TEXT NOT NULL DEFAULT '',
            created_at   TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS lifecycle_gates (
            id            TEXT PRIMARY KEY,
            program_id    TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            seq           INTEGER NOT NULL,
            code          TEXT NOT NULL,
            name          TEXT NOT NULL,
            phase         TEXT NOT NULL,
            status        TEXT NOT NULL DEFAULT 'Planned',
            owner         TEXT NOT NULL DEFAULT '',
            due_date      TEXT NOT NULL DEFAULT '',
            decided_by    TEXT,
            decided_at    TEXT,
            decision_type TEXT,
            conditions    TEXT NOT NULL DEFAULT '',
            criteria_json TEXT NOT NULL DEFAULT '[]'
        );

        CREATE TABLE IF NOT EXISTS ssp_sections (
            id          TEXT PRIMARY KEY,
            program_id  TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            section_key TEXT NOT NULL,
            title       TEXT NOT NULL,
            content     TEXT NOT NULL DEFAULT '',
            status      TEXT NOT NULL DEFAULT 'Draft',
            updated_by  TEXT NOT NULL DEFAULT '',
            updated_at  TEXT NOT NULL,
            UNIQUE(program_id, section_key)
        );

        CREATE TABLE IF NOT EXISTS ssp_revisions (
            id         TEXT PRIMARY KEY,
            program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            rev_number INTEGER NOT NULL,
            title      TEXT NOT NULL,
            status     TEXT NOT NULL DEFAULT 'Draft',
            created_by TEXT NOT NULL,
            summary    TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tasks (
            id          TEXT PRIMARY KEY,
            program_id  TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            title       TEXT NOT NULL,
            kind        TEXT NOT NULL DEFAULT 'Task',
            status      TEXT NOT NULL DEFAULT 'Open',
            priority    TEXT NOT NULL DEFAULT 'Medium',
            owner       TEXT NOT NULL DEFAULT '',
            due_date    TEXT NOT NULL DEFAULT '',
            source_type TEXT,
            source_id   TEXT,
            notes       TEXT NOT NULL DEFAULT '',
            created_at  TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS comments (
            id          TEXT PRIMARY KEY,
            entity_type TEXT NOT NULL,
            entity_id   TEXT NOT NULL,
            author      TEXT NOT NULL,
            author_role TEXT NOT NULL DEFAULT '',
            visibility  TEXT NOT NULL DEFAULT 'Internal',
            body        TEXT NOT NULL,
            created_at  TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_events (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            actor       TEXT NOT NULL,
            action      TEXT NOT NULL,
            entity_type TEXT NOT NULL,
            entity_id   TEXT NOT NULL,
            program_id  TEXT,
            summary     TEXT NOT NULL,
            created_at  TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS workspace_prefs (
            key        TEXT PRIMARY KEY,
            value_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_controls_prog ON controls(program_id);
        CREATE INDEX IF NOT EXISTS idx_reqs_prog ON requirements(program_id);
        CREATE INDEX IF NOT EXISTS idx_ev_prog ON evidence(program_id);
        CREATE INDEX IF NOT EXISTS idx_find_prog ON findings(program_id);
        CREATE INDEX IF NOT EXISTS idx_poam_prog ON poam_items(program_id);
        CREATE INDEX IF NOT EXISTS idx_risk_prog ON risks(program_id);
        CREATE INDEX IF NOT EXISTS idx_stig_prog ON stig_rules(program_id);
        CREATE INDEX IF NOT EXISTS idx_comments_ent ON comments(entity_type, entity_id);
        CREATE INDEX IF NOT EXISTS idx_audit_id ON audit_events(id DESC);

        -- Extended Workspace: Products, Components, Suppliers
        CREATE TABLE IF NOT EXISTS products (
            id              TEXT PRIMARY KEY,
            code            TEXT NOT NULL UNIQUE,
            name            TEXT NOT NULL,
            business_line   TEXT NOT NULL DEFAULT '',
            owner           TEXT NOT NULL DEFAULT '',
            status          TEXT NOT NULL DEFAULT 'Active',
            compliance_pct  INTEGER NOT NULL DEFAULT 0,
            description     TEXT NOT NULL DEFAULT '',
            updated_at      TEXT NOT NULL,
            version         INTEGER NOT NULL DEFAULT 1,
            published_on    TEXT NOT NULL DEFAULT '2026-11-13',
            configs_json    TEXT NOT NULL DEFAULT '[]'
        );

        CREATE TABLE IF NOT EXISTS components (
            id                    TEXT PRIMARY KEY,
            code                  TEXT NOT NULL UNIQUE,
            name                  TEXT NOT NULL,
            kind                  TEXT NOT NULL DEFAULT 'Software',
            version               TEXT NOT NULL DEFAULT '1.0.0',
            offered_version       TEXT NOT NULL DEFAULT '',
            owner                 TEXT NOT NULL DEFAULT '',
            status                TEXT NOT NULL DEFAULT 'Active',
            adopted_programs      TEXT NOT NULL DEFAULT '[]',
            description           TEXT NOT NULL DEFAULT '',
            updated_at            TEXT NOT NULL,
            source_product_id     TEXT NOT NULL DEFAULT '',
            claimed_controls_json TEXT NOT NULL DEFAULT '[]'
        );

        CREATE TABLE IF NOT EXISTS suppliers (
            id              TEXT PRIMARY KEY,
            code            TEXT NOT NULL UNIQUE,
            name            TEXT NOT NULL,
            cmmc_level      TEXT NOT NULL DEFAULT 'Level 2',
            nist_171_score  INTEGER NOT NULL DEFAULT 110,
            scrm_status     TEXT NOT NULL DEFAULT 'Cleared',
            risk_level      TEXT NOT NULL DEFAULT 'Low',
            contact         TEXT NOT NULL DEFAULT '',
            notes           TEXT NOT NULL DEFAULT '',
            updated_at      TEXT NOT NULL
        );

        -- Extended Workspace: Library & AI Agents
        CREATE TABLE IF NOT EXISTS frameworks_overlays (
            id               TEXT PRIMARY KEY,
            code             TEXT NOT NULL UNIQUE,
            name             TEXT NOT NULL,
            kind             TEXT NOT NULL DEFAULT 'Overlay',
            control_count    INTEGER NOT NULL DEFAULT 0,
            status           TEXT NOT NULL DEFAULT 'Published',
            applied_programs TEXT NOT NULL DEFAULT '[]',
            description      TEXT NOT NULL DEFAULT '',
            updated_at       TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS integrations (
            id            TEXT PRIMARY KEY,
            code          TEXT NOT NULL UNIQUE,
            name          TEXT NOT NULL,
            category      TEXT NOT NULL DEFAULT 'Issue Tracker',
            status        TEXT NOT NULL DEFAULT 'Connected',
            endpoint      TEXT NOT NULL DEFAULT '',
            last_sync     TEXT NOT NULL DEFAULT '',
            synced_items  INTEGER NOT NULL DEFAULT 0,
            config_note   TEXT NOT NULL DEFAULT '',
            updated_at    TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS data_calls (
            id             TEXT PRIMARY KEY,
            code           TEXT NOT NULL UNIQUE,
            requester      TEXT NOT NULL DEFAULT '',
            title          TEXT NOT NULL,
            due_date       TEXT NOT NULL DEFAULT '',
            status         TEXT NOT NULL DEFAULT 'In progress',
            owner          TEXT NOT NULL DEFAULT '',
            questions_json TEXT NOT NULL DEFAULT '[]',
            updated_at     TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS reports (
            id             TEXT PRIMARY KEY,
            code           TEXT NOT NULL UNIQUE,
            title          TEXT NOT NULL,
            kind           TEXT NOT NULL DEFAULT 'Executive Posture',
            format         TEXT NOT NULL DEFAULT 'JSON',
            schedule       TEXT NOT NULL DEFAULT 'On demand',
            last_generated TEXT NOT NULL DEFAULT '',
            generated_by   TEXT NOT NULL DEFAULT '',
            program_id     TEXT NOT NULL DEFAULT 'PRG-1090'
        );

        CREATE TABLE IF NOT EXISTS ai_agents (
            id          TEXT PRIMARY KEY,
            code        TEXT NOT NULL UNIQUE,
            name        TEXT NOT NULL,
            capability  TEXT NOT NULL DEFAULT '',
            enabled     INTEGER NOT NULL DEFAULT 1,
            model_name  TEXT NOT NULL DEFAULT 'PaLM-Assure-v2',
            last_run_at TEXT NOT NULL DEFAULT '',
            runs_count  INTEGER NOT NULL DEFAULT 0,
            description TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS ai_runs (
            id            TEXT PRIMARY KEY,
            agent_id      TEXT NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
            program_id    TEXT NOT NULL DEFAULT '',
            trigger_note  TEXT NOT NULL DEFAULT '',
            status        TEXT NOT NULL DEFAULT 'Completed',
            items_drafted INTEGER NOT NULL DEFAULT 0,
            started_at    TEXT NOT NULL,
            finished_at   TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS ai_drafts (
            id            TEXT PRIMARY KEY,
            agent_id      TEXT NOT NULL REFERENCES ai_agents(id) ON DELETE CASCADE,
            program_id    TEXT NOT NULL DEFAULT '',
            target_type   TEXT NOT NULL DEFAULT 'control',
            target_code   TEXT NOT NULL DEFAULT '',
            title         TEXT NOT NULL,
            proposed_text TEXT NOT NULL DEFAULT '',
            rationale     TEXT NOT NULL DEFAULT '',
            status        TEXT NOT NULL DEFAULT 'Pending',
            decided_by    TEXT,
            decided_at    TEXT,
            created_at    TEXT NOT NULL,
            previous_text TEXT NOT NULL DEFAULT ''
        );

        -- Extended Workspace Governance: Enclaves & Common Control Providers
        CREATE TABLE IF NOT EXISTS enclaves (
            id             TEXT PRIMARY KEY,
            code           TEXT NOT NULL UNIQUE,
            name           TEXT NOT NULL,
            classification TEXT NOT NULL DEFAULT 'CUI',
            marking_banner TEXT NOT NULL DEFAULT 'CUI // SP-PRVCY',
            impact_level   TEXT NOT NULL DEFAULT 'IL5',
            host_env       TEXT NOT NULL DEFAULT '',
            status         TEXT NOT NULL DEFAULT 'Active',
            updated_at     TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS common_providers (
            id                 TEXT PRIMARY KEY,
            code               TEXT NOT NULL UNIQUE,
            name               TEXT NOT NULL,
            provider_type      TEXT NOT NULL DEFAULT 'Enclave Host',
            inherited_controls TEXT NOT NULL DEFAULT '[]',
            status             TEXT NOT NULL DEFAULT 'Authorized',
            ato_expires        TEXT NOT NULL DEFAULT '',
            owner              TEXT NOT NULL DEFAULT '',
            notes              TEXT NOT NULL DEFAULT '',
            updated_at         TEXT NOT NULL
        );

        -- Extended Program: System Architecture (Inventory, Boundary/ITCSC, Interconnections, PPSM)
        CREATE TABLE IF NOT EXISTS inventory_assets (
            id          TEXT PRIMARY KEY,
            program_id  TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            code        TEXT NOT NULL,
            name        TEXT NOT NULL,
            asset_type  TEXT NOT NULL DEFAULT 'Hardware LRU',
            vendor      TEXT NOT NULL DEFAULT '',
            version     TEXT NOT NULL DEFAULT '',
            enclave     TEXT NOT NULL DEFAULT '',
            sbom_status TEXT NOT NULL DEFAULT 'Verified',
            owner       TEXT NOT NULL DEFAULT '',
            status      TEXT NOT NULL DEFAULT 'Active',
            updated_at  TEXT NOT NULL,
            system_id   TEXT NOT NULL DEFAULT '',
            sha256      TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS interconnections (
            id             TEXT PRIMARY KEY,
            program_id     TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            code           TEXT NOT NULL,
            partner_system TEXT NOT NULL,
            agreement_type TEXT NOT NULL DEFAULT 'ISA/MOU',
            direction      TEXT NOT NULL DEFAULT 'Bidirectional',
            classification TEXT NOT NULL DEFAULT 'CUI',
            status         TEXT NOT NULL DEFAULT 'Active',
            expires_on     TEXT NOT NULL DEFAULT '',
            owner          TEXT NOT NULL DEFAULT '',
            notes          TEXT NOT NULL DEFAULT '',
            updated_at     TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS ppsm_entries (
            id            TEXT PRIMARY KEY,
            program_id    TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            port          TEXT NOT NULL,
            protocol      TEXT NOT NULL DEFAULT 'TCP',
            service_name  TEXT NOT NULL,
            direction     TEXT NOT NULL DEFAULT 'Inbound',
            source_zone   TEXT NOT NULL DEFAULT '',
            dest_zone     TEXT NOT NULL DEFAULT '',
            justification TEXT NOT NULL DEFAULT '',
            status        TEXT NOT NULL DEFAULT 'Approved',
            updated_at    TEXT NOT NULL,
            cal_level     TEXT NOT NULL DEFAULT 'Green'
        );

        CREATE TABLE IF NOT EXISTS itcsc_fields (
            id          TEXT PRIMARY KEY,
            program_id  TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            section_key TEXT NOT NULL,
            label       TEXT NOT NULL,
            value       TEXT NOT NULL DEFAULT '',
            status      TEXT NOT NULL DEFAULT 'Verified',
            updated_at  TEXT NOT NULL,
            UNIQUE(program_id, section_key)
        );

        -- Extended Program: Documents, ConMon, Cyber T&E, Threats, Authorization & SIA
        CREATE TABLE IF NOT EXISTS security_plans (
            id         TEXT PRIMARY KEY,
            program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            code       TEXT NOT NULL,
            title      TEXT NOT NULL,
            plan_type  TEXT NOT NULL DEFAULT 'Contingency Plan',
            version    TEXT NOT NULL DEFAULT 'v1.0',
            status     TEXT NOT NULL DEFAULT 'Approved',
            owner      TEXT NOT NULL DEFAULT '',
            review_due TEXT NOT NULL DEFAULT '',
            content    TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS policies (
            id              TEXT PRIMARY KEY,
            program_id      TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            code            TEXT NOT NULL,
            title           TEXT NOT NULL,
            category        TEXT NOT NULL DEFAULT 'Access Control',
            mapped_controls TEXT NOT NULL DEFAULT '[]',
            status          TEXT NOT NULL DEFAULT 'Effective',
            owner           TEXT NOT NULL DEFAULT '',
            next_review     TEXT NOT NULL DEFAULT '',
            summary         TEXT NOT NULL DEFAULT '',
            updated_at      TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS conmon_checks (
            id                TEXT PRIMARY KEY,
            program_id        TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            code              TEXT NOT NULL,
            title             TEXT NOT NULL,
            frequency         TEXT NOT NULL DEFAULT 'Monthly',
            control_code      TEXT NOT NULL DEFAULT '',
            automation_source TEXT NOT NULL DEFAULT 'ACAS',
            last_run          TEXT NOT NULL DEFAULT '',
            next_due          TEXT NOT NULL DEFAULT '',
            result            TEXT NOT NULL DEFAULT 'Pass',
            owner             TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS cyber_te_campaigns (
            id             TEXT PRIMARY KEY,
            program_id     TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            code           TEXT NOT NULL,
            phase          TEXT NOT NULL DEFAULT 'Phase 4 · CVI',
            title          TEXT NOT NULL,
            event_type     TEXT NOT NULL DEFAULT 'CVPA',
            status         TEXT NOT NULL DEFAULT 'In progress',
            lead           TEXT NOT NULL DEFAULT '',
            window         TEXT NOT NULL DEFAULT '',
            findings_count INTEGER NOT NULL DEFAULT 0,
            summary        TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS threat_techniques (
            id                TEXT PRIMARY KEY,
            program_id        TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            mitre_id          TEXT NOT NULL,
            tactic            TEXT NOT NULL DEFAULT '',
            name              TEXT NOT NULL,
            likelihood        TEXT NOT NULL DEFAULT 'Medium',
            impact            TEXT NOT NULL DEFAULT 'High',
            mapped_controls   TEXT NOT NULL DEFAULT '[]',
            mitigation_status TEXT NOT NULL DEFAULT 'Mitigated',
            notes             TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS authorization_packages (
            id                 TEXT PRIMARY KEY,
            program_id         TEXT NOT NULL UNIQUE REFERENCES programs(id) ON DELETE CASCADE,
            decision_type      TEXT NOT NULL DEFAULT 'ATO',
            decision_status    TEXT NOT NULL DEFAULT 'In Assessment',
            ao_name            TEXT NOT NULL DEFAULT '',
            sca_recommendation TEXT NOT NULL DEFAULT 'Pending SCA Sign-off',
            issued_on          TEXT NOT NULL DEFAULT '',
            expires_on         TEXT NOT NULL DEFAULT '',
            conditions         TEXT NOT NULL DEFAULT '',
            readiness_pct      INTEGER NOT NULL DEFAULT 0,
            updated_at         TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS package_shares (
            id              TEXT PRIMARY KEY,
            program_id      TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            recipient_org   TEXT NOT NULL,
            recipient_email TEXT NOT NULL,
            access_scope    TEXT NOT NULL DEFAULT 'Full Authorization Package',
            expires_on      TEXT NOT NULL DEFAULT '',
            status          TEXT NOT NULL DEFAULT 'Active',
            created_by      TEXT NOT NULL DEFAULT '',
            created_at      TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS change_impacts (
            id                TEXT PRIMARY KEY,
            program_id        TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            code              TEXT NOT NULL,
            title             TEXT NOT NULL,
            change_type       TEXT NOT NULL DEFAULT 'Software / Patch',
            impact_level      TEXT NOT NULL DEFAULT 'Minor',
            affected_controls TEXT NOT NULL DEFAULT '[]',
            sia_status        TEXT NOT NULL DEFAULT 'Pending SIA',
            analyst           TEXT NOT NULL DEFAULT '',
            decision_note     TEXT NOT NULL DEFAULT '',
            reported_at       TEXT NOT NULL,
            updated_at        TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_inv_prog ON inventory_assets(program_id);
        CREATE INDEX IF NOT EXISTS idx_inter_prog ON interconnections(program_id);
        CREATE INDEX IF NOT EXISTS idx_ppsm_prog ON ppsm_entries(program_id);
        CREATE INDEX IF NOT EXISTS idx_plans_prog ON security_plans(program_id);
        CREATE INDEX IF NOT EXISTS idx_pol_prog ON policies(program_id);
        CREATE INDEX IF NOT EXISTS idx_conmon_prog ON conmon_checks(program_id);
        CREATE INDEX IF NOT EXISTS idx_cte_prog ON cyber_te_campaigns(program_id);
        CREATE INDEX IF NOT EXISTS idx_threat_prog ON threat_techniques(program_id);
        CREATE INDEX IF NOT EXISTS idx_shares_prog ON package_shares(program_id);
        CREATE INDEX IF NOT EXISTS idx_changes_prog ON change_impacts(program_id);

        -- Phase 1: Reference catalog tables (populated from data/reference-bundle.json)
        CREATE TABLE IF NOT EXISTS ref_controls (
            code                 TEXT PRIMARY KEY,
            family               TEXT NOT NULL,
            title                TEXT NOT NULL,
            is_enhancement       INTEGER NOT NULL DEFAULT 0,
            parent_code          TEXT NOT NULL DEFAULT '',
            statement            TEXT NOT NULL DEFAULT '',
            guidance             TEXT NOT NULL DEFAULT '',
            implementation_level TEXT NOT NULL DEFAULT 'system',
            withdrawn            INTEGER NOT NULL DEFAULT 0,
            examine_objects      TEXT NOT NULL DEFAULT '',
            interview_objects    TEXT NOT NULL DEFAULT '',
            test_objects         TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS ref_parameters (
            param_id            TEXT PRIMARY KEY,
            control_code        TEXT NOT NULL,
            label               TEXT NOT NULL,
            guidelines          TEXT NOT NULL DEFAULT '',
            select_choices_json TEXT NOT NULL DEFAULT '[]',
            select_how_many     TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS ref_objectives (
            part_id      TEXT PRIMARY KEY,
            control_code TEXT NOT NULL,
            label        TEXT NOT NULL,
            prose        TEXT NOT NULL,
            methods      TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS ref_profiles (
            id                 TEXT PRIMARY KEY,
            name               TEXT NOT NULL,
            kind               TEXT NOT NULL DEFAULT 'Baseline',
            description        TEXT NOT NULL DEFAULT '',
            control_codes_json TEXT NOT NULL DEFAULT '[]'
        );

        CREATE TABLE IF NOT EXISTS ref_ccis (
            cci_id       TEXT PRIMARY KEY,
            definition   TEXT NOT NULL DEFAULT '',
            cci_type     TEXT NOT NULL DEFAULT '',
            control_code TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS ref_sse_outcomes (
            code          TEXT PRIMARY KEY,
            process_code  TEXT NOT NULL,
            process_title TEXT NOT NULL,
            process_group TEXT NOT NULL DEFAULT '',
            title         TEXT NOT NULL,
            ordinal       INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS ref_resiliency_techniques (
            code    TEXT PRIMARY KEY,
            title   TEXT NOT NULL,
            prose   TEXT NOT NULL DEFAULT '',
            ordinal INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS ref_resiliency_links (
            control_code   TEXT NOT NULL,
            technique_code TEXT NOT NULL,
            approach_code  TEXT NOT NULL,
            approach_title TEXT NOT NULL DEFAULT '',
            relation       TEXT NOT NULL DEFAULT 'supports',
            PRIMARY KEY (control_code, approach_code)
        );

        CREATE TABLE IF NOT EXISTS ref_attack_techniques (
            technique_id         TEXT PRIMARY KEY,
            name                 TEXT NOT NULL,
            tactic               TEXT NOT NULL DEFAULT '',
            description          TEXT NOT NULL DEFAULT '',
            mapped_controls_json TEXT NOT NULL DEFAULT '[]'
        );

        -- Phase 1: Normalized relational domain tables
        CREATE TABLE IF NOT EXISTS component_control_implementations (
            id         TEXT PRIMARY KEY,
            control_id TEXT NOT NULL REFERENCES controls(id) ON DELETE CASCADE,
            program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            system_id  TEXT NOT NULL REFERENCES systems(id) ON DELETE CASCADE,
            status     TEXT NOT NULL DEFAULT 'Implemented',
            narrative  TEXT NOT NULL DEFAULT '',
            owner      TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS product_elements (
            id                     TEXT PRIMARY KEY,
            product_id             TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            code                   TEXT NOT NULL,
            name                   TEXT NOT NULL,
            kind                   TEXT NOT NULL DEFAULT 'Subsystem',
            claimed_controls_json  TEXT NOT NULL DEFAULT '[]',
            extracted_component_id TEXT NOT NULL DEFAULT '',
            description            TEXT NOT NULL DEFAULT '',
            created_at             TEXT NOT NULL,
            parent_code            TEXT NOT NULL DEFAULT '',
            configs_json           TEXT NOT NULL DEFAULT '[]',
            library_pin            TEXT NOT NULL DEFAULT '',
            library_pin_version    INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS product_control_assessments (
            id               TEXT PRIMARY KEY,
            product_id       TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            element_id       TEXT NOT NULL DEFAULT '',
            control_code     TEXT NOT NULL,
            determination    TEXT NOT NULL DEFAULT 'Not assessed',
            rationale        TEXT NOT NULL DEFAULT '',
            evidence_summary TEXT NOT NULL DEFAULT '',
            assessed_by      TEXT NOT NULL DEFAULT '',
            assessed_at      TEXT NOT NULL,
            published        INTEGER NOT NULL DEFAULT 0,
            UNIQUE(product_id, control_code)
        );

        CREATE TABLE IF NOT EXISTS program_adoptions (
            id                    TEXT PRIMARY KEY,
            program_id            TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            source_kind           TEXT NOT NULL DEFAULT 'product',
            source_id             TEXT NOT NULL,
            source_code           TEXT NOT NULL,
            source_name           TEXT NOT NULL,
            version               TEXT NOT NULL DEFAULT '1.0.0',
            delta_status          TEXT NOT NULL DEFAULT 'Inherited',
            modified_note         TEXT NOT NULL DEFAULT '',
            claimed_controls_json TEXT NOT NULL DEFAULT '[]',
            adopted_at            TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_prod_el_prod ON product_elements(product_id);
        CREATE INDEX IF NOT EXISTS idx_prod_asmt_prod ON product_control_assessments(product_id);
        CREATE INDEX IF NOT EXISTS idx_prog_adopt_prog ON program_adoptions(program_id);

        CREATE TABLE IF NOT EXISTS program_baseline_layers (
            id          TEXT PRIMARY KEY,
            program_id  TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            profile_id  TEXT NOT NULL,
            layer_order INTEGER NOT NULL DEFAULT 0,
            applied_by  TEXT NOT NULL DEFAULT '',
            applied_at  TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS program_parameter_values (
            id           TEXT PRIMARY KEY,
            program_id   TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            control_code TEXT NOT NULL,
            param_id     TEXT NOT NULL,
            value_text   TEXT NOT NULL,
            updated_by   TEXT NOT NULL DEFAULT '',
            updated_at   TEXT NOT NULL,
            UNIQUE (program_id, param_id)
        );

        CREATE TABLE IF NOT EXISTS requirement_allocations (
            id               TEXT PRIMARY KEY,
            requirement_id   TEXT NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
            program_id       TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            system_id        TEXT NOT NULL REFERENCES systems(id) ON DELETE CASCADE,
            allocation_notes TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS requirement_control_mappings (
            id             TEXT PRIMARY KEY,
            requirement_id TEXT NOT NULL REFERENCES requirements(id) ON DELETE CASCADE,
            program_id     TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            control_code   TEXT NOT NULL,
            objective_id   TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS evidence_citations (
            id           TEXT PRIMARY KEY,
            evidence_id  TEXT NOT NULL REFERENCES evidence(id) ON DELETE CASCADE,
            program_id   TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            control_code TEXT NOT NULL DEFAULT '',
            objective_id TEXT NOT NULL DEFAULT '',
            locator      TEXT NOT NULL DEFAULT '',
            excerpt      TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS evidence_versions (
            id          TEXT PRIMARY KEY,
            evidence_id TEXT NOT NULL REFERENCES evidence(id) ON DELETE CASCADE,
            version_num INTEGER NOT NULL DEFAULT 1,
            file_name   TEXT NOT NULL DEFAULT '',
            file_path   TEXT NOT NULL DEFAULT '',
            file_size   INTEGER NOT NULL DEFAULT 0,
            sha256      TEXT NOT NULL DEFAULT '',
            uploaded_by TEXT NOT NULL DEFAULT '',
            notes       TEXT NOT NULL DEFAULT '',
            created_at  TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS assessment_plan_controls (
            id            TEXT PRIMARY KEY,
            assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
            program_id    TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            control_code  TEXT NOT NULL,
            methods       TEXT NOT NULL DEFAULT 'Examine, Interview, Test',
            assessor      TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS assessment_determinations (
            id              TEXT PRIMARY KEY,
            program_id      TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            assessment_id   TEXT NOT NULL DEFAULT '',
            control_code    TEXT NOT NULL,
            objective_id    TEXT NOT NULL,
            determination   TEXT NOT NULL DEFAULT 'Not assessed',
            examine_notes   TEXT NOT NULL DEFAULT '',
            interview_notes TEXT NOT NULL DEFAULT '',
            test_notes      TEXT NOT NULL DEFAULT '',
            assessed_by     TEXT NOT NULL DEFAULT '',
            assessed_at     TEXT NOT NULL,
            UNIQUE (program_id, objective_id)
        );

        CREATE TABLE IF NOT EXISTS assessment_results_revisions (
            id              TEXT PRIMARY KEY,
            assessment_id   TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
            program_id      TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            rev_number      INTEGER NOT NULL DEFAULT 1,
            title           TEXT NOT NULL,
            summary         TEXT NOT NULL DEFAULT '',
            findings_opened INTEGER NOT NULL DEFAULT 0,
            published_by    TEXT NOT NULL DEFAULT '',
            published_at    TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS stig_checklists (
            id           TEXT PRIMARY KEY,
            program_id   TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            system_id    TEXT NOT NULL DEFAULT '',
            asset_code   TEXT NOT NULL DEFAULT '',
            benchmark_id TEXT NOT NULL DEFAULT '',
            title        TEXT NOT NULL,
            version      TEXT NOT NULL DEFAULT '1.0',
            imported_by  TEXT NOT NULL DEFAULT '',
            imported_at  TEXT NOT NULL,
            total_rules  INTEGER NOT NULL DEFAULT 0,
            open_count   INTEGER NOT NULL DEFAULT 0,
            naf_count    INTEGER NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS poam_milestones (
            id           TEXT PRIMARY KEY,
            poam_id      TEXT NOT NULL REFERENCES poam_items(id) ON DELETE CASCADE,
            seq          INTEGER NOT NULL DEFAULT 1,
            title        TEXT NOT NULL,
            due_date     TEXT NOT NULL DEFAULT '',
            status       TEXT NOT NULL DEFAULT 'Open',
            owner        TEXT NOT NULL DEFAULT '',
            completed_at TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS poam_date_slips (
            id            TEXT PRIMARY KEY,
            poam_id       TEXT NOT NULL REFERENCES poam_items(id) ON DELETE CASCADE,
            previous_date TEXT NOT NULL DEFAULT '',
            new_date      TEXT NOT NULL DEFAULT '',
            reason        TEXT NOT NULL DEFAULT '',
            changed_by    TEXT NOT NULL DEFAULT '',
            changed_at    TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS risk_acceptances (
            id         TEXT PRIMARY KEY,
            risk_id    TEXT NOT NULL REFERENCES risks(id) ON DELETE CASCADE,
            program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            step_role  TEXT NOT NULL,
            actor      TEXT NOT NULL,
            decision   TEXT NOT NULL,
            rationale  TEXT NOT NULL DEFAULT '',
            expires_on TEXT NOT NULL DEFAULT '',
            decided_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS conmon_runs (
            id            TEXT PRIMARY KEY,
            check_id      TEXT NOT NULL REFERENCES conmon_checks(id) ON DELETE CASCADE,
            program_id    TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            run_date      TEXT NOT NULL,
            result        TEXT NOT NULL DEFAULT 'Pass',
            summary       TEXT NOT NULL DEFAULT '',
            evidence_code TEXT NOT NULL DEFAULT '',
            recorded_by   TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS gate_approvals (
            id         TEXT PRIMARY KEY,
            gate_id    TEXT NOT NULL REFERENCES lifecycle_gates(id) ON DELETE CASCADE,
            program_id TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            rmf_role   TEXT NOT NULL,
            approver   TEXT NOT NULL,
            status     TEXT NOT NULL DEFAULT 'Approved',
            comment    TEXT NOT NULL DEFAULT '',
            decided_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS gate_outcomes (
            id            TEXT PRIMARY KEY,
            gate_id       TEXT NOT NULL REFERENCES lifecycle_gates(id) ON DELETE CASCADE,
            outcome_code  TEXT NOT NULL,
            status        TEXT NOT NULL DEFAULT 'Addressed',
            evidence_note TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS authorization_decisions (
            id                 TEXT PRIMARY KEY,
            program_id         TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            gate_id            TEXT NOT NULL DEFAULT '',
            decision_type      TEXT NOT NULL,
            status             TEXT NOT NULL,
            ao_name            TEXT NOT NULL DEFAULT '',
            issued_on          TEXT NOT NULL DEFAULT '',
            expires_on         TEXT NOT NULL DEFAULT '',
            conditions_summary TEXT NOT NULL DEFAULT '',
            created_at         TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS authorization_conditions (
            id          TEXT PRIMARY KEY,
            program_id  TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            code        TEXT NOT NULL,
            description TEXT NOT NULL,
            poam_code   TEXT NOT NULL DEFAULT '',
            due_date    TEXT NOT NULL DEFAULT '',
            status      TEXT NOT NULL DEFAULT 'Open'
        );

        CREATE TABLE IF NOT EXISTS ssp_revision_snapshots (
            revision_id    TEXT PRIMARY KEY REFERENCES ssp_revisions(id) ON DELETE CASCADE,
            program_id     TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            snapshot_json  TEXT NOT NULL,
            issm_signed_by TEXT NOT NULL DEFAULT '',
            issm_signed_at TEXT NOT NULL DEFAULT '',
            ao_signed_by   TEXT NOT NULL DEFAULT '',
            ao_signed_at   TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS ssp_comments (
            id          TEXT PRIMARY KEY,
            program_id  TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            section_key TEXT NOT NULL,
            author      TEXT NOT NULL,
            author_role TEXT NOT NULL DEFAULT '',
            body        TEXT NOT NULL,
            resolved    INTEGER NOT NULL DEFAULT 0,
            created_at  TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS federated_artifacts (
            id                       TEXT PRIMARY KEY,
            source_system            TEXT NOT NULL,
            external_id              TEXT NOT NULL UNIQUE,
            title                    TEXT NOT NULL,
            artifact_type            TEXT NOT NULL,
            project_space            TEXT NOT NULL DEFAULT '',
            author                   TEXT NOT NULL DEFAULT '',
            external_url             TEXT NOT NULL DEFAULT '',
            last_modified            TEXT NOT NULL DEFAULT '',
            classification           TEXT NOT NULL DEFAULT 'CUI',
            version_label            TEXT NOT NULL DEFAULT 'v1.0',
            sha256                   TEXT NOT NULL DEFAULT '',
            summary                  TEXT NOT NULL DEFAULT '',
            content_markdown         TEXT NOT NULL DEFAULT '',
            diagram_spec_json        TEXT NOT NULL DEFAULT '',
            suggested_controls_json  TEXT NOT NULL DEFAULT '[]',
            suggested_objectives_json TEXT NOT NULL DEFAULT '[]',
            ai_highlights_json       TEXT NOT NULL DEFAULT '[]'
        );

        CREATE TABLE IF NOT EXISTS lru_software_artifacts (
            id                TEXT PRIMARY KEY,
            program_id        TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            system_id         TEXT NOT NULL DEFAULT '',
            asset_id          TEXT NOT NULL REFERENCES inventory_assets(id) ON DELETE CASCADE,
            code              TEXT NOT NULL,
            name              TEXT NOT NULL,
            artifact_kind     TEXT NOT NULL DEFAULT 'Firmware',
            version           TEXT NOT NULL DEFAULT '1.0.0',
            target_version    TEXT NOT NULL DEFAULT '',
            component_id      TEXT NOT NULL DEFAULT '',
            sha256            TEXT NOT NULL DEFAULT '',
            sbom_format       TEXT NOT NULL DEFAULT 'CycloneDX 1.5',
            sbom_status       TEXT NOT NULL DEFAULT 'Verified',
            sbom_generated_at TEXT NOT NULL DEFAULT '',
            supplier          TEXT NOT NULL DEFAULT '',
            updated_at        TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sbom_packages (
            id            TEXT PRIMARY KEY,
            software_id   TEXT NOT NULL REFERENCES lru_software_artifacts(id) ON DELETE CASCADE,
            program_id    TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            purl          TEXT NOT NULL DEFAULT '',
            package_name  TEXT NOT NULL,
            version       TEXT NOT NULL,
            fixed_version TEXT NOT NULL DEFAULT '',
            license       TEXT NOT NULL DEFAULT 'Proprietary',
            cve_id        TEXT NOT NULL DEFAULT '',
            cve_severity  TEXT NOT NULL DEFAULT '',
            cvss_score    TEXT NOT NULL DEFAULT '',
            finding_id    TEXT NOT NULL DEFAULT '',
            status        TEXT NOT NULL DEFAULT 'Clean'
        );

        CREATE TABLE IF NOT EXISTS assessment_systems (
            id                 TEXT PRIMARY KEY,
            assessment_id      TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
            program_id         TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
            system_id          TEXT NOT NULL REFERENCES systems(id) ON DELETE CASCADE,
            scope_note         TEXT NOT NULL DEFAULT '',
            status             TEXT NOT NULL DEFAULT 'In Assessment',
            controls_assessed  INTEGER NOT NULL DEFAULT 0,
            controls_satisfied INTEGER NOT NULL DEFAULT 0,
            open_findings      INTEGER NOT NULL DEFAULT 0,
            UNIQUE(assessment_id, system_id)
        );

        CREATE INDEX IF NOT EXISTS idx_ref_params_ctl ON ref_parameters(control_code);
        CREATE INDEX IF NOT EXISTS idx_ref_obj_ctl ON ref_objectives(control_code);
        CREATE INDEX IF NOT EXISTS idx_ref_cci_ctl ON ref_ccis(control_code);
        CREATE INDEX IF NOT EXISTS idx_ref_res_ctl ON ref_resiliency_links(control_code);
        CREATE INDEX IF NOT EXISTS idx_cci_prog ON component_control_implementations(program_id, control_id);
        CREATE INDEX IF NOT EXISTS idx_cci_sys ON component_control_implementations(system_id);
        CREATE INDEX IF NOT EXISTS idx_req_alloc_sys ON requirement_allocations(system_id);
        CREATE INDEX IF NOT EXISTS idx_req_map_ctl ON requirement_control_mappings(program_id, control_code);
        CREATE INDEX IF NOT EXISTS idx_ev_cit_ctl ON evidence_citations(program_id, control_code);
        CREATE INDEX IF NOT EXISTS idx_asmt_det_ctl ON assessment_determinations(program_id, control_code);
        CREATE INDEX IF NOT EXISTS idx_poam_ms_poam ON poam_milestones(poam_id);
        CREATE INDEX IF NOT EXISTS idx_gate_app_gate ON gate_approvals(gate_id);
        CREATE INDEX IF NOT EXISTS idx_sw_asset ON lru_software_artifacts(asset_id);
        CREATE INDEX IF NOT EXISTS idx_sw_prog ON lru_software_artifacts(program_id);
        CREATE INDEX IF NOT EXISTS idx_sbom_pkg_sw ON sbom_packages(software_id);
        CREATE INDEX IF NOT EXISTS idx_asmt_sys_asmt ON assessment_systems(assessment_id);
        CREATE INDEX IF NOT EXISTS idx_asmt_sys_sys ON assessment_systems(system_id);
        ",
    )?;

    run_versioned_migrations(conn)?;
    Ok(())
}

fn has_column(conn: &Connection, table: &str, column: &str) -> AppResult<bool> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let cols = stmt
        .query_map([], |r| r.get::<_, String>(1))?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(cols.iter().any(|c| c.eq_ignore_ascii_case(column)))
}

fn add_column_if_missing(conn: &Connection, table: &str, col_def: &str, col_name: &str) -> AppResult<()> {
    if !has_column(conn, table, col_name)? {
        conn.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {col_def};"))?;
    }
    Ok(())
}

fn run_versioned_migrations(conn: &Connection) -> AppResult<()> {
    let current_ver: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;

    if current_ver < 1 {
        add_column_if_missing(conn, "ai_drafts", "previous_text TEXT NOT NULL DEFAULT ''", "previous_text")?;
        add_column_if_missing(conn, "controls", "sort_key TEXT NOT NULL DEFAULT ''", "sort_key")?;
        add_column_if_missing(conn, "findings", "deactivated_reason TEXT NOT NULL DEFAULT ''", "deactivated_reason")?;
        add_column_if_missing(conn, "findings", "reactivate_on TEXT NOT NULL DEFAULT ''", "reactivate_on")?;
        add_column_if_missing(conn, "risks", "response TEXT NOT NULL DEFAULT 'Mitigate'", "response")?;
        add_column_if_missing(conn, "risks", "accepted_until TEXT NOT NULL DEFAULT ''", "accepted_until")?;
        add_column_if_missing(conn, "ppsm_entries", "cal_level TEXT NOT NULL DEFAULT 'Green'", "cal_level")?;
        add_column_if_missing(conn, "inventory_assets", "system_id TEXT NOT NULL DEFAULT ''", "system_id")?;
        add_column_if_missing(conn, "inventory_assets", "sha256 TEXT NOT NULL DEFAULT ''", "sha256")?;

        // Normalize legacy enum/status casing to the single canonical vocabulary
        conn.execute_batch(
            "
            UPDATE controls SET implementation_status = 'Partially implemented' WHERE LOWER(implementation_status) = 'partially implemented';
            UPDATE controls SET implementation_status = 'Not implemented' WHERE LOWER(implementation_status) = 'not implemented';
            UPDATE controls SET baseline_status = 'In baseline' WHERE LOWER(baseline_status) = 'in baseline';
            UPDATE controls SET baseline_status = 'Tailored out' WHERE LOWER(baseline_status) = 'tailored out';
            UPDATE controls SET assessment_status = 'Partially satisfied' WHERE LOWER(assessment_status) = 'partially satisfied';
            UPDATE controls SET assessment_status = 'Other than satisfied' WHERE LOWER(assessment_status) = 'other than satisfied';
            UPDATE controls SET assessment_status = 'Not assessed' WHERE LOWER(assessment_status) = 'not assessed';
            UPDATE controls SET responsibility = 'System-specific' WHERE LOWER(responsibility) = 'system-specific';

            UPDATE findings SET status = 'In remediation' WHERE LOWER(status) = 'in remediation';
            UPDATE poam_items SET status = 'In progress' WHERE LOWER(status) = 'in progress';
            UPDATE security_plans SET status = 'In review' WHERE LOWER(status) = 'in review';
            UPDATE policies SET status = 'In review' WHERE LOWER(status) = 'in review';
            UPDATE policies SET status = 'Effective' WHERE LOWER(status) = 'published';
            UPDATE evidence SET kind = 'Test report' WHERE LOWER(kind) = 'test report';

            PRAGMA user_version = 1;
            ",
        )?;
    }

    if current_ver < 2 {
        add_column_if_missing(conn, "systems", "parent_system_id TEXT NOT NULL DEFAULT ''", "parent_system_id")?;
        add_column_if_missing(conn, "systems", "boundary_status TEXT NOT NULL DEFAULT 'In Boundary'", "boundary_status")?;
        add_column_if_missing(conn, "controls", "provider_id TEXT NOT NULL DEFAULT ''", "provider_id")?;
        add_column_if_missing(conn, "controls", "tailoring_rationale TEXT NOT NULL DEFAULT ''", "tailoring_rationale")?;
        conn.execute_batch("PRAGMA user_version = 2;")?;
    }

    if current_ver < 3 {
        add_column_if_missing(conn, "evidence", "source_system TEXT NOT NULL DEFAULT 'Local'", "source_system")?;
        add_column_if_missing(conn, "evidence", "external_id TEXT NOT NULL DEFAULT ''", "external_id")?;
        add_column_if_missing(conn, "evidence", "external_url TEXT NOT NULL DEFAULT ''", "external_url")?;
        add_column_if_missing(conn, "evidence", "content_preview TEXT NOT NULL DEFAULT ''", "content_preview")?;
        add_column_if_missing(conn, "evidence", "diagram_spec_json TEXT NOT NULL DEFAULT ''", "diagram_spec_json")?;
        conn.execute_batch("PRAGMA user_version = 3;")?;
    }

    if current_ver < 4 {
        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS product_elements (
                id                     TEXT PRIMARY KEY,
                product_id             TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
                code                   TEXT NOT NULL,
                name                   TEXT NOT NULL,
                kind                   TEXT NOT NULL DEFAULT 'Subsystem',
                claimed_controls_json  TEXT NOT NULL DEFAULT '[]',
                extracted_component_id TEXT NOT NULL DEFAULT '',
                description            TEXT NOT NULL DEFAULT '',
                created_at             TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS product_control_assessments (
                id               TEXT PRIMARY KEY,
                product_id       TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
                element_id       TEXT NOT NULL DEFAULT '',
                control_code     TEXT NOT NULL,
                determination    TEXT NOT NULL DEFAULT 'Not assessed',
                rationale        TEXT NOT NULL DEFAULT '',
                evidence_summary TEXT NOT NULL DEFAULT '',
                assessed_by      TEXT NOT NULL DEFAULT '',
                assessed_at      TEXT NOT NULL,
                published        INTEGER NOT NULL DEFAULT 0,
                UNIQUE(product_id, control_code)
            );

            CREATE TABLE IF NOT EXISTS program_adoptions (
                id                    TEXT PRIMARY KEY,
                program_id            TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
                source_kind           TEXT NOT NULL DEFAULT 'product',
                source_id             TEXT NOT NULL,
                source_code           TEXT NOT NULL,
                source_name           TEXT NOT NULL,
                version               TEXT NOT NULL DEFAULT '1.0.0',
                delta_status          TEXT NOT NULL DEFAULT 'Inherited',
                modified_note         TEXT NOT NULL DEFAULT '',
                claimed_controls_json TEXT NOT NULL DEFAULT '[]',
                adopted_at            TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_prod_el_prod ON product_elements(product_id);
            CREATE INDEX IF NOT EXISTS idx_prod_asmt_prod ON product_control_assessments(product_id);
            CREATE INDEX IF NOT EXISTS idx_prog_adopt_prog ON program_adoptions(program_id);
            ",
        )?;
        add_column_if_missing(conn, "components", "source_product_id TEXT NOT NULL DEFAULT ''", "source_product_id")?;
        add_column_if_missing(conn, "components", "claimed_controls_json TEXT NOT NULL DEFAULT '[]'", "claimed_controls_json")?;
        add_column_if_missing(conn, "requirements", "origin TEXT NOT NULL DEFAULT 'Customer-specific'", "origin")?;
        conn.execute_batch("PRAGMA user_version = 4;")?;
    }

    if current_ver < 5 {
        add_column_if_missing(conn, "products", "version INTEGER NOT NULL DEFAULT 1", "version")?;
        add_column_if_missing(conn, "products", "published_on TEXT NOT NULL DEFAULT '2026-11-13'", "published_on")?;
        add_column_if_missing(conn, "products", "configs_json TEXT NOT NULL DEFAULT '[]'", "configs_json")?;
        add_column_if_missing(conn, "product_elements", "parent_code TEXT NOT NULL DEFAULT ''", "parent_code")?;
        add_column_if_missing(conn, "product_elements", "configs_json TEXT NOT NULL DEFAULT '[]'", "configs_json")?;
        add_column_if_missing(conn, "product_elements", "library_pin TEXT NOT NULL DEFAULT ''", "library_pin")?;
        add_column_if_missing(conn, "product_elements", "library_pin_version INTEGER NOT NULL DEFAULT 0", "library_pin_version")?;
        add_column_if_missing(conn, "programs", "business_line TEXT NOT NULL DEFAULT 'AD'", "business_line")?;
        add_column_if_missing(conn, "programs", "sponsor TEXT NOT NULL DEFAULT ''", "sponsor")?;
        add_column_if_missing(conn, "programs", "start_date TEXT NOT NULL DEFAULT ''", "start_date")?;
        add_column_if_missing(conn, "programs", "target_date TEXT NOT NULL DEFAULT ''", "target_date")?;
        add_column_if_missing(conn, "programs", "roles_json TEXT NOT NULL DEFAULT '{}'", "roles_json")?;
        conn.execute_batch("PRAGMA user_version = 5;")?;
    }

    if current_ver < 6 {
        let tx = conn.unchecked_transaction()?;
        tx.execute_batch(
            "
            DROP TABLE IF EXISTS changes;
            DROP TABLE IF EXISTS connection_ports;

            INSERT OR IGNORE INTO ai_agents (id, code, name, capability, model_name, description, enabled, runs_count)
            VALUES ('ai-upstream', 'AGT-UPSTREAM', 'Upstream Component Sync', 'Component Reuse & Upstream Offers', 'Deterministic Diff', 'Queues program-level control narrative improvements for upstream component maintainers.', 1, 0);

            UPDATE controls SET implementation_status = 'Partially implemented' WHERE LOWER(implementation_status) = 'partially implemented';
            UPDATE suppliers SET risk_level = 'Moderate' WHERE LOWER(risk_level) = 'medium';

            UPDATE product_elements
            SET extracted_component_id = CASE extracted_component_id
                WHEN 'lib-07' THEN 'cmp-1'
                WHEN 'lib-10' THEN 'cmp-3'
                WHEN 'lib-19' THEN 'cmp-2'
                WHEN 'lib-28' THEN 'cmp-7'
                ELSE extracted_component_id
            END
            WHERE extracted_component_id IN ('lib-07', 'lib-10', 'lib-19', 'lib-28')
              AND NOT EXISTS (
                  SELECT 1 FROM components c WHERE c.id = product_elements.extracted_component_id
              );
            ",
        )?;

        let ctl_rows: Vec<(String, String, String)> = {
            let mut st = tx.prepare("SELECT id, code, family FROM controls")?;
            st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        for (cid, code, fam) in ctl_rows {
            let by_code = canonical_control_family(&code);
            let next_fam = if by_code != "Program Control" {
                by_code
            } else {
                canonical_control_family(&fam)
            };
            if fam != next_fam {
                tx.execute(
                    "UPDATE controls SET family = ?1 WHERE id = ?2",
                    params![next_fam, cid],
                )?;
            }
        }

        let prog_roles_rows: Vec<(String, String, String)> = {
            let mut st = tx.prepare(
                "SELECT p.id, p.roles_json, p.created_at FROM programs p
                 WHERE TRIM(p.roles_json) NOT IN ('', '{}')
                   AND (SELECT COUNT(*) FROM program_roles pr WHERE pr.program_id = p.id) = 0",
            )?;
            st.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        let fallback_ts = now_iso();
        for (pid, raw_roles, created_at) in prog_roles_rows {
            let assigned_at = if created_at.trim().is_empty() {
                fallback_ts.as_str()
            } else {
                created_at.as_str()
            };
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw_roles) {
                for (key, rmf_role) in [
                    ("ao", "Authorizing Official (AO)"),
                    ("issm", "ISSM"),
                    ("isso", "ISSO"),
                    ("owner", "System Owner (SO)"),
                    ("lead", "Lead Assessor (SCA)"),
                ] {
                    if let Some(name) = val
                        .get(key)
                        .and_then(|v| v.as_str())
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                    {
                        let rid = format!("{pid}-role-{key}");
                        tx.execute(
                            "INSERT OR IGNORE INTO program_roles (id, program_id, user_name, rmf_role, assigned_at)
                             VALUES (?1, ?2, ?3, ?4, ?5)",
                            params![rid, pid, name, rmf_role, assigned_at],
                        )?;
                    }
                }
                if let Some(arr) = val.get("assessors").and_then(|v| v.as_array()) {
                    for (idx, item) in arr.iter().enumerate() {
                        if let Some(name) = item.as_str().map(str::trim).filter(|s| !s.is_empty()) {
                            let rid = format!("{pid}-role-asmt-{idx}");
                            tx.execute(
                                "INSERT OR IGNORE INTO program_roles (id, program_id, user_name, rmf_role, assigned_at)
                                 VALUES (?1, ?2, ?3, 'Assessor (SCA)', ?4)",
                                params![rid, pid, name, assigned_at],
                            )?;
                        }
                    }
                }
            }
        }

        tx.execute_batch("PRAGMA user_version = 6;")?;
        tx.commit()?;
    }

    if current_ver < 7 {
        add_column_if_missing(conn, "systems", "product_id TEXT NOT NULL DEFAULT ''", "product_id")?;
        add_column_if_missing(
            conn,
            "systems",
            "assessment_status TEXT NOT NULL DEFAULT 'In Assessment'",
            "assessment_status",
        )?;
        add_column_if_missing(conn, "findings", "system_id TEXT NOT NULL DEFAULT ''", "system_id")?;

        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS lru_software_artifacts (
                id                TEXT PRIMARY KEY,
                program_id        TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
                system_id         TEXT NOT NULL DEFAULT '',
                asset_id          TEXT NOT NULL REFERENCES inventory_assets(id) ON DELETE CASCADE,
                code              TEXT NOT NULL,
                name              TEXT NOT NULL,
                artifact_kind     TEXT NOT NULL DEFAULT 'Firmware',
                version           TEXT NOT NULL DEFAULT '1.0.0',
                target_version    TEXT NOT NULL DEFAULT '',
                component_id      TEXT NOT NULL DEFAULT '',
                sha256            TEXT NOT NULL DEFAULT '',
                sbom_format       TEXT NOT NULL DEFAULT 'CycloneDX 1.5',
                sbom_status       TEXT NOT NULL DEFAULT 'Verified',
                sbom_generated_at TEXT NOT NULL DEFAULT '',
                supplier          TEXT NOT NULL DEFAULT '',
                updated_at        TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sbom_packages (
                id            TEXT PRIMARY KEY,
                software_id   TEXT NOT NULL REFERENCES lru_software_artifacts(id) ON DELETE CASCADE,
                program_id    TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
                purl          TEXT NOT NULL DEFAULT '',
                package_name  TEXT NOT NULL,
                version       TEXT NOT NULL,
                fixed_version TEXT NOT NULL DEFAULT '',
                license       TEXT NOT NULL DEFAULT 'Proprietary',
                cve_id        TEXT NOT NULL DEFAULT '',
                cve_severity  TEXT NOT NULL DEFAULT '',
                cvss_score    TEXT NOT NULL DEFAULT '',
                finding_id    TEXT NOT NULL DEFAULT '',
                status        TEXT NOT NULL DEFAULT 'Clean'
            );

            CREATE TABLE IF NOT EXISTS assessment_systems (
                id                 TEXT PRIMARY KEY,
                assessment_id      TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
                program_id         TEXT NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
                system_id          TEXT NOT NULL REFERENCES systems(id) ON DELETE CASCADE,
                scope_note         TEXT NOT NULL DEFAULT '',
                status             TEXT NOT NULL DEFAULT 'In Assessment',
                controls_assessed  INTEGER NOT NULL DEFAULT 0,
                controls_satisfied INTEGER NOT NULL DEFAULT 0,
                open_findings      INTEGER NOT NULL DEFAULT 0,
                UNIQUE(assessment_id, system_id)
            );

            CREATE INDEX IF NOT EXISTS idx_sw_asset ON lru_software_artifacts(asset_id);
            CREATE INDEX IF NOT EXISTS idx_sw_prog ON lru_software_artifacts(program_id);
            CREATE INDEX IF NOT EXISTS idx_sbom_pkg_sw ON sbom_packages(software_id);
            CREATE INDEX IF NOT EXISTS idx_asmt_sys_asmt ON assessment_systems(assessment_id);
            CREATE INDEX IF NOT EXISTS idx_asmt_sys_sys ON assessment_systems(system_id);
            ",
        )?;

        crate::db::seed_v2::ensure_decomposition_and_multisystem_seeded(conn)?;
        conn.execute_batch("PRAGMA user_version = 7;")?;
    }

    if current_ver < 8 {
        crate::db::seed_v2::ensure_decomposition_and_multisystem_seeded(conn)?;
        conn.execute_batch("PRAGMA user_version = 8;")?;
    }

    Ok(())
}
