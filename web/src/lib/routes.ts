/**
 * Route scope helpers distinguishing Workspace routes from Program-scoped routes
 * (supporting both `/p/:programCode/...` URLs and direct program paths).
 */

const PROGRAM_ROUTE_PREFIXES = [
  "/overview",
  "/lifecycle",
  "/system",
  "/systems",
  "/reuse",
  "/inventory",
  "/boundary",
  "/providers",
  "/interconnections",
  "/ppsm",
  "/requirements",
  "/controls",
  "/sctm",
  "/evidence",
  "/evidence-search",
  "/documents",
  "/agreements",
  "/ssp",
  "/plans",
  "/policies",
  "/findings",
  "/assessments",
  "/cyber-te",
  "/conmon",
  "/stig",
  "/poam",
  "/risks",
  "/threats",
  "/authorization",
  "/monitoring",
  "/sia",
  "/package-room",
];

/**
 * Parse a route `/p/WS-X90/controls/AC-2?tab=x` into `{ programCode, innerRoute, search }`.
 */
export function parseAppRoute(route: string): {
  programCode: string | null;
  innerPath: string;
  search: string;
} {
  const qIdx = route.indexOf("?");
  const rawPath = qIdx >= 0 ? route.slice(0, qIdx) : route;
  const search = qIdx >= 0 ? route.slice(qIdx) : "";
  const clean = rawPath.startsWith("/") ? rawPath : `/${rawPath}`;

  if (clean.startsWith("/p/")) {
    const rest = clean.slice(3);
    const slash = rest.indexOf("/");
    if (slash < 0) {
      return {
        programCode: decodeURIComponent(rest),
        innerPath: "/overview",
        search,
      };
    }
    const pcode = decodeURIComponent(rest.slice(0, slash));
    const sub = rest.slice(slash) || "/overview";
    return { programCode: pcode, innerPath: sub, search };
  }

  return { programCode: null, innerPath: clean || "/", search };
}

/**
 * Prefix program-scoped routes with `/p/:programCode` when building clickable URLs.
 */
export function buildProgramHref(route: string, programCode: string | null | undefined): string {
  const parsed = parseAppRoute(route);
  if (parsed.programCode || !programCode || !isProgramRoute(parsed.innerPath)) {
    return route.startsWith("/") ? route : `/${route}`;
  }
  return `/p/${encodeURIComponent(programCode)}${parsed.innerPath}${parsed.search}`;
}

/**
 * Returns true when `route` belongs to Program scope (meaning the sidebar shows
 * Program navigation rather than Workspace navigation).
 * Note: exact `/settings` is Program settings, while `/settings/*` (deadlines,
 * notifications, enclaves, providers) is Workspace settings.
 */
export function isProgramRoute(route: string): boolean {
  const parsed = parseAppRoute(route);
  if (parsed.programCode) return true;
  const path = parsed.innerPath || "/";
  if (path === "/settings") return true;
  if (path.startsWith("/settings/")) return false;
  return PROGRAM_ROUTE_PREFIXES.some((prefix) => path === prefix || path.startsWith(prefix + "/"));
}

/**
 * Maps a program record detail route (e.g. `/controls/AC-2`, `/findings/fnd-1`)
 * back to its collection register when switching active programs.
 */
export function collectionRootOfProgramRoute(route: string): string {
  const { innerPath } = parseAppRoute(route);
  const detailPrefixes: Array<[string, string]> = [
    ["/controls/", "/controls"],
    ["/systems/", "/system"],
    ["/requirements/", "/requirements"],
    ["/evidence/", "/evidence"],
    ["/findings/", "/findings"],
    ["/poam/", "/poam"],
    ["/risks/", "/risks"],
    ["/threats/", "/threats"],
    ["/stig/", "/stig"],
    ["/assessments/", "/assessments"],
    ["/plans/", "/plans"],
    ["/policies/", "/policies"],
    ["/inventory/", "/inventory"],
  ];
  for (const [prefix, target] of detailPrefixes) {
    if (innerPath.startsWith(prefix)) return target;
  }
  return innerPath;
}

/**
 * Extracts `:id` if `route` starts with `prefix + "/"`, decoding URL encoding.
 */
export function matchSubRouteId(route: string, prefix: string): string | null {
  const { innerPath } = parseAppRoute(route);
  if (!innerPath.startsWith(prefix + "/")) return null;
  const rest = innerPath.slice(prefix.length + 1);
  if (!rest) return null;
  try {
    return decodeURIComponent(rest);
  } catch {
    return rest;
  }
}

export type RecordRouteKind =
  | "program"
  | "control"
  | "system"
  | "requirement"
  | "evidence"
  | "finding"
  | "poam"
  | "risk"
  | "threat"
  | "stig"
  | "assessment"
  | "plan"
  | "policy"
  | "asset"
  | "product"
  | "component"
  | "supplier"
  | "framework"
  | "task";

export interface ActiveRecordRouteMatch {
  kind: RecordRouteKind;
  noun: string;
  id: string;
  programScoped: boolean;
}

const RECORD_ROUTE_PATTERNS: Array<{
  prefix: string;
  kind: RecordRouteKind;
  noun: string;
  programScoped: boolean;
}> = [
  { prefix: "/controls", kind: "control", noun: "control", programScoped: true },
  { prefix: "/systems", kind: "system", noun: "system", programScoped: true },
  { prefix: "/requirements", kind: "requirement", noun: "requirement", programScoped: true },
  { prefix: "/evidence", kind: "evidence", noun: "evidence artifact", programScoped: true },
  { prefix: "/findings", kind: "finding", noun: "finding", programScoped: true },
  { prefix: "/poam", kind: "poam", noun: "POA&M item", programScoped: true },
  { prefix: "/risks", kind: "risk", noun: "risk", programScoped: true },
  { prefix: "/threats", kind: "threat", noun: "threat", programScoped: true },
  { prefix: "/stig", kind: "stig", noun: "STIG rule", programScoped: true },
  { prefix: "/assessments", kind: "assessment", noun: "assessment", programScoped: true },
  { prefix: "/plans", kind: "plan", noun: "security plan", programScoped: true },
  { prefix: "/policies", kind: "policy", noun: "policy", programScoped: true },
  { prefix: "/inventory", kind: "asset", noun: "inventory asset", programScoped: true },
  { prefix: "/products", kind: "product", noun: "product", programScoped: false },
  { prefix: "/components", kind: "component", noun: "component", programScoped: false },
  { prefix: "/suppliers", kind: "supplier", noun: "supplier", programScoped: false },
  { prefix: "/frameworks", kind: "framework", noun: "framework", programScoped: false },
  { prefix: "/tasks", kind: "task", noun: "task", programScoped: false },
];

/**
 * Matches any record show route (e.g. `/p/PRG-1090/overview`, `/controls/AC-2`, `/findings/fnd-1`)
 * so the right-side record utilities rail can mount and synchronize with the active record.
 */
export function matchActiveRecordRoute(
  route: string,
  activeProgramId?: string | null,
): ActiveRecordRouteMatch | null {
  const { programCode, innerPath } = parseAppRoute(route);
  for (const entry of RECORD_ROUTE_PATTERNS) {
    const id = matchSubRouteId(innerPath, entry.prefix);
    if (id) {
      return {
        kind: entry.kind,
        noun: entry.noun,
        id,
        programScoped: entry.programScoped,
      };
    }
  }
  if (innerPath === "/overview") {
    const progId = (programCode || activeProgramId || "").trim();
    if (progId) {
      return {
        kind: "program",
        noun: "program",
        id: progId,
        programScoped: true,
      };
    }
  }
  return null;
}
