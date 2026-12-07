pub mod assurance;
pub mod catalog;
pub mod controls;
pub mod evidence;
pub mod governance;
pub mod product_reuse;
pub mod programs;
pub mod records;
pub mod reference;
pub mod sctm;
pub mod ssp;
pub mod system;
pub mod workspace;

use std::path::Component;

use axum::{
    body::Body,
    extract::State,
    http::{header, StatusCode, Uri},
    response::Response,
    Router,
};

use crate::state::AppState;

pub fn api_router(state: AppState) -> Router {
    Router::new()
        .merge(programs::router())
        .merge(controls::router())
        .merge(evidence::router())
        .merge(assurance::router())
        .merge(ssp::router())
        .merge(workspace::router())
        .merge(catalog::router())
        .merge(product_reuse::router())
        .merge(system::router())
        .merge(governance::router())
        .merge(records::router())
        .merge(reference::router())
        .merge(sctm::router())
        .fallback(serve_spa)
        .with_state(state)
}

fn content_type_for(ext: &str) -> &'static str {
    match ext.to_ascii_lowercase().as_str() {
        "html" => "text/html; charset=utf-8",
        "js" | "mjs" => "application/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" | "map" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "ico" => "image/x-icon",
        "woff2" => "font/woff2",
        "woff" => "font/woff",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

async fn serve_spa(State(state): State<AppState>, uri: Uri) -> Response {
    let raw_path = uri.path().trim_start_matches('/');
    if raw_path.starts_with("api/") || raw_path == "api" {
        return Response::builder()
            .status(StatusCode::NOT_FOUND)
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(r#"{"error":"API route not found"}"#))
            .unwrap();
    }

    let mut candidate = state.web_dir.clone();
    let mut safe = true;
    for comp in std::path::Path::new(raw_path).components() {
        match comp {
            Component::Normal(seg) => candidate.push(seg),
            Component::CurDir => {}
            _ => {
                safe = false;
                break;
            }
        }
    }

    if safe && !raw_path.is_empty() && candidate.is_file() {
        if let Ok(bytes) = std::fs::read(&candidate) {
            let ext = candidate
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("");
            let cache = if raw_path.starts_with("assets/") {
                "public, max-age=31536000, immutable"
            } else {
                "no-cache"
            };
            return Response::builder()
                .status(StatusCode::OK)
                .header(header::CONTENT_TYPE, content_type_for(ext))
                .header(header::CACHE_CONTROL, cache)
                .body(Body::from(bytes))
                .unwrap();
        }
    }

    let index_path = state.web_dir.join("index.html");
    match std::fs::read(&index_path) {
        Ok(bytes) => Response::builder()
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, "text/html; charset=utf-8")
            .header(header::CACHE_CONTROL, "no-store")
            .body(Body::from(bytes))
            .unwrap(),
        Err(_) => Response::builder()
            .status(StatusCode::SERVICE_UNAVAILABLE)
            .header(header::CONTENT_TYPE, "text/plain; charset=utf-8")
            .body(Body::from(
                "Frontend bundle not built yet. Run `cd rust-app/web && npm run build` or `./rust-app/run.sh`.",
            ))
            .unwrap(),
    }
}
