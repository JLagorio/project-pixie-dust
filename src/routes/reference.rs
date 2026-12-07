use std::collections::HashSet;

use axum::{
    extract::{Path, Query, State},
    routing::get,
    Json, Router,
};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::services::assurance::natural_control_sort_key;
use crate::state::AppState;

#[derive(Debug, Serialize)]
pub struct RefControlSummary {
    pub code: String,
    pub family: String,
    pub title: String,
    pub is_enhancement: bool,
    pub parent_code: String,
    pub implementation_level: String,
    pub withdrawn: bool,
}

#[derive(Debug, Serialize)]
pub struct RefParameter {
    pub param_id: String,
    pub control_code: String,
    pub label: String,
    pub guidelines: String,
    pub select_choices: Vec<String>,
    pub select_how_many: String,
}

#[derive(Debug, Serialize)]
pub struct RefObjective {
    pub part_id: String,
    pub control_code: String,
    pub label: String,
    pub prose: String,
    pub methods: String,
}

#[derive(Debug, Serialize)]
pub struct RefCci {
    pub cci_id: String,
    pub definition: String,
    pub cci_type: String,
    pub control_code: String,
}

#[derive(Debug, Serialize)]
pub struct RefResiliencyLink {
    pub control_code: String,
    pub technique_code: String,
    pub approach_code: String,
    pub approach_title: String,
    pub relation: String,
}

#[derive(Debug, Serialize)]
pub struct RefControlDetail {
    pub code: String,
    pub family: String,
    pub title: String,
    pub is_enhancement: bool,
    pub parent_code: String,
    pub statement: String,
    pub guidance: String,
    pub implementation_level: String,
    pub withdrawn: bool,
    pub examine_objects: String,
    pub interview_objects: String,
    pub test_objects: String,
    pub parameters: Vec<RefParameter>,
    pub objectives: Vec<RefObjective>,
    pub ccis: Vec<RefCci>,
    pub resiliency_links: Vec<RefResiliencyLink>,
}

#[derive(Debug, Serialize)]
pub struct RefProfile {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub description: String,
    pub control_count: usize,
    pub control_codes: Vec<String>,
}

#[derive(Debug, Serialize)]
pub struct RefResiliencyTechnique {
    pub code: String,
    pub title: String,
    pub prose: String,
    pub ordinal: i64,
    pub links: Vec<RefResiliencyLink>,
}

#[derive(Debug, Serialize)]
pub struct RefSseOutcome {
    pub code: String,
    pub process_code: String,
    pub process_title: String,
    pub process_group: String,
    pub title: String,
    pub ordinal: i64,
}

