import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Download,
  Eye,
  Filter,
  List,
  Redo2,
  RotateCcw,
  Search,
  Sheet as SheetIcon,
  Table2,
  Undo2,
  X,
} from "lucide-react";
import {
  cellAddress,
  parseDelimited,
  serializeDelimited,
} from "@project-pixie-dust/spreadsheet-core";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import { Dialog } from "../components/primitives/Dialog";
import { LineTabs } from "../components/primitives/LineTabs";
import { PreviewTarget, RecordPreviewDrawer } from "../components/primitives/RecordPreviewDrawer";
import { StatusBadge } from "../components/primitives/StatusBadge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { evaluateFormula, type WorkbookMatrices } from "../lib/sctm-formulas";
import {
  computeRiskSeverity,
  CONTROL_ASMT_STATUSES,
  CONTROL_BASELINE_STATUSES,
  CONTROL_IMPL_STATUSES,
  CONTROL_RESPONSIBILITIES,
  EVIDENCE_KINDS,
  EVIDENCE_STATUSES,
  FINDING_SEVERITIES,
  FINDING_STATUSES,
  REQUIREMENT_STATUSES,
  RISK_AO_DECISIONS,
  RISK_LEVEL_5,
  RISK_STATUSES,
} from "../lib/vocabulary";
import type { SctmCellEdit, SctmWorkbookResp } from "../types";

type SheetName = "SCTM" | "Controls" | "Requirements" | "Evidence" | "Findings" | "Risks" | "Analysis";

const SHEETS: SheetName[] = [
  "SCTM",
  "Controls",
  "Requirements",
  "Evidence",
  "Findings",
  "Risks",
  "Analysis",
];

interface SheetColDef {
  key: string;
  label: string;
  width: number;
  editable?: boolean;
  enumKey?: string;
  readOnlyHint?: string;
  mono?: boolean;
}

interface GridRow {
  rowId: string;
  previewKind?: PreviewTarget["kind"];
  previewId?: string;
  cells: string[];
}

interface StagedEntry extends SctmCellEdit {
  origSheet: SheetName;
  rowLabel: string;
  colLabel: string;
}

const SHEET_COLUMNS: Record<SheetName, SheetColDef[]> = {
  SCTM: [
    { key: "code", label: "Control", width: 100, mono: true },
    { key: "title", label: "Title", width: 220 },
    { key: "family", label: "Fam", width: 64, mono: true },
    { key: "baseline_status", label: "Baseline", width: 120, editable: true, enumKey: "baseline" },
    {
      key: "implementation_status",
      label: "Implementation",
      width: 160,
      editable: true,
      enumKey: "impl",
    },
    { key: "assessment_status", label: "Assessment", width: 155, editable: true, enumKey: "asmt" },
    { key: "responsibility", label: "Responsibility", width: 130, editable: true, enumKey: "resp" },
    { key: "owner", label: "Owner", width: 145, editable: true, enumKey: "users" },
    { key: "systems", label: "Subsystems", width: 140 },
    { key: "req_codes", label: "Reqs", width: 120, mono: true },
    { key: "ev_codes", label: "Evidence", width: 120, mono: true },
    { key: "finding_count", label: "Findings", width: 80, mono: true },
    { key: "poam_count", label: "POA&Ms", width: 80, mono: true },
    { key: "stig_open_count", label: "STIG Open", width: 85, mono: true },
    { key: "parameter_values", label: "ODP Summary", width: 220, editable: true },
  ],
  Controls: [
    { key: "code", label: "Code", width: 100, mono: true },
    { key: "title", label: "Title", width: 220 },
    { key: "family", label: "Fam", width: 64, mono: true },
    { key: "baseline_status", label: "Baseline", width: 120, editable: true, enumKey: "baseline" },
    {
      key: "implementation_status",
      label: "Implementation",
      width: 165,
      editable: true,
      enumKey: "impl",
    },
    { key: "assessment_status", label: "Assessment", width: 155, editable: true, enumKey: "asmt" },
    { key: "responsibility", label: "Responsibility", width: 130, editable: true, enumKey: "resp" },
    { key: "owner", label: "Owner", width: 145, editable: true, enumKey: "users" },
    { key: "parameter_values", label: "ODPs", width: 200, editable: true },
    { key: "narrative", label: "Implementation Narrative", width: 340, editable: true },
  ],
  Requirements: [
    { key: "code", label: "Code", width: 105, mono: true },
    { key: "title", label: "Title", width: 230, editable: true },
    { key: "allocated_to", label: "Allocated To", width: 190, editable: true },
    { key: "control_codes", label: "Controls", width: 160, editable: true, mono: true },
    { key: "owner", label: "Owner", width: 145, editable: true, enumKey: "users" },
    { key: "status", label: "Status", width: 130, editable: true, enumKey: "reqStatus" },
    { key: "statement", label: "Statement", width: 340, editable: true },
  ],
  Evidence: [
    { key: "code", label: "Code", width: 105, mono: true },
    { key: "title", label: "Artifact Title", width: 240, editable: true },
    { key: "kind", label: "Kind", width: 150, editable: true, enumKey: "evKind" },
    { key: "control_code", label: "Control", width: 100, editable: true, mono: true },
    { key: "requirement_code", label: "Requirement", width: 110, editable: true, mono: true },
    { key: "owner", label: "Owner", width: 145, editable: true, enumKey: "users" },
    { key: "status", label: "Status", width: 135, editable: true, enumKey: "evStatus" },
    { key: "renew_by", label: "Renew By", width: 120, editable: true, mono: true },
  ],
  Findings: [
    { key: "title", label: "Finding Title", width: 260, editable: true },
    { key: "severity", label: "Severity", width: 110, editable: true, enumKey: "fndSev" },
    { key: "status", label: "Status", width: 135, editable: true, enumKey: "fndStatus" },
    { key: "control_code", label: "Control", width: 100, editable: true, mono: true },
    { key: "asset", label: "Asset / LRU", width: 190, editable: true },
    { key: "owner", label: "Owner", width: 145, editable: true, enumKey: "users" },
    { key: "due_date", label: "Due Date", width: 120, editable: true, mono: true },
  ],
  Risks: [
    { key: "title", label: "Risk Statement", width: 260, editable: true },
    { key: "likelihood", label: "Likelihood", width: 120, editable: true, enumKey: "riskLvl" },
    { key: "impact", label: "Impact", width: 120, editable: true, enumKey: "riskLvl" },
    { key: "severity", label: "Severity", width: 110 },
    { key: "status", label: "Status", width: 130, editable: true, enumKey: "riskStatus" },
    { key: "ao_decision", label: "AO Decision", width: 170, editable: true, enumKey: "riskAo" },
    { key: "control_code", label: "Control", width: 100, editable: true, mono: true },
    { key: "owner", label: "Owner", width: 145, editable: true, enumKey: "users" },
    { key: "due_date", label: "Due Date", width: 120, editable: true, mono: true },
  ],
  Analysis: [
    { key: "metric", label: "Assurance Metric", width: 280 },
    { key: "formula", label: "Live Formula Value", width: 160, editable: true, mono: true },
    { key: "notes", label: "Formula Expression / Scope", width: 340 },
  ],
};

