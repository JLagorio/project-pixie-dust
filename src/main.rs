mod db;
mod error;
mod models;
mod routes;
mod services;
mod state;

#[cfg(test)]
mod tests;

use std::{env, net::SocketAddr, path::PathBuf};

use tokio::net::TcpListener;

use crate::db::init_db;
use crate::routes::api_router;
use crate::state::AppState;

#[tokio::main]
async fn main() {
    let here = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let web_dir = env::var("PA_WEB_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| here.join("web/dist"));
    let db_path = env::var("PA_DB")
        .map(PathBuf::from)
        .unwrap_or_else(|_| here.join("data/program-assurance.db"));

    let conn = init_db(&db_path).expect("failed to initialize SQLite database");
    let state = AppState::new(conn, db_path.clone(), web_dir.clone());
    let app = api_router(state);

    let port: u16 = env::var("PORT")
        .ok()
        .and_then(|s| s.parse().ok())
        .unwrap_or(4000);
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    println!(
        "Program Assurance on http://{addr}  (db: {}, web: {})",
        db_path.display(),
        web_dir.display()
    );
    let listener = match TcpListener::bind(addr).await {
        Ok(l) => l,
        Err(err) if err.kind() == std::io::ErrorKind::AddrInUse => {
            eprintln!(
                "Error: http://{addr} is already in use by another process. Run 'lsof -ti tcp:{port} | xargs kill' or 'PORT=4100 ./run.sh'."
            );
            std::process::exit(1);
        }
        Err(err) => {
            eprintln!("Error: failed to bind http://{addr}: {err}");
            std::process::exit(1);
        }
    };
    axum::serve(listener, app).await.expect("serve");
}
