use std::{
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex, MutexGuard,
    },
    time::{SystemTime, UNIX_EPOCH},
};

use axum::http::HeaderMap;
use rusqlite::{params, Connection, Transaction};

use crate::error::AppResult;

/// Shared server state injected into all Axum route handlers.
#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Mutex<Connection>>,
    pub db_path: PathBuf,
    pub web_dir: PathBuf,
    pub seq: Arc<AtomicU64>,
}

impl AppState {
    pub fn new(conn: Connection, db_path: PathBuf, web_dir: PathBuf) -> Self {
        Self {
            db: Arc::new(Mutex::new(conn)),
            db_path,
            web_dir,
            seq: Arc::new(AtomicU64::new(100)),
        }
    }

    pub fn db(&self) -> MutexGuard<'_, Connection> {
        self.db.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn next_id(&self, prefix: &str) -> String {
        let n = self.seq.fetch_add(1, Ordering::Relaxed);
        let millis = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        format!("{prefix}-{:x}-{n}", millis & 0xffff_ffff)
    }
}

/// Extract the acting workspace user name from `X-Actor` header or fallback.
pub fn actor_from_headers(headers: &HeaderMap) -> String {
    headers
        .get("x-actor")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("Ingrid Solberg")
        .to_string()
}

/// Convert epoch seconds into `(year, month, day, hour, minute, second)` using civil calendar math.
fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = y + if m <= 2 { 1 } else { 0 };
    (y, m as u32, d as u32)
}

fn days_from_civil(y: i64, m: u32, d: u32) -> i64 {
    let y = y - if m <= 2 { 1 } else { 0 };
    let era = if y >= 0 { y } else { y - 399 } / 400;
    let yoe = (y - era * 400) as u64;
    let m = m as u64;
    let d = d as u64;
    let doy = (153 * (if m > 2 { m - 3 } else { m + 9 }) + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + (doe as i64) - 719_468
}

/// Current UTC timestamp as RFC-3339 `YYYY-MM-DDTHH:MM:SSZ`.
pub fn now_iso() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let days = secs.div_euclid(86_400);
    let rem = secs.rem_euclid(86_400);
    let (y, m, d) = civil_from_days(days);
    let hh = rem / 3600;
    let mm = (rem % 3600) / 60;
    let ss = rem % 60;
    format!("{y:04}-{m:02}-{d:02}T{hh:02}:{mm:02}:{ss:02}Z")
}

/// Current UTC date `YYYY-MM-DD` plus `offset_days`.
pub fn today_plus_days(offset_days: i64) -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let days = secs.div_euclid(86_400) + offset_days;
    let (y, m, d) = civil_from_days(days);
    format!("{y:04}-{m:02}-{d:02}")
}

/// Add `days` to a `YYYY-MM-DD` date string (or current date if malformed).
pub fn add_days_to_date(iso_date: &str, offset_days: i64) -> String {
    let parts: Vec<&str> = iso_date.split('-').collect();
    if parts.len() >= 3
        && let (Ok(y), Ok(m), Ok(d)) = (
            parts[0].parse::<i64>(),
            parts[1].parse::<u32>(),
            parts[2].chars().take(2).collect::<String>().parse::<u32>(),
        )
    {
        let target = days_from_civil(y, m, d) + offset_days;
        let (ny, nm, nd) = civil_from_days(target);
        return format!("{ny:04}-{nm:02}-{nd:02}");
    }
    today_plus_days(offset_days)
}

/// Record an immutable audit event in `audit_events` inside an open SQLite transaction.
pub fn record_audit(
    tx: &Transaction<'_>,
    actor: &str,
    action: &str,
    entity_type: &str,
    entity_id: &str,
    program_id: Option<&str>,
    summary: &str,
) -> AppResult<()> {
    tx.execute(
        "INSERT INTO audit_events (actor, action, entity_type, entity_id, program_id, summary, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![actor, action, entity_type, entity_id, program_id, summary, now_iso()],
    )?;
    Ok(())
}

/// Generate the next collision-free sequential code (`PREFIX-NNN`) for a table using MAX numeric suffix.
pub fn next_code_seq(
    conn: &Connection,
    table: &str,
    program_id: Option<&str>,
    prefix: &str,
    min_start: i64,
) -> AppResult<String> {
    let sql = if program_id.is_some() {
        format!("SELECT code FROM {table} WHERE program_id = ?1")
    } else {
        format!("SELECT code FROM {table}")
    };
    let mut stmt = conn.prepare(&sql)?;
    let codes: Vec<String> = if let Some(pid) = program_id {
        stmt.query_map([pid], |r| r.get(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    } else {
        stmt.query_map([], |r| r.get(0))?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };

    let prefix_upper = format!("{}-", prefix.to_uppercase());
    let mut max_num = min_start - 1;
    for c in codes {
        let up = c.trim().to_uppercase();
        if let Some(rest) = up.strip_prefix(&prefix_upper) {
            let digits: String = rest.chars().take_while(|ch| ch.is_ascii_digit()).collect();
            if let Ok(n) = digits.parse::<i64>() {
                if n > max_num {
                    max_num = n;
                }
            }
        }
    }
    Ok(format!("{}-{:03}", prefix.to_uppercase(), max_num + 1))
}