const ANALYSIS_TEMPLATE: Array<[string, string, string]> = [
  ["Total Baseline Controls", "=COUNTA(Controls!A2:A500)", "Live count from Controls!A2:A500"],
  ["Implemented Controls", '=COUNTIF(Controls!E2:E500,"Implemented")', "Controls!E = Implemented"],
  [
    "Partially Implemented",
    '=COUNTIF(Controls!E2:E500,"Partially implemented")',
    "Controls!E = Partially implemented",
  ],
  ["Planned Controls", '=COUNTIF(Controls!E2:E500,"Planned")', "Controls!E = Planned"],
  ["Satisfied Controls", '=COUNTIF(Controls!F2:F500,"Satisfied")', "Controls!F = Satisfied"],
  [
    "Other Than Satisfied",
    '=COUNTIF(Controls!F2:F500,"Other than satisfied")',
    "Controls!F = Other than satisfied",
  ],
  ["Implementation Rate (%)", "=ROUND(B3/B2*100,0)", "=ROUND(B3/B2*100,0)"],
  ["Total Requirements", "=COUNTA(Requirements!A2:A500)", "Requirements!A2:A500"],
  ["Approved Requirements", '=COUNTIF(Requirements!F2:F500,"Approved")', "Requirements!F = Approved"],
  ["Evidence Artifacts", "=COUNTA(Evidence!A2:A500)", "Evidence!A2:A500"],
  ["Accepted Evidence", '=COUNTIF(Evidence!G2:G500,"Accepted")', "Evidence!G = Accepted"],
  ["Open Findings", '=COUNTIF(Findings!C2:C500,"Open")', "Findings!C = Open"],
  [
    "Critical / High Findings",
    '=SUM(COUNTIF(Findings!B2:B500,"Critical"),COUNTIF(Findings!B2:B500,"High"))',
    "Critical + High severity",
  ],
  ["Open STIG Checks (Total)", "=SUM(SCTM!N2:N500)", "Sum across SCTM!N"],
  ["Accepted / Mitigating Risks", '=COUNTIF(Risks!E2:E500,"Accepted")', "Risks!E = Accepted"],
];

const ROW_HEIGHT = 34;
const OVERSCAN = 8;

function diffKey(sheet: SheetName, rowId: string, colKey: string) {
  const normSheet = sheet === "SCTM" || sheet === "Controls" ? "Controls" : sheet;
  return `${normSheet}::${rowId}::${colKey}`;
}

