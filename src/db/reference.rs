use std::sync::OnceLock;

use rusqlite::{params, Connection};
use serde::Deserialize;

use crate::error::{AppError, AppResult};

const REFERENCE_BUNDLE_JSON: &str = include_str!("../../data/reference-bundle.json");

#[derive(Debug, Deserialize)]
struct RefBundle {
    controls: Vec<RefControlRow>,
    parameters: Vec<RefParamRow>,
    objectives: Vec<RefObjectiveRow>,
    profiles: Vec<RefProfileRow>,
    ccis: Vec<RefCciRow>,
    sse_outcomes: Vec<RefSseOutcomeRow>,
    resiliency_techniques: Vec<RefResTechRow>,
    resiliency_links: Vec<RefResLinkRow>,
    attack_techniques: Vec<RefAttackRow>,
}

#[derive(Debug, Deserialize)]
struct RefControlRow {
    code: String,
    family: String,
    title: String,
    is_enhancement: bool,
    parent_code: String,
    statement: String,
    guidance: String,
    implementation_level: String,
    withdrawn: bool,
    examine_objects: String,
    interview_objects: String,
    test_objects: String,
}

#[derive(Debug, Deserialize)]
struct RefParamRow {
    control_code: String,
    param_id: String,
    label: String,
    guidelines: String,
    select_choices: Vec<String>,
    select_how_many: String,
}

#[derive(Debug, Deserialize)]
struct RefObjectiveRow {
    control_code: String,
    part_id: String,
    label: String,
    prose: String,
    methods: String,
}

#[derive(Debug, Deserialize)]
struct RefProfileRow {
    id: String,
    name: String,
    kind: String,
    description: String,
    control_codes: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct RefCciRow {
    cci_id: String,
    definition: String,
    cci_type: String,
    control_code: String,
}

#[derive(Debug, Deserialize)]
struct RefSseOutcomeRow {
    code: String,
    process_code: String,
    process_title: String,
    process_group: String,
    title: String,
    ordinal: i64,
}

#[derive(Debug, Deserialize)]
struct RefResTechRow {
    code: String,
    title: String,
    prose: String,
    ordinal: i64,
}

#[derive(Debug, Deserialize)]
struct RefResLinkRow {
    control_code: String,
    technique_code: String,
    approach_code: String,
    approach_title: String,
    relation: String,
}

#[derive(Debug, Deserialize)]
struct RefAttackRow {
    technique_id: String,
    name: String,
    tactic: String,
    description: String,
    mapped_controls: Vec<String>,
}

static PARSED_BUNDLE: OnceLock<Result<RefBundle, String>> = OnceLock::new();

fn bundle() -> AppResult<&'static RefBundle> {
    let res = PARSED_BUNDLE.get_or_init(|| {
        serde_json::from_str::<RefBundle>(REFERENCE_BUNDLE_JSON)
            .map_err(|e| format!("Failed to parse reference-bundle.json: {e}"))
    });
    match res {
        Ok(b) => Ok(b),
        Err(e) => Err(AppError::Internal(e.clone())),
    }
}

pub fn ensure_reference_seeded(conn: &Connection) -> AppResult<()> {
    let count: i64 = conn.query_row("SELECT COUNT(*) FROM ref_controls", [], |r| r.get(0))?;
    if count > 0 {
        return Ok(());
    }

    let b = bundle()?;
    let tx = conn.unchecked_transaction()?;

    {
        let mut stmt = tx.prepare(
            "INSERT OR REPLACE INTO ref_controls
             (code, family, title, is_enhancement, parent_code, statement, guidance, implementation_level, withdrawn, examine_objects, interview_objects, test_objects)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)",
        )?;
        for c in &b.controls {
            stmt.execute(params![
                c.code,
                c.family,
                c.title,
                if c.is_enhancement { 1 } else { 0 },
                c.parent_code,
                c.statement,
                c.guidance,
                c.implementation_level,
                if c.withdrawn { 1 } else { 0 },
                c.examine_objects,
                c.interview_objects,
                c.test_objects,
            ])?;
        }
    }

    {
        let mut stmt = tx.prepare(
            "INSERT OR REPLACE INTO ref_parameters
             (param_id, control_code, label, guidelines, select_choices_json, select_how_many)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        )?;
        for p in &b.parameters {
            let choices = serde_json::to_string(&p.select_choices).unwrap_or_else(|_| "[]".into());
            stmt.execute(params![
                p.param_id,
                p.control_code,
                p.label,
                p.guidelines,
                choices,
                p.select_how_many,
            ])?;
        }
    }

    {
        let mut stmt = tx.prepare(
            "INSERT OR REPLACE INTO ref_objectives
             (part_id, control_code, label, prose, methods)
             VALUES (?1, ?2, ?3, ?4, ?5)",
        )?;
        for o in &b.objectives {
            stmt.execute(params![o.part_id, o.control_code, o.label, o.prose, o.methods])?;
        }
    }

    {
        let mut stmt = tx.prepare(
            "INSERT OR REPLACE INTO ref_profiles
             (id, name, kind, description, control_codes_json)
             VALUES (?1, ?2, ?3, ?4, ?5)",
        )?;
        for pr in &b.profiles {
            let codes = serde_json::to_string(&pr.control_codes).unwrap_or_else(|_| "[]".into());
            stmt.execute(params![pr.id, pr.name, pr.kind, pr.description, codes])?;
        }
    }

    {
        let mut stmt = tx.prepare(
            "INSERT OR REPLACE INTO ref_ccis
             (cci_id, definition, cci_type, control_code)
             VALUES (?1, ?2, ?3, ?4)",
        )?;
        for cci in &b.ccis {
            stmt.execute(params![cci.cci_id, cci.definition, cci.cci_type, cci.control_code])?;
        }
    }

    {
        let mut stmt = tx.prepare(
            "INSERT OR REPLACE INTO ref_sse_outcomes
             (code, process_code, process_title, process_group, title, ordinal)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        )?;
        for s in &b.sse_outcomes {
            stmt.execute(params![
                s.code,
                s.process_code,
                s.process_title,
                s.process_group,
                s.title,
                s.ordinal
            ])?;
        }
    }

    {
        let mut stmt = tx.prepare(
            "INSERT OR REPLACE INTO ref_resiliency_techniques
             (code, title, prose, ordinal)
             VALUES (?1, ?2, ?3, ?4)",
        )?;
        for t in &b.resiliency_techniques {
            stmt.execute(params![t.code, t.title, t.prose, t.ordinal])?;
        }
    }

    {
        let mut stmt = tx.prepare(
            "INSERT OR REPLACE INTO ref_resiliency_links
             (control_code, technique_code, approach_code, approach_title, relation)
             VALUES (?1, ?2, ?3, ?4, ?5)",
        )?;
        for l in &b.resiliency_links {
            stmt.execute(params![
                l.control_code,
                l.technique_code,
                l.approach_code,
                l.approach_title,
                l.relation
            ])?;
        }
    }

    {
        let mut stmt = tx.prepare(
            "INSERT OR REPLACE INTO ref_attack_techniques
             (technique_id, name, tactic, description, mapped_controls_json)
             VALUES (?1, ?2, ?3, ?4, ?5)",
        )?;
        for a in &b.attack_techniques {
            let ctls = serde_json::to_string(&a.mapped_controls).unwrap_or_else(|_| "[]".into());
            stmt.execute(params![a.technique_id, a.name, a.tactic, a.description, ctls])?;
        }
    }

    tx.commit()?;
    Ok(())
}
