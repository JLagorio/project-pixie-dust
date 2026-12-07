import { parseAddress } from "@project-pixie-dust/spreadsheet-core";

export type SheetMatrix = string[][];
export type WorkbookMatrices = Record<string, SheetMatrix>;

function resolveCellValue(
  matrices: WorkbookMatrices,
  currentSheet: string,
  refStr: string,
  visited: Set<string>,
): string {
  const clean = refStr.trim().replace(/\$/g, "");
  let targetSheet = currentSheet;
  let cellRef = clean;
  const bang = clean.indexOf("!");
  if (bang > 0) {
    targetSheet = clean.slice(0, bang).replace(/^'|'$/g, "");
    cellRef = clean.slice(bang + 1);
  }
  const parsed = parseAddress(cellRef);
  if (!parsed) return "";
  const sheetRows = matrices[targetSheet];
  if (!sheetRows) return "";
  const raw = sheetRows[parsed.row]?.[parsed.column] ?? "";
  if (raw.startsWith("=")) {
    return evaluateFormula(raw, targetSheet, matrices, visited);
  }
  return raw;
}

function collectRangeValues(
  matrices: WorkbookMatrices,
  currentSheet: string,
  rangeStr: string,
  visited: Set<string>,
): string[] {
  const clean = rangeStr.trim().replace(/\$/g, "");
  let targetSheet = currentSheet;
  let span = clean;
  const bang = clean.indexOf("!");
  if (bang > 0) {
    targetSheet = clean.slice(0, bang).replace(/^'|'$/g, "");
    span = clean.slice(bang + 1);
  }
  const [startStr, endStr] = span.split(":");
  const start = parseAddress(startStr || "");
  if (!start) return [];
  const end = endStr ? parseAddress(endStr) : start;
  if (!end) return [];
  const sheetRows = matrices[targetSheet] || [];
  const r1 = Math.min(start.row, end.row);
  const r2 = Math.min(sheetRows.length - 1, Math.max(start.row, end.row));
  const c1 = Math.min(start.column, end.column);
  const c2 = Math.max(start.column, end.column);
  const vals: string[] = [];
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      const cell = sheetRows[r]?.[c] ?? "";
      vals.push(cell.startsWith("=") ? evaluateFormula(cell, targetSheet, matrices, visited) : cell);
    }
  }
  return vals;
}

