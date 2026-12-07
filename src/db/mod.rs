pub mod reference;
pub mod schema;
pub mod seed;
pub mod seed_extended;
pub mod seed_federated;
pub mod seed_reuse;
pub mod seed_v2;

use std::path::Path;

use rusqlite::Connection;

use crate::error::AppResult;

/// Open (or create) the SQLite database, enable WAL + foreign keys, migrate schema, and seed demo workspace if empty.
pub fn init_db(path: &Path) -> AppResult<Connection> {
    if let Some(parent) = path.parent()
        && !parent.as_os_str().is_empty()
    {
        std::fs::create_dir_all(parent).map_err(crate::error::AppError::internal)?;
    }
    let conn = Connection::open(path)?;
    configure(&conn)?;
    schema::migrate(&conn)?;
    reference::ensure_reference_seeded(&conn)?;
    seed::ensure_seeded(&conn)?;
    seed_federated::ensure_federated_seeded(&conn)?;
    seed_reuse::ensure_reuse_seeded(&conn)?;
    Ok(conn)
}

/// Clear workspace tables and run the full seed pipeline so reset matches a fresh startup.
pub fn reseed_workspace(conn: &mut Connection) -> AppResult<()> {
    {
        let tx = conn.transaction()?;
        seed::clear_all_tables(&tx)?;
        tx.commit()?;
    }
    reference::ensure_reference_seeded(conn)?;
    seed::seed_fresh_workspace(conn)?;
    seed_federated::ensure_federated_seeded(conn)?;
    seed_reuse::ensure_reuse_seeded(conn)?;
    Ok(())
}

/// Open an in-memory SQLite database for automated tests.
#[cfg(test)]
pub fn init_memory_db() -> AppResult<Connection> {
    let conn = Connection::open_in_memory()?;
    configure(&conn)?;
    schema::migrate(&conn)?;
    reference::ensure_reference_seeded(&conn)?;
    seed::ensure_seeded(&conn)?;
    seed_federated::ensure_federated_seeded(&conn)?;
    seed_reuse::ensure_reuse_seeded(&conn)?;
    Ok(conn)
}

fn configure(conn: &Connection) -> AppResult<()> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA busy_timeout = 5000;
         PRAGMA foreign_keys = ON;",
    )?;
    Ok(())
}
