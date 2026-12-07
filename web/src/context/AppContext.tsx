import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { api, setApiActor } from "../api/client";
import { buildProgramHref, collectionRootOfProgramRoute, isProgramRoute, parseAppRoute } from "../lib/routes";
import type { ProgramSummaryRow, RecordDetailBundle, User } from "../types";

export interface ToastItem {
  id: number;
  message: string;
  tone?: "success" | "error" | "info";
}

export type QuickCreateTarget =
  null | "program" | "system" | "requirement" | "evidence" | "assessment" | "finding" | "risk";

interface AppContextValue {
  /** Normalized route path + search (with any `/p/:code` prefix stripped to the inner route path) */
  route: string;
  /** Inner path without query string */
  innerPath: string;
  /** Parsed query parameters from the current URL */
  searchParams: URLSearchParams;
  /** Update query parameters in the current URL without losing the route */
  setSearchParams: (
    updater: (prev: URLSearchParams) => URLSearchParams | void,
    replace?: boolean,
  ) => void;
  navigate: (to: string, opts?: { programCode?: string; replace?: boolean }) => void;
  resolveHref: (to: string) => string;
  programs: ProgramSummaryRow[];
  activeProgramId: string;
  activeProgram: ProgramSummaryRow | null;
  setActiveProgramId: (id: string, codeHint?: string) => void;
  users: User[];
  actor: string;
  setActor: (name: string) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  switchUserOpen: boolean;
  setSwitchUserOpen: (open: boolean) => void;
  revision: number;
  refresh: () => Promise<ProgramSummaryRow[]>;
  bump: () => void;
  activeRecordBundle: RecordDetailBundle<unknown> | null;
  setActiveRecordBundle: (bundle: RecordDetailBundle<unknown> | null) => void;
  toasts: ToastItem[];
  toast: (message: string, tone?: ToastItem["tone"]) => void;
  dismissToast: (id: number) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const TAB_PROG_KEY = "ppd.tab.activeProgramId";
const TAB_ACTOR_KEY = "ppd.tab.actor";
const LEGACY_TAB_PROG_KEY = "pa.tab.activeProgramId";
const LEGACY_TAB_ACTOR_KEY = "pa.tab.actor";

function readTabStorage(key: string, legacyKey: string): string | null {
  return sessionStorage.getItem(key) || sessionStorage.getItem(legacyKey);
}

function getInitialBrowserLocation(): string {
  const full = `${window.location.pathname || "/"}${window.location.search || ""}`;
  return full.startsWith("/") ? full : `/${full}`;
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [rawLocation, setRawLocation] = useState<string>(getInitialBrowserLocation);
  const [programs, setPrograms] = useState<ProgramSummaryRow[]>([]);
  const [activeProgramId, setActiveProgramIdState] = useState<string>(
    () => readTabStorage(TAB_PROG_KEY, LEGACY_TAB_PROG_KEY) || "PRG-1090",
  );
  const [users, setUsers] = useState<User[]>([]);
  const [actor, setActorState] = useState<string>(() => {
    const saved = readTabStorage(TAB_ACTOR_KEY, LEGACY_TAB_ACTOR_KEY) || "Ingrid Solberg";
    setApiActor(saved);
    return saved;
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const [switchUserOpen, setSwitchUserOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [activeRecordBundle, setActiveRecordBundle] = useState<RecordDetailBundle<unknown> | null>(
    null,
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const initializedRef = useRef(false);
  const activeProgramIdRef = useRef(activeProgramId);
  const programsRef = useRef<ProgramSummaryRow[]>([]);
  activeProgramIdRef.current = activeProgramId;
  programsRef.current = programs;

  const parsed = useMemo(() => parseAppRoute(rawLocation), [rawLocation]);
  const innerPath = parsed.innerPath;
  const route = `${parsed.innerPath}${parsed.search}`;
  const searchParams = useMemo(() => new URLSearchParams(parsed.search), [parsed.search]);

  const activeProgram = useMemo(() => {
    if (parsed.programCode) {
      const byCode = programs.find(
        (p) =>
          p.program.code.toLowerCase() === parsed.programCode!.toLowerCase() ||
          p.program.id.toLowerCase() === parsed.programCode!.toLowerCase(),
      );
      if (byCode) return byCode;
    }
    return programs.find((p) => p.program.id === activeProgramId) || programs[0] || null;
  }, [parsed.programCode, programs, activeProgramId]);

  const effectiveProgramId = activeProgram?.program.id || activeProgramId;
  const effectiveProgramCode = activeProgram?.program.code || null;

  // Sync activeProgramId when URL specifies /p/:programCode
  useEffect(() => {
    if (!parsed.programCode || !programs.length) return;
    const match = programs.find(
      (p) =>
        p.program.code.toLowerCase() === parsed.programCode!.toLowerCase() ||
        p.program.id.toLowerCase() === parsed.programCode!.toLowerCase(),
    );
    if (match && match.program.id !== activeProgramId) {
      setActiveProgramIdState(match.program.id);
      sessionStorage.setItem(TAB_PROG_KEY, match.program.id);
    }
  }, [parsed.programCode, programs, activeProgramId]);

  const toast = useCallback((message: string, tone: ToastItem["tone"] = "success") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const resolveHref = useCallback(
    (to: string, overrideProgramCode?: string) => {
      const target = to.startsWith("/") ? to : `/${to}`;
      const p = parseAppRoute(target);
      if (p.programCode) return target;
      if (isProgramRoute(p.innerPath)) {
        return buildProgramHref(target, overrideProgramCode || effectiveProgramCode);
      }
      return target;
    },
    [effectiveProgramCode],
  );

  const navigate = useCallback(
    (to: string, opts?: { programCode?: string; replace?: boolean }) => {
      const mainEl = document.getElementById("main");
      if (mainEl) {
        const curState = (window.history.state as Record<string, unknown> | null) || {};
        window.history.replaceState(
          { ...curState, scrollTop: mainEl.scrollTop },
          "",
          window.location.pathname + window.location.search,
        );
      }
      const target = resolveHref(to, opts?.programCode);
      const current = window.location.pathname + window.location.search;
      if (current !== target) {
        if (opts?.replace) {
          window.history.replaceState({ scrollTop: 0 }, "", target);
        } else {
          window.history.pushState({ scrollTop: 0 }, "", target);
        }
      }
      setRawLocation(target);
      if (mainEl) mainEl.scrollTo({ top: 0, behavior: "auto" });
      window.scrollTo({ top: 0, behavior: "auto" });
    },
    [resolveHref],
  );

  const setSearchParams = useCallback(
    (updater: (prev: URLSearchParams) => URLSearchParams | void, replace = true) => {
      const next = new URLSearchParams(parsed.search);
      const result = updater(next);
      const finalParams = result || next;
      const qs = finalParams.toString();
      const base = parsed.programCode
        ? `/p/${encodeURIComponent(parsed.programCode)}${parsed.innerPath}`
        : parsed.innerPath;
      const target = qs ? `${base}?${qs}` : base;
      if (window.location.pathname + window.location.search !== target) {
        if (replace) {
          window.history.replaceState(window.history.state, "", target);
        } else {
          window.history.pushState({ scrollTop: 0 }, "", target);
        }
      }
      setRawLocation(target);
    },
    [parsed.innerPath, parsed.programCode, parsed.search],
  );

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      setRawLocation(getInitialBrowserLocation());
      const st = (e.state as { scrollTop?: number } | null)?.scrollTop ?? 0;
      requestAnimationFrame(() => {
        const mainEl = document.getElementById("main");
        if (mainEl) mainEl.scrollTo({ top: st, behavior: "auto" });
      });
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const refresh = useCallback(async () => {
    const [progs, usrs] = await Promise.all([api.listPrograms(false), api.listUsers()]);
    programsRef.current = progs;
    setPrograms(progs);
    setUsers(usrs);

    let currentActive = activeProgramIdRef.current;
    if (!initializedRef.current) {
      initializedRef.current = true;
      const [actorPref, progPref] = await Promise.all([
        api.getPref<string>("actor").catch(() => ({ value: null })),
        api.getPref<string>("active_program").catch(() => ({ value: null })),
      ]);
      if (!readTabStorage(TAB_ACTOR_KEY, LEGACY_TAB_ACTOR_KEY) && actorPref.value) {
        setActorState(actorPref.value);
        setApiActor(actorPref.value);
        sessionStorage.setItem(TAB_ACTOR_KEY, actorPref.value);
      }
      if (
        !readTabStorage(TAB_PROG_KEY, LEGACY_TAB_PROG_KEY) &&
        !parsed.programCode &&
        progPref.value &&
        progs.some((p) => p.program.id === progPref.value)
      ) {
        currentActive = progPref.value;
        activeProgramIdRef.current = progPref.value;
        setActiveProgramIdState(progPref.value);
        sessionStorage.setItem(TAB_PROG_KEY, progPref.value);
      }
    }

    if (progs.length && !progs.some((p) => p.program.id === currentActive)) {
      activeProgramIdRef.current = progs[0].program.id;
      setActiveProgramIdState(progs[0].program.id);
      sessionStorage.setItem(TAB_PROG_KEY, progs[0].program.id);
    }
    return progs;
  }, [parsed.programCode]);

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bump = useCallback(() => {
    setRevision((r) => r + 1);
    void refresh();
  }, [refresh]);

  const setActiveProgramId = useCallback((id: string, codeHint?: string) => {
    activeProgramIdRef.current = id;
    setActiveProgramIdState(id);
    sessionStorage.setItem(TAB_PROG_KEY, id);
    void api.setPref("active_program", id).catch(() => {});

    const nextCode = codeHint || programsRef.current.find((p) => p.program.id === id)?.program.code;
    if (nextCode) {
      const curRaw = `${window.location.pathname || "/"}${window.location.search || ""}`;
      const curParsed = parseAppRoute(curRaw);
      if (
        (curParsed.programCode || isProgramRoute(curParsed.innerPath)) &&
        curParsed.programCode?.toLowerCase() !== nextCode.toLowerCase()
      ) {
        const nextInner = collectionRootOfProgramRoute(curParsed.innerPath);
        const target = buildProgramHref(
          nextInner === curParsed.innerPath ? `${curParsed.innerPath}${curParsed.search}` : nextInner,
          nextCode,
        );
        window.history.pushState({ scrollTop: 0 }, "", target);
        setRawLocation(target);
      }
    }
  }, []);

  const setActor = useCallback(
    (name: string) => {
      setActorState(name);
      setApiActor(name);
      sessionStorage.setItem(TAB_ACTOR_KEY, name);
      void api.setPref("actor", name).catch(() => {});
      toast(`Active user switched to ${name}`, "info");
    },
    [toast],
  );

  return (
    <AppContext.Provider
      value={{
        route,
        innerPath,
        searchParams,
        setSearchParams,
        navigate,
        resolveHref,
        programs,
        activeProgramId: effectiveProgramId,
        activeProgram,
        setActiveProgramId,
        users,
        actor,
        setActor,
        searchOpen,
        setSearchOpen,
        switchUserOpen,
        setSwitchUserOpen,
        revision,
        refresh,
        bump,
        activeRecordBundle,
        setActiveRecordBundle,
        toasts,
        toast,
        dismissToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