#[derive(Debug, Serialize)]
pub struct RefAttackTechnique {
    pub technique_id: String,
    pub name: String,
    pub tactic: String,
    pub description: String,
    pub mapped_controls: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct ControlsQuery {
    pub family: Option<String>,
    pub q: Option<String>,
    pub baseline: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct ControlCodeQuery {
    pub control_code: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct AttackQuery {
    pub tactic: Option<String>,
    pub control_code: Option<String>,
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/api/reference/controls", get(list_controls))
        .route("/api/reference/controls/{code}", get(get_control))
        .route("/api/reference/profiles", get(list_profiles))
        .route("/api/reference/resiliency", get(list_resiliency))
        .route("/api/reference/sse-outcomes", get(list_sse_outcomes))
        .route("/api/reference/ccis", get(list_ccis))
        .route("/api/reference/attack-techniques", get(list_attack_techniques))
}

pub(crate) async fn list_controls(
    State(st): State<AppState>,
    Query(q): Query<ControlsQuery>,
) -> AppResult<Json<Vec<RefControlSummary>>> {
    let db = st.db();
    let baseline_codes: Option<HashSet<String>> = if let Some(b) = q.baseline.as_deref() {
        let json_str: Option<String> = db
            .query_row(
                "SELECT control_codes_json FROM ref_profiles WHERE LOWER(id) = LOWER(?1)",
                [b],
                |r| r.get(0),
            )
            .ok();
        json_str.map(|s| {
            serde_json::from_str::<Vec<String>>(&s)
                .unwrap_or_default()
                .into_iter()
                .map(|c| c.to_uppercase())
                .collect()
        })
    } else {
        None
    };

    let mut stmt = db.prepare(
        "SELECT code, family, title, is_enhancement, parent_code, implementation_level, withdrawn
         FROM ref_controls",
    )?;
    let mut rows = stmt
        .query_map([], |r| {
            Ok(RefControlSummary {
                code: r.get(0)?,
                family: r.get(1)?,
                title: r.get(2)?,
                is_enhancement: r.get::<_, i64>(3)? != 0,
                parent_code: r.get(4)?,
                implementation_level: r.get(5)?,
                withdrawn: r.get::<_, i64>(6)? != 0,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let fam_filter = q.family.as_deref().map(|s| s.trim().to_uppercase()).filter(|s| !s.is_empty());
    let text_filter = q.q.as_deref().map(|s| s.trim().to_lowercase()).filter(|s| !s.is_empty());

    rows.retain(|c| {
        if let Some(ref f) = fam_filter
            && c.family.to_uppercase() != *f
        {
            return false;
        }
        if let Some(ref base_set) = baseline_codes
            && !base_set.contains(&c.code.to_uppercase())
        {
            return false;
        }
        if let Some(ref txt) = text_filter {
            return c.code.to_lowercase().contains(txt) || c.title.to_lowercase().contains(txt);
        }
        true
    });

    rows.sort_by_key(|c| natural_control_sort_key(&c.code));
    Ok(Json(rows))
}

pub(crate) async fn get_control(
    State(st): State<AppState>,
    Path(code): Path<String>,
) -> AppResult<Json<RefControlDetail>> {
    let db = st.db();
    let mut detail = db
        .query_row(
            "SELECT code, family, title, is_enhancement, parent_code, statement, guidance,
                    implementation_level, withdrawn, examine_objects, interview_objects, test_objects
             FROM ref_controls WHERE UPPER(code) = UPPER(?1) LIMIT 1",
            [&code],
            |r| {
                Ok(RefControlDetail {
                    code: r.get(0)?,
                    family: r.get(1)?,
                    title: r.get(2)?,
                    is_enhancement: r.get::<_, i64>(3)? != 0,
                    parent_code: r.get(4)?,
                    statement: r.get(5)?,
                    guidance: r.get(6)?,
                    implementation_level: r.get(7)?,
                    withdrawn: r.get::<_, i64>(8)? != 0,
                    examine_objects: r.get(9)?,
                    interview_objects: r.get(10)?,
                    test_objects: r.get(11)?,
                    parameters: vec![],
                    objectives: vec![],
                    ccis: vec![],
                    resiliency_links: vec![],
                })
            },
        )
        .map_err(|_| AppError::NotFound(format!("Reference control '{code}' not found")))?;

    let mut p_stmt = db.prepare(
        "SELECT param_id, control_code, label, guidelines, select_choices_json, select_how_many
         FROM ref_parameters WHERE UPPER(control_code) = UPPER(?1) ORDER BY param_id",
    )?;
    detail.parameters = p_stmt
        .query_map([&detail.code], |r| {
            let choices_raw: String = r.get(4)?;
            Ok(RefParameter {
                param_id: r.get(0)?,
                control_code: r.get(1)?,
                label: r.get(2)?,
                guidelines: r.get(3)?,
                select_choices: serde_json::from_str(&choices_raw).unwrap_or_default(),
                select_how_many: r.get(5)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut o_stmt = db.prepare(
        "SELECT part_id, control_code, label, prose, methods
         FROM ref_objectives WHERE UPPER(control_code) = UPPER(?1) ORDER BY part_id",
    )?;
    detail.objectives = o_stmt
        .query_map([&detail.code], |r| {
            Ok(RefObjective {
                part_id: r.get(0)?,
                control_code: r.get(1)?,
                label: r.get(2)?,
                prose: r.get(3)?,
                methods: r.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut c_stmt = db.prepare(
        "SELECT cci_id, definition, cci_type, control_code
         FROM ref_ccis WHERE UPPER(control_code) = UPPER(?1) ORDER BY cci_id",
    )?;
    detail.ccis = c_stmt
        .query_map([&detail.code], |r| {
            Ok(RefCci {
                cci_id: r.get(0)?,
                definition: r.get(1)?,
                cci_type: r.get(2)?,
                control_code: r.get(3)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut r_stmt = db.prepare(
        "SELECT control_code, technique_code, approach_code, approach_title, relation
         FROM ref_resiliency_links WHERE UPPER(control_code) = UPPER(?1) ORDER BY approach_code",
    )?;
    detail.resiliency_links = r_stmt
        .query_map([&detail.code], |r| {
            Ok(RefResiliencyLink {
                control_code: r.get(0)?,
                technique_code: r.get(1)?,
                approach_code: r.get(2)?,
                approach_title: r.get(3)?,
                relation: r.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    Ok(Json(detail))
}

pub(crate) async fn list_profiles(State(st): State<AppState>) -> AppResult<Json<Vec<RefProfile>>> {
    let db = st.db();
    let mut stmt = db.prepare(
        "SELECT id, name, kind, description, control_codes_json FROM ref_profiles ORDER BY kind, id",
    )?;
    let rows = stmt
        .query_map([], |r| {
            let raw: String = r.get(4)?;
            let mut codes: Vec<String> = serde_json::from_str(&raw).unwrap_or_default();
            codes.sort_by_key(|c| natural_control_sort_key(c));
            let control_count = codes.len();
            Ok(RefProfile {
                id: r.get(0)?,
                name: r.get(1)?,
                kind: r.get(2)?,
                description: r.get(3)?,
                control_count,
                control_codes: codes,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn list_resiliency(
    State(st): State<AppState>,
) -> AppResult<Json<Vec<RefResiliencyTechnique>>> {
    let db = st.db();
    let mut t_stmt = db.prepare(
        "SELECT code, title, prose, ordinal FROM ref_resiliency_techniques ORDER BY ordinal, code",
    )?;
    let mut techs = t_stmt
        .query_map([], |r| {
            Ok(RefResiliencyTechnique {
                code: r.get(0)?,
                title: r.get(1)?,
                prose: r.get(2)?,
                ordinal: r.get(3)?,
                links: vec![],
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    let mut l_stmt = db.prepare(
        "SELECT control_code, technique_code, approach_code, approach_title, relation
         FROM ref_resiliency_links ORDER BY control_code, approach_code",
    )?;
    let links = l_stmt
        .query_map([], |r| {
            Ok(RefResiliencyLink {
                control_code: r.get(0)?,
                technique_code: r.get(1)?,
                approach_code: r.get(2)?,
                approach_title: r.get(3)?,
                relation: r.get(4)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    for t in &mut techs {
        t.links = links
            .iter()
            .filter(|l| l.technique_code == t.code)
            .map(|l| RefResiliencyLink {
                control_code: l.control_code.clone(),
                technique_code: l.technique_code.clone(),
                approach_code: l.approach_code.clone(),
                approach_title: l.approach_title.clone(),
                relation: l.relation.clone(),
            })
            .collect();
    }

    Ok(Json(techs))
}

async fn list_sse_outcomes(State(st): State<AppState>) -> AppResult<Json<Vec<RefSseOutcome>>> {
    let db = st.db();
    let mut stmt = db.prepare(
        "SELECT code, process_code, process_title, process_group, title, ordinal
         FROM ref_sse_outcomes ORDER BY process_code, ordinal, code",
    )?;
    let rows = stmt
        .query_map([], |r| {
            Ok(RefSseOutcome {
                code: r.get(0)?,
                process_code: r.get(1)?,
                process_title: r.get(2)?,
                process_group: r.get(3)?,
                title: r.get(4)?,
                ordinal: r.get(5)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    Ok(Json(rows))
}

async fn list_ccis(
    State(st): State<AppState>,
    Query(q): Query<ControlCodeQuery>,
) -> AppResult<Json<Vec<RefCci>>> {
    let db = st.db();
    let rows = if let Some(ctl) = q.control_code.as_deref().filter(|s| !s.trim().is_empty()) {
        let mut stmt = db.prepare(
            "SELECT cci_id, definition, cci_type, control_code
             FROM ref_ccis WHERE UPPER(control_code) = UPPER(?1) ORDER BY cci_id",
        )?;
        stmt.query_map([ctl.trim()], |r| {
            Ok(RefCci {
                cci_id: r.get(0)?,
                definition: r.get(1)?,
                cci_type: r.get(2)?,
                control_code: r.get(3)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    } else {
        let mut stmt = db.prepare(
            "SELECT cci_id, definition, cci_type, control_code
             FROM ref_ccis ORDER BY cci_id LIMIT 250",
        )?;
        stmt.query_map([], |r| {
            Ok(RefCci {
                cci_id: r.get(0)?,
                definition: r.get(1)?,
                cci_type: r.get(2)?,
                control_code: r.get(3)?,
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?
    };
    Ok(Json(rows))
}

async fn list_attack_techniques(
    State(st): State<AppState>,
    Query(q): Query<AttackQuery>,
) -> AppResult<Json<Vec<RefAttackTechnique>>> {
    let db = st.db();
    let mut stmt = db.prepare(
        "SELECT technique_id, name, tactic, description, mapped_controls_json
         FROM ref_attack_techniques ORDER BY technique_id",
    )?;
    let mut rows = stmt
        .query_map([], |r| {
            let raw: String = r.get(4)?;
            Ok(RefAttackTechnique {
                technique_id: r.get(0)?,
                name: r.get(1)?,
                tactic: r.get(2)?,
                description: r.get(3)?,
                mapped_controls: serde_json::from_str(&raw).unwrap_or_default(),
            })
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;

    if let Some(tac) = q.tactic.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        rows.retain(|a| a.tactic.eq_ignore_ascii_case(tac));
    }
    if let Some(ctl) = q.control_code.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let target = ctl.to_uppercase();
        rows.retain(|a| a.mapped_controls.iter().any(|c| c.to_uppercase() == target));
    }
    Ok(Json(rows))
}