export function SctmWorkbookPage() {
  const { activeProgramId, activeProgram, users, toast, bump, revision, navigate } = useApp();
  const [data, setData] = useState<SctmWorkbookResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetName>("SCTM");

  // Staged edits: keyed by canonical sheet::rowId::colKey
  const [staged, setStaged] = useState<Record<string, StagedEntry>>({});
  const [analysisOverrides, setAnalysisOverrides] = useState<Record<string, string>>({});
  const [undoStack, setUndoStack] = useState<Array<Record<string, StagedEntry>>>([]);
  const [redoStack, setRedoStack] = useState<Array<Record<string, StagedEntry>>>([]);

  // Grid interaction state
  const [cursor, setCursor] = useState<{ row: number; col: number }>({ row: 0, col: 0 });
  const [anchor, setAnchor] = useState<{ row: number; col: number } | null>(null);
  const [editing, setEditing] = useState<{ row: number; col: number; val: string } | null>(null);
  const [formulaDraft, setFormulaDraft] = useState("");
  const [colFilters, setColFilters] = useState<Record<string, Set<string>>>({});
  const [filterPopupCol, setFilterPopupCol] = useState<string | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [findCursor, setFindCursor] = useState(0);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);

  const gridRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(520);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void api
      .getSctmWorkbook(activeProgramId)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setStaged({});
          setUndoStack([]);
          setRedoStack([]);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Failed to load SCTM workbook");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProgramId, revision]);

  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewportH(el.clientHeight || 520));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const enumOptionsFor = useCallback(
    (enumKey?: string): string[] | null => {
      if (!enumKey) return null;
      switch (enumKey) {
        case "baseline":
          return [...CONTROL_BASELINE_STATUSES];
        case "impl":
          return [...CONTROL_IMPL_STATUSES];
        case "asmt":
          return [...CONTROL_ASMT_STATUSES];
        case "resp":
          return [...CONTROL_RESPONSIBILITIES];
        case "users":
          return users.map((u) => u.name);
        case "reqStatus":
          return [...REQUIREMENT_STATUSES];
        case "evKind":
          return [...EVIDENCE_KINDS];
        case "evStatus":
          return [...EVIDENCE_STATUSES];
        case "fndSev":
          return [...FINDING_SEVERITIES];
        case "fndStatus":
          return [...FINDING_STATUSES];
        case "riskLvl":
          return [...RISK_LEVEL_5];
        case "riskStatus":
          return [...RISK_STATUSES];
        case "riskAo":
          return [...RISK_AO_DECISIONS];
        default:
          return null;
      }
    },
    [users],
  );

  const getCellVal = useCallback(
    (targetSheet: SheetName, rowId: string, colKey: string, baseVal: string) => {
      const k = diffKey(targetSheet, rowId, colKey);
      return staged[k]?.new_value ?? baseVal;
    },
    [staged],
  );

  // Build raw GridRows for every sheet (including header in matrix[0] for A1 addressing)
  const allSheetRows = useMemo((): Record<SheetName, GridRow[]> => {
    if (!data) {
      return {
        SCTM: [],
        Controls: [],
        Requirements: [],
        Evidence: [],
        Findings: [],
        Risks: [],
        Analysis: [],
      };
    }

    const sctmRows: GridRow[] = data.controls.map((c) => ({
      rowId: c.id,
      previewKind: "control",
      previewId: c.id,
      cells: [
        c.code,
        c.title,
        c.family,
        getCellVal("SCTM", c.id, "baseline_status", c.baseline_status),
        getCellVal("SCTM", c.id, "implementation_status", c.implementation_status),
        getCellVal("SCTM", c.id, "assessment_status", c.assessment_status),
        getCellVal("SCTM", c.id, "responsibility", c.responsibility),
        getCellVal("SCTM", c.id, "owner", c.owner),
        c.systems,
        c.req_codes,
        c.ev_codes,
        String(c.finding_count),
        String(c.poam_count),
        String(c.stig_open_count),
        getCellVal("SCTM", c.id, "parameter_values", c.parameter_values),
      ],
    }));

    const ctlRows: GridRow[] = data.controls.map((c) => ({
      rowId: c.id,
      previewKind: "control",
      previewId: c.id,
      cells: [
        c.code,
        c.title,
        c.family,
        getCellVal("Controls", c.id, "baseline_status", c.baseline_status),
        getCellVal("Controls", c.id, "implementation_status", c.implementation_status),
        getCellVal("Controls", c.id, "assessment_status", c.assessment_status),
        getCellVal("Controls", c.id, "responsibility", c.responsibility),
        getCellVal("Controls", c.id, "owner", c.owner),
        getCellVal("Controls", c.id, "parameter_values", c.parameter_values),
        getCellVal("Controls", c.id, "narrative", c.narrative),
      ],
    }));

    const reqRows: GridRow[] = data.requirements.map((r) => ({
      rowId: r.id,
      previewKind: "requirement",
      previewId: r.id,
      cells: [
        r.code,
        getCellVal("Requirements", r.id, "title", r.title),
        getCellVal("Requirements", r.id, "allocated_to", r.allocated_to),
        getCellVal("Requirements", r.id, "control_codes", r.control_codes.join(", ")),
        getCellVal("Requirements", r.id, "owner", r.owner),
        getCellVal("Requirements", r.id, "status", r.status),
        getCellVal("Requirements", r.id, "statement", r.statement),
      ],
    }));

    const evRows: GridRow[] = data.evidence.map((e) => ({
      rowId: e.id,
      previewKind: "evidence",
      previewId: e.id,
      cells: [
        e.code,
        getCellVal("Evidence", e.id, "title", e.title),
        getCellVal("Evidence", e.id, "kind", e.kind),
        getCellVal("Evidence", e.id, "control_code", e.control_code),
        getCellVal("Evidence", e.id, "requirement_code", e.requirement_code),
        getCellVal("Evidence", e.id, "owner", e.owner),
        getCellVal("Evidence", e.id, "status", e.status),
        getCellVal("Evidence", e.id, "renew_by", e.renew_by),
      ],
    }));

    const fndRows: GridRow[] = data.findings.map((f) => ({
      rowId: f.id,
      previewKind: "finding",
      previewId: f.id,
      cells: [
        getCellVal("Findings", f.id, "title", f.title),
        getCellVal("Findings", f.id, "severity", f.severity),
        getCellVal("Findings", f.id, "status", f.status),
        getCellVal("Findings", f.id, "control_code", f.control_code),
        getCellVal("Findings", f.id, "asset", f.asset),
        getCellVal("Findings", f.id, "owner", f.owner),
        getCellVal("Findings", f.id, "due_date", f.due_date),
      ],
    }));

    const riskRows: GridRow[] = data.risks.map((r) => {
      const l = getCellVal("Risks", r.id, "likelihood", r.likelihood);
      const im = getCellVal("Risks", r.id, "impact", r.impact);
      const computedSev = computeRiskSeverity(l, im);
      return {
        rowId: r.id,
        previewKind: "risk",
        previewId: r.id,
        cells: [
          getCellVal("Risks", r.id, "title", r.title),
          l,
          im,
          computedSev,
          getCellVal("Risks", r.id, "status", r.status),
          getCellVal("Risks", r.id, "ao_decision", r.ao_decision || "Pending review"),
          getCellVal("Risks", r.id, "control_code", r.control_code),
          getCellVal("Risks", r.id, "owner", r.owner),
          getCellVal("Risks", r.id, "due_date", r.due_date),
        ],
      };
    });

    const analysisRows: GridRow[] = ANALYSIS_TEMPLATE.map(([metric, expr, note], idx) => ({
      rowId: `an-${idx}`,
      cells: [metric, analysisOverrides[`an-${idx}`] ?? expr, note],
    }));

    return {
      SCTM: sctmRows,
      Controls: ctlRows,
      Requirements: reqRows,
      Evidence: evRows,
      Findings: fndRows,
      Risks: riskRows,
      Analysis: analysisRows,
    };
  }, [data, getCellVal, analysisOverrides]);

  const workbookMatrices = useMemo<WorkbookMatrices>(() => {
    const out: WorkbookMatrices = {};
    for (const s of SHEETS) {
      out[s] = [SHEET_COLUMNS[s].map((c) => c.label), ...allSheetRows[s].map((r) => r.cells)];
    }
    return out;
  }, [allSheetRows]);

  const cols = SHEET_COLUMNS[sheet];
  const rawRows = allSheetRows[sheet];

  const displayCell = useCallback(
    (s: SheetName, raw: string) =>
      raw.startsWith("=") ? evaluateFormula(raw, s, workbookMatrices) : raw,
    [workbookMatrices],
  );

  const activeRows = useMemo(() => {
    const filterKeys = Object.entries(colFilters).filter(
      ([k, set]) => k.startsWith(`${sheet}:`) && set.size > 0,
    );
    if (filterKeys.length === 0) return rawRows;
    return rawRows.filter((row) =>
      filterKeys.every(([fk, allowed]) => {
        const colKey = fk.split(":")[1];
        const ci = cols.findIndex((c) => c.key === colKey);
        if (ci < 0) return true;
        return allowed.has(displayCell(sheet, row.cells[ci] ?? ""));
      }),
    );
  }, [rawRows, colFilters, sheet, cols, displayCell]);

  useEffect(() => {
    const row = activeRows[cursor.row];
    const raw = row?.cells[cursor.col] ?? "";
    setFormulaDraft(raw);
  }, [cursor.row, cursor.col, sheet, activeRows]);

  const applyEdits = useCallback(
    (
      edits: Array<{
        rowId: string;
        colKey: string;
        rowLabel: string;
        colLabel: string;
        oldVal: string;
        newVal: string;
      }>,
    ) => {
      if (sheet === "Analysis") {
        setAnalysisOverrides((prev) => {
          const next = { ...prev };
          for (const e of edits) next[e.rowId] = e.newVal;
          return next;
        });
        return;
      }
      setUndoStack((prev) => [...prev.slice(-59), staged]);
      setRedoStack([]);
      setStaged((prev) => {
        const next = { ...prev };
        for (const e of edits) {
          const k = diffKey(sheet, e.rowId, e.colKey);
          const original = next[k]?.old_value ?? e.oldVal;
          if (e.newVal === original) {
            delete next[k];
          } else {
            next[k] = {
              sheet: sheet === "SCTM" ? "Controls" : sheet,
              origSheet: sheet,
              row_id: e.rowId,
              column: e.colKey,
              old_value: original,
              new_value: e.newVal,
              rowLabel: e.rowLabel,
              colLabel: e.colLabel,
            };
          }
        }
        return next;
      });
    },
    [sheet, staged],
  );

  const handleRevertEntry = useCallback(
    (key: string) => {
      setUndoStack((u) => [...u.slice(-59), staged]);
      setRedoStack([]);
      setStaged((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    },
    [staged],
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [...r, staged]);
    setStaged(prev);
    setUndoStack((u) => u.slice(0, -1));
  }, [undoStack, staged]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setUndoStack((u) => [...u.slice(-59), staged]);
    setStaged(next);
    setRedoStack((r) => r.slice(0, -1));
  }, [redoStack, staged]);

  const stagedEntries = useMemo(() => Object.entries(staged), [staged]);

  const handleCommitAll = async () => {
    if (stagedEntries.length === 0) return;
    setCommitting(true);
    try {
      const res = await api.commitSctmChanges(
        activeProgramId,
        stagedEntries.map(([, { sheet: sh, row_id, column, old_value, new_value }]) => ({
          sheet: sh,
          row_id,
          column,
          old_value,
          new_value,
        })),
      );
      toast(`Committed ${res.applied} SCTM changes`);
      setReviewOpen(false);
      bump();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to commit SCTM changes", "error");
    } finally {
      setCommitting(false);
    }
  };

  const findMatches = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return [];
    const hits: Array<{ row: number; col: number }> = [];
    activeRows.forEach((r, ri) => {
      r.cells.forEach((cell, ci) => {
        if (displayCell(sheet, cell).toLowerCase().includes(q)) {
          hits.push({ row: ri, col: ci });
        }
      });
    });
    return hits;
  }, [findQuery, activeRows, displayCell, sheet]);

  const jumpFind = (dir: 1 | -1) => {
    if (findMatches.length === 0) return;
    const nextIdx = (findCursor + dir + findMatches.length) % findMatches.length;
    setFindCursor(nextIdx);
    const target = findMatches[nextIdx];
    setCursor(target);
    if (gridRef.current) {
      gridRef.current.scrollTop = Math.max(0, target.row * ROW_HEIGHT - viewportH / 2);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFindOpen(true);
        return;
      }
      if (mod && e.key.toLowerCase() === "z" && !editing) {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y" && !editing) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (editing) return;
      if (
        document.activeElement &&
        ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)
      ) {
        return;
      }

      const rMax = Math.max(0, activeRows.length - 1);
      const cMax = Math.max(0, cols.length - 1);

      if (e.key === "ArrowDown") {
        e.preventDefault();
        setCursor((c) => ({ row: Math.min(rMax, c.row + 1), col: c.col }));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setCursor((c) => ({ row: Math.max(0, c.row - 1), col: c.col }));
      } else if (e.key === "ArrowRight" || (e.key === "Tab" && !e.shiftKey)) {
        e.preventDefault();
        setCursor((c) => ({ row: c.row, col: Math.min(cMax, c.col + 1) }));
      } else if (e.key === "ArrowLeft" || (e.key === "Tab" && e.shiftKey)) {
        e.preventDefault();
        setCursor((c) => ({ row: c.row, col: Math.max(0, c.col - 1) }));
      } else if (e.key === "Enter" || e.key === "F2") {
        const colDef = cols[cursor.col];
        const row = activeRows[cursor.row];
        if (colDef?.editable && row) {
          e.preventDefault();
          setEditing({ row: cursor.row, col: cursor.col, val: row.cells[cursor.col] ?? "" });
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeRows, cols, cursor, editing, handleUndo, handleRedo]);

  const handleCopy = async () => {
    const r1 = anchor ? Math.min(anchor.row, cursor.row) : cursor.row;
    const r2 = anchor ? Math.max(anchor.row, cursor.row) : cursor.row;
    const c1 = anchor ? Math.min(anchor.col, cursor.col) : cursor.col;
    const c2 = anchor ? Math.max(anchor.col, cursor.col) : cursor.col;
    const lines: string[][] = [];
    for (let r = r1; r <= r2; r++) {
      const row = activeRows[r];
      if (!row) continue;
      lines.push(row.cells.slice(c1, c2 + 1).map((v) => displayCell(sheet, v)));
    }
    const tsv = serializeDelimited(lines, "\t");
    try {
      await navigator.clipboard.writeText(tsv);
      toast(`Copied ${lines.length}×${lines[0]?.length || 1} cells`);
    } catch {
      toast("Clipboard unavailable", "error");
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    if (editing) return;
    const text = e.clipboardData.getData("text/plain");
    if (!text) return;
    e.preventDefault();
    try {
      const matrix = parseDelimited(text, "\t");
      const batch: Array<{
        rowId: string;
        colKey: string;
        rowLabel: string;
        colLabel: string;
        oldVal: string;
        newVal: string;
      }> = [];
      for (let dr = 0; dr < matrix.length; dr++) {
        const targetRow = activeRows[cursor.row + dr];
        if (!targetRow) continue;
        for (let dc = 0; dc < (matrix[dr]?.length || 0); dc++) {
          const targetCol = cols[cursor.col + dc];
          if (!targetCol?.editable) continue;
          const oldVal = targetRow.cells[cursor.col + dc] ?? "";
          const newVal = matrix[dr]?.[dc] ?? "";
          batch.push({
            rowId: targetRow.rowId,
            colKey: targetCol.key,
            rowLabel: targetRow.cells[0] || targetRow.rowId,
            colLabel: targetCol.label,
            oldVal,
            newVal,
          });
        }
      }
      if (batch.length > 0) {
        applyEdits(batch);
        toast(`Pasted into ${batch.length} staged cells`);
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to parse clipboard", "error");
    }
  };

  const handleExportSheet = () => {
    const header = cols.map((c) => c.label);
    const body = activeRows.map((r) => r.cells.map((v) => displayCell(sheet, v)));
    const csv = serializeDelimited([header, ...body], ",", { escapeFormulas: true });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeProgram?.program.code || "program"}-${sheet.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalHeight = activeRows.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportH / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(activeRows.length, startIndex + visibleCount);
  const activeAddress = `${sheet}!${cellAddress({ row: cursor.row + 1, column: cursor.col })}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Controls</h1>
      </div>

      <LineTabs
        ariaLabel="Controls views"
        tabs={[
          { id: "register", label: "Register", count: data?.controls.length },
          { id: "sctm", label: "SCTM workbook" },
          { id: "matrix", label: "Coverage matrix" },
          { id: "resiliency", label: "Cyber resiliency" },
        ]}
        active="sctm"
        onChange={(next) => {
          if (next === "register") navigate("/controls");
          else if (next === "matrix") navigate("/controls?tab=matrix");
          else if (next === "resiliency") navigate("/controls?tab=resiliency");
        }}
      />

      {loadError && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load SCTM workbook</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      )}

      {loading && !data ? (
        <div className="space-y-2 rounded-xl border border-border bg-card p-4">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-[460px] w-full" />
        </div>
      ) : (
        <div
          className="flex h-[calc(100vh-208px)] min-h-[520px] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs"
          onPaste={handlePaste}
        >
          {/* Workbook Header Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex rounded-lg border border-border bg-card p-0.5">
                <button
                  type="button"
                  onClick={() => navigate("/controls")}
                  className="inline-flex items-center gap-1 rounded-md px-3 py-1 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <List className="h-3.5 w-3.5" />
                  List
                </button>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-md bg-muted px-3 py-1 text-xs font-semibold text-foreground"
                >
                  <Table2 className="h-3.5 w-3.5" />
                  Workbook
                </button>
              </div>
              <div className="hidden sm:block text-xs font-semibold text-foreground">
                {data?.program_code} · Master SCTM Workbook
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                title="Undo (Ctrl+Z)"
                className="h-8 px-2.5"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Undo
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={handleRedo}
                disabled={redoStack.length === 0}
                title="Redo (Ctrl+Y)"
                className="h-8 px-2.5"
              >
                <Redo2 className="h-3.5 w-3.5" />
                Redo
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={handleCopy}
                className="h-8 px-2.5"
              >
                Copy TSV
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setFindOpen((v) => !v)}
                className="h-8 px-2.5"
              >
                <Search className="h-3.5 w-3.5" />
                Find
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={handleExportSheet}
                className="h-8 px-2.5"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </Button>
              <Button
                type="button"
                variant={stagedEntries.length > 0 ? "default" : "outline"}
                size="sm"
                disabled={stagedEntries.length === 0}
                onClick={() => setReviewOpen(true)}
                className="h-8"
              >
                <Check className="h-3.5 w-3.5" />
                Review changes ({stagedEntries.length})
              </Button>
            </div>
          </div>

          {/* Formula Bar & Optional Find Bar */}
          <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card px-3.5 py-1.5">
            <div className="min-w-[110px] rounded border border-border bg-muted/50 px-2 py-1 font-mono text-[11.5px] font-semibold text-foreground">
              {activeAddress}
            </div>
            <span className="font-mono text-xs text-muted-foreground">fx</span>
            <Input
              aria-label="Formula bar"
              value={formulaDraft}
              disabled={!cols[cursor.col]?.editable}
              onChange={(e) => setFormulaDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  const row = activeRows[cursor.row];
                  const colDef = cols[cursor.col];
                  if (row && colDef?.editable) {
                    applyEdits([
                      {
                        rowId: row.rowId,
                        colKey: colDef.key,
                        rowLabel: row.cells[0] || row.rowId,
                        colLabel: colDef.label,
                        oldVal: row.cells[cursor.col] ?? "",
                        newVal: formulaDraft,
                      },
                    ]);
                  }
                }
              }}
              placeholder={
                cols[cursor.col]?.editable
                  ? "Edit cell value or =FORMULA…"
                  : "Read-only / computed column"
              }
              className="h-7 min-w-0 flex-1 font-mono text-xs"
            />
            {findOpen && (
              <div className="flex items-center gap-1 rounded-md border border-border bg-muted/50 px-2 py-0.5">
                <Search className="h-3 w-3 text-muted-foreground" />
                <input
                  autoFocus
                  value={findQuery}
                  onChange={(e) => {
                    setFindQuery(e.target.value);
                    setFindCursor(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") jumpFind(e.shiftKey ? -1 : 1);
                    if (e.key === "Escape") setFindOpen(false);
                  }}
                  placeholder="Find in sheet…"
                  className="w-36 bg-transparent text-xs text-foreground focus:outline-none"
                />
                <span className="num text-[11px] text-muted-foreground">
                  {findMatches.length > 0 ? `${findCursor + 1}/${findMatches.length}` : "0"}
                </span>
                <button
                  type="button"
                  onClick={() => jumpFind(1)}
                  className="text-[11px] font-medium text-foreground hover:underline px-1 cursor-pointer"
                >
                  Next
                </button>
                <button
                  type="button"
                  onClick={() => setFindOpen(false)}
                  className="text-muted-foreground cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>

          {/* Virtualized Sheet Viewport */}
          <div
            ref={gridRef}
            onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
            className="relative flex-1 overflow-auto bg-muted/30"
          >
            <div style={{ minWidth: cols.reduce((a, b) => a + b.width, 84) }}>
              {/* Sticky Column Header */}
              <div className="sticky top-0 z-20 flex border-b border-border bg-muted text-[11.5px] font-semibold text-muted-foreground">
                <div className="w-[46px] shrink-0 border-r border-border px-2 py-2 text-center">
                  #
                </div>
                <div className="w-[38px] shrink-0 border-r border-border" />
                {cols.map((col, ci) => {
                  const fKey = `${sheet}:${col.key}`;
                  const hasFilter = (colFilters[fKey]?.size || 0) > 0;
                  return (
                    <div
                      key={col.key}
                      style={{ width: col.width }}
                      className="relative shrink-0 border-r border-border px-2.5 py-2 flex items-center justify-between gap-1 select-none"
                    >
                      <span className="truncate">
                        {col.label}
                        {col.editable && <span className="ml-1 text-muted-foreground">•</span>}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setFilterPopupCol(filterPopupCol === col.key ? null : col.key)
                        }
                        title={`Filter ${col.label}`}
                        className={`rounded p-0.5 hover:bg-background cursor-pointer ${
                          hasFilter ? "text-foreground" : "text-muted-foreground"
                        }`}
                      >
                        <Filter className="h-3 w-3" />
                      </button>

                      {filterPopupCol === col.key && (
                        <ColumnFilterPopover
                          colLabel={col.label}
                          values={Array.from(
                            new Set(rawRows.map((r) => displayCell(sheet, r.cells[ci] ?? ""))),
                          ).sort()}
                          selected={colFilters[fKey] || new Set()}
                          onApply={(nextSet) => {
                            setColFilters((prev) => ({ ...prev, [fKey]: nextSet }));
                            setFilterPopupCol(null);
                          }}
                          onClose={() => setFilterPopupCol(null)}
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Virtual Spacer */}
              <div style={{ height: totalHeight, position: "relative" }}>
                <div style={{ transform: `translateY(${startIndex * ROW_HEIGHT}px)` }}>
                  {activeRows.slice(startIndex, endIndex).map((row, localIdx) => {
                    const ri = startIndex + localIdx;
                    return (
                      <div
                        key={row.rowId}
                        style={{ height: ROW_HEIGHT }}
                        className="flex border-b border-border bg-card hover:bg-muted/30"
                      >
                        <div className="w-[46px] shrink-0 border-r border-border bg-muted/40 px-2 flex items-center justify-center font-mono text-[11px] text-muted-foreground">
                          {ri + 2}
                        </div>
                        <div className="w-[38px] shrink-0 border-r border-border flex items-center justify-center">
                          {row.previewKind && row.previewId ? (
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewTarget({ kind: row.previewKind!, id: row.previewId! })
                              }
                              title="Inspect record"
                              className="inline-grid h-6 w-6 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                        </div>

                        {cols.map((col, ci) => {
                          const raw = row.cells[ci] ?? "";
                          const val = displayCell(sheet, raw);
                          const isCursor = cursor.row === ri && cursor.col === ci;
                          const isEditing = editing?.row === ri && editing?.col === ci;
                          const cellKey = diffKey(sheet, row.rowId, col.key);
                          const isStaged = Boolean(staged[cellKey]);
                          const enumOpts = enumOptionsFor(col.enumKey);
                          const inRange =
                            anchor &&
                            ri >= Math.min(anchor.row, cursor.row) &&
                            ri <= Math.max(anchor.row, cursor.row) &&
                            ci >= Math.min(anchor.col, cursor.col) &&
                            ci <= Math.max(anchor.col, cursor.col);

                          return (
                            <div
                              key={col.key}
                              style={{ width: col.width }}
                              onClick={(e) => {
                                if (e.shiftKey) {
                                  setAnchor(cursor);
                                } else {
                                  setAnchor(null);
                                }
                                setCursor({ row: ri, col: ci });
                              }}
                              onDoubleClick={() => {
                                if (col.editable) {
                                  setEditing({ row: ri, col: ci, val: raw });
                                }
                              }}
                              className={`relative shrink-0 border-r border-border px-2 flex items-center text-[12px] overflow-hidden ${
                                isCursor
                                  ? "ring-2 ring-inset ring-primary bg-primary-soft/20"
                                  : inRange
                                    ? "bg-muted/60"
                                    : isStaged
                                      ? "bg-warning-soft/70"
                                      : ""
                              } ${col.mono ? "font-mono text-[11.5px]" : ""}`}
                            >
                              {isEditing && enumOpts ? (
                                <select
                                  autoFocus
                                  value={editing.val}
                                  onChange={(e) => {
                                    const next = e.target.value;
                                    applyEdits([
                                      {
                                        rowId: row.rowId,
                                        colKey: col.key,
                                        rowLabel: row.cells[0] || row.rowId,
                                        colLabel: col.label,
                                        oldVal: raw,
                                        newVal: next,
                                      },
                                    ]);
                                    setEditing(null);
                                  }}
                                  onBlur={() => setEditing(null)}
                                  className="h-7 w-full rounded border border-primary bg-background px-1 text-xs focus:outline-none"
                                >
                                  {enumOpts.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              ) : isEditing ? (
                                <input
                                  autoFocus
                                  value={editing.val}
                                  onChange={(e) => setEditing({ ...editing, val: e.target.value })}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      applyEdits([
                                        {
                                          rowId: row.rowId,
                                          colKey: col.key,
                                          rowLabel: row.cells[0] || row.rowId,
                                          colLabel: col.label,
                                          oldVal: raw,
                                          newVal: editing.val,
                                        },
                                      ]);
                                      setEditing(null);
                                    } else if (e.key === "Escape") {
                                      setEditing(null);
                                    }
                                  }}
                                  onBlur={() => {
                                    applyEdits([
                                      {
                                        rowId: row.rowId,
                                        colKey: col.key,
                                        rowLabel: row.cells[0] || row.rowId,
                                        colLabel: col.label,
                                        oldVal: raw,
                                        newVal: editing.val,
                                      },
                                    ]);
                                    setEditing(null);
                                  }}
                                  className="h-7 w-full rounded border border-primary bg-background px-1.5 text-xs focus:outline-none"
                                />
                              ) : col.enumKey &&
                                [
                                  "impl",
                                  "asmt",
                                  "baseline",
                                  "reqStatus",
                                  "evStatus",
                                  "fndSev",
                                  "fndStatus",
                                  "riskStatus",
                                ].includes(col.enumKey) ? (
                                <StatusBadge label={val || "—"} />
                              ) : (
                                <span className="truncate text-foreground">{val}</span>
                              )}
                              {isStaged && (
                                <span
                                  title={`Staged edit (was: ${staged[cellKey]?.old_value})`}
                                  className="absolute right-0 top-0 h-2 w-2 bg-warning"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom 7-Sheet Tab Strip */}
          <div className="flex items-center justify-between border-t border-border bg-muted px-3 py-1.5">
            <div className="flex flex-wrap items-center gap-1">
              {SHEETS.map((sh) => {
                const active = sheet === sh;
                return (
                  <button
                    key={sh}
                    type="button"
                    onClick={() => {
                      setSheet(sh);
                      setCursor({ row: 0, col: 0 });
                      setAnchor(null);
                      setEditing(null);
                      setScrollTop(0);
                      if (gridRef.current) gridRef.current.scrollTop = 0;
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs transition cursor-pointer ${
                      active
                        ? "bg-card font-semibold text-foreground shadow-xs"
                        : "font-medium text-muted-foreground hover:bg-card/60"
                    }`}
                  >
                    <SheetIcon className="h-3 w-3" />
                    <span>{sh}</span>
                    <span className="num text-[10.5px] text-muted-foreground">
                      {allSheetRows[sh].length}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="hidden md:block text-[11px] text-muted-foreground">
              Double-click cell or press Enter to edit · TSV Copy/Paste &amp; Formulas supported
            </div>
          </div>
        </div>
      )}

      {/* Review Staged Diffs Modal */}
      <Dialog
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title={`Review staged SCTM changes (${stagedEntries.length})`}
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="text-danger hover:bg-danger-soft"
              onClick={() => {
                setStaged({});
                setReviewOpen(false);
                toast("Discarded staged changes");
              }}
            >
              Discard all
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setReviewOpen(false)}>
              Keep editing
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={committing || stagedEntries.length === 0}
              onClick={handleCommitAll}
            >
              {committing
                ? "Committing…"
                : `Commit ${stagedEntries.length} ${stagedEntries.length === 1 ? "change" : "changes"}`}
            </Button>
          </>
        }
      >
        <div className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border text-xs">
          {stagedEntries.map(([key, ch]) => (
            <div key={key} className="flex items-start justify-between gap-3 p-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    {ch.origSheet}
                  </Badge>
                  <span className="font-semibold text-foreground">{ch.rowLabel}</span>
                  <span className="text-muted-foreground">· {ch.colLabel}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11.5px]">
                  <span className="rounded bg-danger-soft px-1.5 py-0.5 text-danger line-through">
                    {ch.old_value || "(empty)"}
                  </span>
                  <span className="text-muted-foreground">→</span>
                  <span className="rounded bg-success-soft px-1.5 py-0.5 text-success">
                    {ch.new_value || "(empty)"}
                  </span>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => handleRevertEntry(key)}
                title="Revert change"
                aria-label={`Revert ${ch.rowLabel} ${ch.colLabel}`}
                className="text-muted-foreground hover:text-foreground"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      </Dialog>

      <RecordPreviewDrawer target={previewTarget} onClose={() => setPreviewTarget(null)} />
    </div>
  );
}

