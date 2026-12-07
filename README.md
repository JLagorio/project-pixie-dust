# Project Pixie Dust (Rust + React + SQLite)

A standalone full-stack Program Assurance application (**Project Pixie Dust**) powered by a Rust (`axum` + bundled `rusqlite`) backend over a local SQLite database and a Vite + React 19 + TypeScript + Tailwind CSS v4 + `shadcn/ui` frontend.

## Quick Start

Prerequisites: Rust toolchain (Rust 1.85+ / Edition 2024) and Node.js 22.12+.

```sh
./run.sh                    # installs JS deps if needed, builds web/dist, starts server on http://127.0.0.1:4000
PORT=4100 ./run.sh          # run on an alternate port
```

For hot-reloading frontend development:

```sh
cargo run                   # terminal 1: Rust API server on http://127.0.0.1:4000
npm run dev                 # terminal 2: Vite dev server on http://127.0.0.1:5173 (proxies /api -> :4000)
```

The SQLite database defaults to `data/project-pixie-dust.db` (or existing `data/program-assurance.db`; override via `PPD_DB` / `PA_DB`; override static web assets directory via `PPD_WEB_DIR` / `PA_WEB_DIR`). Use `POST /api/reset` or **Backup & database -> Reset local database** in the UI to restore the seed dataset.

## Repository Layout

- `src/` — Rust (`axum` 0.8 + `rusqlite` 0.43 + `tokio`) backend:
  - `src/main.rs`, `src/state.rs`, `src/error.rs`, `src/models.rs` — Server entry point, shared SQLite state, error types, and typed DTOs.
  - `src/db/` — Relational SQLite schema & `PRAGMA user_version` migrations (`schema.rs`), compile-time embedded OSCAL/CCI/800-160 reference catalog (`reference.rs`), and idempotent workspace seeders (`seed.rs`, `seed_v2.rs`, `seed_extended.rs`, `seed_federated.rs`, `seed_reuse.rs`).
  - `src/services/` — Assurance rollups, traceability chain resolution, SLA due dates, OSCAL JSON export, and search (`assurance.rs`).
  - `src/routes/` — REST endpoints under `/api/*` (`assurance.rs`, `catalog.rs`, `controls.rs`, `evidence.rs`, `governance.rs`, `product_reuse.rs`, `programs.rs`, `records.rs`, `reference.rs`, `sctm.rs`, `ssp.rs`, `system.rs`, `workspace.rs`) plus SPA static asset fallback.
  - `src/tests.rs` — In-memory SQLite + router integration tests.
- `web/` — React 19 + TypeScript + Vite + Tailwind CSS v4 SPA:
  - `web/src/api/client.ts` & `web/src/types.ts` — Typed API client and frontend DTOs.
  - `web/src/context/AppContext.tsx` & `web/src/lib/routes.ts` — Active workspace/program state, actor switching, and client routing.
  - `web/src/lib/vocabulary.ts` — Canonical status, severity, responsibility, kind, and role enums.
  - `web/src/lib/sctm-formulas.ts` — SCTM workbook formula evaluation using `@project-pixie-dust/spreadsheet-core` A1 addressing.
  - `web/src/components/` — `ui/` (`shadcn/ui` primitives), `layout/` (`AppShell`, `RecordUtilitiesBar`), and `primitives/` (`DataTable`, `Dialog`, `Drawer`, `RecordPreviewDrawer`, `RecordLayout`, `Select`, `DatePicker`, `LineTabs`, `StatusBadge`, `Editable`, `CommandPalette`, `FileDropzone`, etc.).
  - `web/src/pages/` — Workspace and program views (Home, Portfolio, Program Wizard, Overview, Lifecycle, System Hub, Controls, SCTM Workbook, Requirements, Evidence, Documents/SSP, Assessments & Findings, STIG, Risks & POA&M, Authorization, Products/Components/Suppliers, Library, Review Queue, My Work, People & Roles, Event Log, AI Agents, Settings).
- `packages/spreadsheet-core/` (`@project-pixie-dust/spreadsheet-core`) — Framework-independent workbook model, A1 reference utilities, CSV/TSV/XLSX interchange, and `@ironcalc/wasm` calculation worker.
- `reference/` & `scripts/build_reference_bundle.py` — Pinned gzipped NIST SP 800-53 Rev 5 OSCAL catalog/profiles, DISA CCI list, and NIST SP 800-160 v1r1/v2r1 datasets, plus the offline Python 3 script that compiles them into `data/reference-bundle.json`.

## Verification Commands

```sh
cargo test                  # Rust backend unit & API integration tests (in-memory SQLite)
npm run typecheck           # TypeScript check across packages/spreadsheet-core and web
npm test                    # Vitest suite for packages/spreadsheet-core
npm run build               # Production Vite bundle -> web/dist
python3 scripts/build_reference_bundle.py   # Rebuild data/reference-bundle.json from reference/
```