function splitArgs(argsStr: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuote = false;
  let depth = 0;
  for (let i = 0; i < argsStr.length; i++) {
    const ch = argsStr[i];
    if (ch === '"') {
      inQuote = !inQuote;
      cur += ch;
    } else if (!inQuote && ch === "(") {
      depth++;
      cur += ch;
    } else if (!inQuote && ch === ")") {
      depth--;
      cur += ch;
    } else if (!inQuote && depth === 0 && ch === ",") {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim() || out.length > 0) out.push(cur.trim());
  return out;
}

function unquote(s: string): string {
  const t = s.trim();
  return t.startsWith('"') && t.endsWith('"') ? t.slice(1, -1) : t;
}

function matchesCriteria(cellVal: string, critRaw: string): boolean {
  const crit = unquote(critRaw);
  const norm = cellVal.trim();
  if (crit.startsWith(">=")) return Number(norm) >= Number(crit.slice(2));
  if (crit.startsWith("<=")) return Number(norm) <= Number(crit.slice(2));
  if (crit.startsWith(">")) return Number(norm) > Number(crit.slice(1));
  if (crit.startsWith("<")) return Number(norm) < Number(crit.slice(1));
  if (crit.startsWith("<>")) return norm.toLowerCase() !== crit.slice(2).trim().toLowerCase();
  return norm.toLowerCase() === crit.trim().toLowerCase();
}

export function evaluateFormula(
  raw: string,
  currentSheet: string,
  matrices: WorkbookMatrices,
  visited = new Set<string>(),
): string {
  if (!raw.startsWith("=")) return raw;
  const expr = raw.slice(1).trim();
  const key = `${currentSheet}:${expr}`;
  if (visited.has(key)) return "#CYCLE!";
  const nextVisited = new Set(visited);
  nextVisited.add(key);

  const fnMatch = expr.match(/^([A-Z0-9_]+)\((.*)\)$/i);
  if (fnMatch) {
    const fn = fnMatch[1].toUpperCase();
    const args = splitArgs(fnMatch[2]);

    const numList = () =>
      args.flatMap((a) =>
        a.includes(":")
          ? collectRangeValues(matrices, currentSheet, a, nextVisited).map((v) => Number(v) || 0)
          : [Number(evaluateArg(a)) || 0],
      );

    function evaluateArg(arg: string): string {
      if (arg.startsWith('"') && arg.endsWith('"')) return unquote(arg);
      if (/^[A-Za-z_][A-Za-z0-9_]*\(/.test(arg)) {
        return evaluateFormula(`=${arg}`, currentSheet, matrices, nextVisited);
      }
      if (/^([^!]+!)?[A-Za-z]{1,3}\d+$/.test(arg.trim())) {
        return resolveCellValue(matrices, currentSheet, arg, nextVisited);
      }
      return evalScalarExpr(arg);
    }

    function evalScalarExpr(sub: string): string {
      const m = sub.match(/^(.+?)\s*([+\-*/])\s*(.+)$/);
      if (!m) {
        if (/^([^!]+!)?[A-Za-z]{1,3}\d+$/.test(sub.trim())) {
          return resolveCellValue(matrices, currentSheet, sub, nextVisited);
        }
        return sub.trim();
      }
      const a = Number(evaluateArg(m[1])) || 0;
      const b = Number(evaluateArg(m[3])) || 0;
      if (m[2] === "+") return String(a + b);
      if (m[2] === "-") return String(a - b);
      if (m[2] === "*") return String(a * b);
      if (m[2] === "/") return b === 0 ? "0" : String(a / b);
      return sub;
    }

    if (fn === "SUM") {
      return String(numList().reduce((a, b) => a + b, 0));
    }
    if (fn === "COUNTA") {
      const vals = args.flatMap((a) =>
        a.includes(":")
          ? collectRangeValues(matrices, currentSheet, a, nextVisited)
          : [evaluateArg(a)],
      );
      return String(vals.filter((v) => v.trim() !== "").length);
    }
    if (fn === "AVERAGE") {
      const vals = numList();
      if (!vals.length) return "0";
      return String(vals.reduce((a, b) => a + b, 0) / vals.length);
    }
    if (fn === "COUNTIF" && args.length >= 2) {
      const vals = collectRangeValues(matrices, currentSheet, args[0], nextVisited);
      return String(vals.filter((v) => matchesCriteria(v, args[1])).length);
    }
    if (fn === "ROUND" && args.length >= 1) {
      const num = Number(evaluateArg(args[0])) || 0;
      const dec = args[1] ? Number(evaluateArg(args[1])) || 0 : 0;
      return dec <= 0 ? String(Math.round(num)) : num.toFixed(dec);
    }
    if (fn === "CONCAT" || fn === "CONCATENATE") {
      return args.map((a) => evaluateArg(a)).join("");
    }
  }

  // Fallback arithmetic expressions e.g. =ROUND(B3/B2*100, 0) or =B3/B2
  const arith = expr.match(/^([A-Za-z0-9_!]+)\s*([+\-*/])\s*([A-Za-z0-9_!.]+)$/);
  if (arith) {
    const left = resolveMaybeCell(arith[1], currentSheet, matrices, nextVisited);
    const right = resolveMaybeCell(arith[3], currentSheet, matrices, nextVisited);
    const a = Number(left) || 0;
    const b = Number(right) || 0;
    if (arith[2] === "+") return String(a + b);
    if (arith[2] === "-") return String(a - b);
    if (arith[2] === "*") return String(a * b);
    if (arith[2] === "/") return b === 0 ? "0" : String(Math.round((a / b) * 100) / 100);
  }

  if (/^([^!]+!)?[A-Za-z]{1,3}\d+$/.test(expr)) {
    return resolveCellValue(matrices, currentSheet, expr, nextVisited);
  }
  return raw;
}

function resolveMaybeCell(
  token: string,
  currentSheet: string,
  matrices: WorkbookMatrices,
  visited: Set<string>,
): string {
  const t = token.trim();
  if (/^-?\d+(\.\d+)?$/.test(t)) return t;
  return resolveCellValue(matrices, currentSheet, t, visited);
}
