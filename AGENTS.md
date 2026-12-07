# Repository Guidelines (`AGENTS.md`)

This repository (`project-pixie-dust`) is a **standalone** full-stack Rust + React + SQLite Program Assurance application. There is no Supabase, TanStack Start, or external design-system monorepo dependency.

## Stack & Module Boundaries

1. **Rust Backend (`src/`, `Cargo.toml`)**
   - Rust Edition 2024, `axum` 0.8, `tokio` 1.x, `serde` / `serde_json`, and `rusqlite` 0.43 (`bundled` SQLite in WAL mode with `PRAGMA foreign_keys = ON`).
   - `src/db/schema.rs` owns DDL and incremental `PRAGMA user_version` migrations. Never break idempotent startup on an existing `data/program-assurance.db`.
   - `src/db/reference.rs` embeds `data/reference-bundle.json` at compile time (`include_str!`). To change reference parsing, edit `scripts/build_reference_bundle.py` (which reads `reference/*.gz`) and regenerate `data/reference-bundle.json`.
   - `src/routes/*.rs` expose JSON/binary endpoints under `/api/*`; `src/models.rs` holds request/response structs; `src/services/assurance.rs` holds shared domain rollups and search.

2. **Web Frontend (`web/`)**
   - Vite 8 + React 19 + TypeScript + Tailwind CSS v4 + `lucide-react`.
   - Shared UI controls live in `web/src/components/primitives/` (`DataTable`, `Dialog`, `Drawer`, `RecordPreviewDrawer`, `RecordLayout`, `Select`, `DatePicker`, `LineTabs`, `StatusBadge`, `Editable`, `ConfirmDialog`, `RowActionsMenu`, `CommandPalette`, `FileDropzone`, `Toast`). Reuse these primitives instead of introducing competing widget libraries or ad-hoc modal/table markup.
   - Canonical domain statuses, severities, roles, and sort/select helpers live in `web/src/lib/vocabulary.ts`. Keep backend status strings (`src/db/schema.rs`, `src/routes/*.rs`) and `vocabulary.ts` aligned.
   - Client routing is handled via `web/src/lib/routes.ts`, `web/src/context/AppContext.tsx`, and `web/src/App.tsx`. All backend calls go through `web/src/api/client.ts` with matching types in `web/src/types.ts`.

3. **Spreadsheet Core (`packages/spreadsheet-core/`)**
   - Workspace package `@ledger/spreadsheet-core` providing framework-independent workbook operations, A1 cell addressing, delimited/XLSX import-export, and `@ironcalc/wasm` evaluation. Keep it free of React or app-specific imports.

## Build, Dev, and Verification Commands

Run these from the repository root:

- `npm install`: install Node workspace dependencies (`web` and `packages/spreadsheet-core`).
- `./run.sh`: build `web/dist` and launch the release Rust server on `http://127.0.0.1:4000` (override port with `PORT`, DB path with `PA_DB`).
- `cargo run` + `npm run dev`: run backend (`:4000`) and Vite HMR dev server (`:5173`, proxying `/api`) side-by-side.
- `cargo test`: run all Rust backend and in-memory SQLite tests (`src/tests.rs`).
- `npm run typecheck`: run `tsc --noEmit` on `packages/spreadsheet-core` and `web`.
- `npm test`: run `packages/spreadsheet-core` Vitest tests.
- `npm run build`: verify a clean production frontend bundle in `web/dist`.

Always run `cargo test`, `npm run typecheck`, and `npm run build` before finishing code changes.

## Cleanup & Evolution Conventions

- **Prefer normalized relational tables over legacy flat columns:** Several early tables in `src/db/schema.rs` retain legacy text/JSON columns (e.g., `requirements.control_codes`, `requirements.allocated_to`, `programs.roles_json`) alongside normalized join tables (`requirement_control_mappings`, `requirement_allocations`, `program_roles`, `evidence_citations`, `assessment_determinations`). When adding or refactoring features, treat the relational join tables as authoritative and avoid introducing new JSON-in-TEXT relationships.
- **Keep page modules focused:** Several page files (`web/src/pages/AssuranceShowPages.tsx`, `WorkspaceRecordShowPages.tsx`, `ProgramWizardPage.tsx`) bundle many views in a single file. When making substantial changes to one of those views, extract focused subcomponents/files rather than growing multi-thousand-line files further.
- **Unify styling tokens:** Global theme variables live in `web/src/index.css`. Prefer consistent semantic tokens and shared primitives over one-off inline colour overrides.