function ColumnFilterPopover({
  colLabel,
  values,
  selected,
  onApply,
  onClose,
}: {
  colLabel: string;
  values: string[];
  selected: Set<string>;
  onApply: (next: Set<string>) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Set<string>>(() => new Set(selected));
  const [q, setQ] = useState("");
  const shown = values.filter((v) => v.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute left-0 top-full z-30 mt-1 w-60 rounded-lg border border-border bg-card p-2.5 shadow-lg text-xs"
    >
      <div className="mb-1.5 flex items-center justify-between font-semibold text-foreground">
        <span>Filter · {colLabel}</span>
        <button
          type="button"
          onClick={onClose}
          className="text-muted-foreground hover:text-foreground cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search values…"
        className="mb-2 h-7 text-xs"
      />
      <div className="max-h-40 space-y-1 overflow-y-auto">
        {shown.slice(0, 60).map((val) => {
          const checked = draft.has(val);
          return (
            <label key={val || "__empty"} className="flex items-center gap-2 cursor-pointer">
              <Checkbox
                checked={checked}
                onCheckedChange={(v) => {
                  const next = new Set(draft);
                  if (v) next.add(val);
                  else next.delete(val);
                  setDraft(next);
                }}
              />
              <span className="truncate text-foreground">{val || "(blank)"}</span>
            </label>
          );
        })}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
        <button
          type="button"
          onClick={() => onApply(new Set())}
          className="text-muted-foreground hover:text-foreground cursor-pointer"
        >
          Clear
        </button>
        <Button type="button" size="xs" onClick={() => onApply(draft)}>
          Apply ({draft.size})
        </Button>
      </div>
    </div>
  );
}
