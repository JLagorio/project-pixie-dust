import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ClipboardCheck,
  Database,
  FileText,
  FolderCheck,
  Home,
  Inbox,
  Layers,
  ListChecks,
  Menu,
  Milestone,
  Package,
  Plus,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Sparkles,
  Upload,
  Users,
  X,
} from "lucide-react";
import { api } from "../../api/client";
import { useApp } from "../../context/AppContext";
import { collectionRootOfProgramRoute, isProgramRoute } from "../../lib/routes";
import { CommandPalette } from "../primitives/CommandPalette";
import { Dialog } from "../primitives/Dialog";
import { Select } from "../primitives/Select";
import { ToastStack } from "../primitives/Toast";
import { RecordUtilitiesBar } from "./RecordUtilitiesBar";

interface NavItem {
  label: string;
  route: string;
  match?: string[];
  icon: typeof Home;
  badge?: number;
}

function isRouteActive(currentRoute: string, item: NavItem): boolean {
  const path = currentRoute.split("?")[0];
  if (item.route === "/home" && path === "/") return true;
  if (path === item.route) return true;
  if (item.route !== "/home" && item.route !== "/settings" && path.startsWith(item.route + "/")) {
    return true;
  }
  if (item.match?.some((m) => path === m || path.startsWith(m + "/"))) return true;
  return false;
}

export function AppShell({ children }: { children: ReactNode }) {
  const {
    revision,
    programs,
    activeProgram,
    activeProgramId,
    setActiveProgramId,
    users,
    actor,
    setActor,
    setSearchOpen,
    switchUserOpen,
    setSwitchUserOpen,
    createProgramOpen,
    setCreateProgramOpen,
    refresh,
    bump,
    toast,
    route,
    navigate,
  } = useApp();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [reviewCount, setReviewCount] = useState(0);

  // Create program modal form state
  const [progCode, setProgCode] = useState("");
  const [progName, setProgName] = useState("");
  const [progHost, setProgHost] = useState("Air Armament Center");
  const [progPhase, setProgPhase] = useState("EMD");
  const [progOwner, setProgOwner] = useState("Ingrid Solberg");
  const [progC, setProgC] = useState("Moderate");
  const [progI, setProgI] = useState("Moderate");
  const [progA, setProgA] = useState("Moderate");
  const [progBaselineLayer, setProgBaselineLayer] = useState("nist-moderate");
  const [creatingProg, setCreatingProg] = useState(false);

  // Universal Quick Create modal state
  type QuickModalKind = "system" | "requirement" | "evidence" | "finding" | "risk" | "poam" | null;
  const [quickModal, setQuickModal] = useState<QuickModalKind>(null);
  const [qmCode, setQmCode] = useState("");
  const [qmTitle, setQmTitle] = useState("");
  const [qmDetail, setQmDetail] = useState("");
  const [qmControl, setQmControl] = useState("AC-2");
  const [qmSeverity, setQmSeverity] = useState("Moderate");
  const [qmAlloc, setQmAlloc] = useState("System Enclave");
  const [qmKind, setQmKind] = useState("Test report");
  const [qmFile, setQmFile] = useState<File | null>(null);
  const [qmBusy, setQmBusy] = useState(false);
  const [qmControlOpts, setQmControlOpts] = useState<string[]>([]);
  const [qmSystemOpts, setQmSystemOpts] = useState<string[]>([]);

  useEffect(() => {
    if (!quickModal || !activeProgramId) return;
    void Promise.all([
      api.listControls(activeProgramId).catch(() => []),
      api.listSystems(activeProgramId).catch(() => []),
    ]).then(([ctls, syss]) => {
      const codes = ctls.map((c) => c.code);
      setQmControlOpts(codes);
      if (codes.length > 0 && !codes.includes(qmControl)) setQmControl(codes[0]);
      const sysLabels = syss.map((s) => `${s.code} · ${s.name}`);
      setQmSystemOpts(sysLabels);
      if (sysLabels.length > 0 && qmAlloc === "System Enclave") setQmAlloc(sysLabels[0]);
    });
  }, [quickModal, activeProgramId]);

  const openQuickModal = (kind: QuickModalKind) => {
    setCreateMenuOpen(false);
    setQmCode("");
    setQmTitle("");
    setQmDetail("");
    setQmFile(null);
    setQmSeverity(kind === "finding" || kind === "poam" ? "High" : "Moderate");
    setQuickModal(kind);
  };

  async function handleQuickCreateSubmit(e: FormEvent) {
    e.preventDefault();
    if (!activeProgramId || !quickModal || !qmTitle.trim()) return;
    setQmBusy(true);
    try {
      if (quickModal === "system") {
        const created = await api.createSystem(activeProgramId, {
          code: qmCode.trim().toUpperCase() || undefined,
          name: qmTitle.trim(),
          kind: qmDetail.trim() || "Subsystem",
          owner: actor,
        });
        toast(`Added ${created.code} · ${created.name}`);
        setQuickModal(null);
        bump();
        navigate(`/systems/${encodeURIComponent(created.id)}`, {
          programCode: activeProgram?.program.code,
        });
      } else if (quickModal === "requirement") {
        const ctlCodes = qmControl
          .split(/[\s,;]+/)
          .map((s) => s.trim().toUpperCase())
          .filter(Boolean);
        const created = await api.createRequirement(activeProgramId, {
          code: qmCode.trim().toUpperCase() || undefined,
          title: qmTitle.trim(),
          statement: qmDetail.trim(),
          allocated_to: qmAlloc,
          control_codes: ctlCodes,
          owner: actor,
        });
        toast(`Created ${created.code}`);
        setQuickModal(null);
        bump();
        navigate(`/requirements/${encodeURIComponent(created.id)}`, {
          programCode: activeProgram?.program.code,
        });
      } else if (quickModal === "evidence") {
        let fileId: string | undefined;
        let fileName: string | undefined;
        if (qmFile) {
          const uploaded = await api.uploadFile(qmFile, { kind: "evidence" });
          fileId = uploaded.id;
          fileName = uploaded.name;
        }
        const created = await api.createEvidence(activeProgramId, {
          title: qmTitle.trim(),
          kind: qmKind,
          control_code: qmControl.trim().toUpperCase(),
          owner: actor,
          file_id: fileId,
          file_name: fileName,
        });
        toast(`Uploaded evidence ${created.code}`);
        setQuickModal(null);
        bump();
        navigate(`/evidence/${encodeURIComponent(created.id)}`, {
          programCode: activeProgram?.program.code,
        });
      } else if (quickModal === "finding") {
        const created = await api.createFinding(activeProgramId, {
          title: qmTitle.trim(),
          severity: qmSeverity,
          control_code: qmControl.trim().toUpperCase(),
          asset: qmAlloc,
          description: qmDetail.trim(),
          owner: actor,
        });
        toast("Finding logged");
        setQuickModal(null);
        bump();
        navigate(`/findings/${encodeURIComponent(created.id)}`, {
          programCode: activeProgram?.program.code,
        });
      } else if (quickModal === "risk") {
        const created = await api.createRisk(activeProgramId, {
          title: qmTitle.trim(),
          severity: qmSeverity,
          control_code: qmControl.trim().toUpperCase(),
          rationale: qmDetail.trim(),
          owner: actor,
        });
        toast("Risk recorded");
        setQuickModal(null);
        bump();
        navigate(`/risks/${encodeURIComponent(created.id)}`, {
          programCode: activeProgram?.program.code,
        });
      } else if (quickModal === "poam") {
        const created = await api.createPoam(activeProgramId, {
          title: qmTitle.trim(),
          severity: qmSeverity,
          control_code: qmControl.trim().toUpperCase(),
          milestones: qmDetail.trim(),
          owner: actor,
        });
        toast(`Created ${created.code}`);
        setQuickModal(null);
        bump();
        navigate(`/poam/${encodeURIComponent(created.id)}`, {
          programCode: activeProgram?.program.code,
        });
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Action failed", "error");
    } finally {
      setQmBusy(false);
    }
  }

  const createMenuRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileNavOpen(false);
    setCreateMenuOpen(false);
    setUserMenuOpen(false);
  }, [route]);

  useEffect(() => {
    let cancelled = false;
    api
      .listReviewQueue()
      .then((rows) => {
        if (!cancelled) {
          setReviewCount(rows.length);
        }
      })
      .catch(() => {
        if (!cancelled) setReviewCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProgramId, revision]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    if (users.length > 0 && !users.some((u) => u.name === progOwner)) {
      setProgOwner(users[0].name);
    }
  }, [users, progOwner]);

  const formatProgramLabel = (code: string, name: string) => {
    const cleanName = name.startsWith(code)
      ? name
          .slice(code.length)
          .replace(/^[\s·–—-]+/, "")
          .trim()
      : name;
    return cleanName ? `${code} · ${cleanName}` : code;
  };

  const programOptions = useMemo(
    () =>
      programs.map((p) => ({
        value: p.program.id,
        label: formatProgramLabel(p.program.code, p.program.name),
      })),
    [programs],
  );

  const inProgramScope = isProgramRoute(route);

  const workspaceNavGroups: Array<{ title: string; items: NavItem[] }> = [
    {
      title: "Workspace",
      items: [
        { label: "Home", route: "/home", match: ["/"], icon: Home },
        { label: "My work", route: "/my-work", match: ["/tasks"], icon: ListChecks },
        {
          label: "Review queue",
          route: "/review-queue",
          icon: Inbox,
          badge: reviewCount || undefined,
        },
        { label: "Portfolio", route: "/portfolio", icon: Layers },
      ],
    },
    {
      title: "Catalogs & Governance",
      items: [
        {
          label: "Frameworks & overlays",
          route: "/frameworks",
          match: ["/integrations", "/data-calls", "/reports"],
          icon: Database,
        },
        {
          label: "Products & COTS",
          route: "/products",
          match: ["/components", "/suppliers"],
          icon: Package,
        },
        { label: "AI Agents", route: "/ai-agents", icon: Bot },
        { label: "People & roles", route: "/people", icon: Users },
        {
          label: "Workspace settings",
          route: "/settings/deadlines",
          match: ["/settings/notifications", "/settings/enclaves", "/settings/providers"],
          icon: Settings,
        },
        { label: "Event log", route: "/event-log", icon: Activity },
        { label: "Backup & database", route: "/workspace", icon: Upload },
      ],
    },
  ];

  const programNavGroups: Array<{ title: string; items: NavItem[] }> = [
    {
      title: "Program",
      items: [
        { label: "Overview", route: "/overview", icon: Home },
        { label: "Lifecycle", route: "/lifecycle", icon: Milestone },
        {
          label: "System & boundary",
          route: "/system",
          match: [
            "/systems",
            "/inventory",
            "/boundary",
            "/providers",
            "/interconnections",
            "/ppsm",
          ],
          icon: Layers,
        },
      ],
    },
    {
      title: "Assurance",
      items: [
        { label: "Requirements", route: "/requirements", icon: FileText },
        { label: "Controls", route: "/controls", match: ["/sctm"], icon: Shield },
        { label: "Evidence", route: "/evidence", match: ["/evidence-search"], icon: FolderCheck },
        {
          label: "Documents & SSP",
          route: "/documents",
          match: ["/ssp", "/plans", "/policies"],
          icon: FileText,
        },
        {
          label: "Findings & assessments",
          route: "/findings",
          match: ["/assessments", "/cyber-te", "/conmon"],
          icon: ClipboardCheck,
        },
        { label: "STIG", route: "/stig", icon: ListChecks },
      ],
    },
    {
      title: "Governance",
      items: [
        {
          label: "Risks & POA&M",
          route: "/poam",
          match: ["/risks", "/threats"],
          icon: ShieldAlert,
        },
        {
          label: "Authorization",
          route: "/authorization",
          match: ["/monitoring", "/sia", "/package-room"],
          icon: CheckCircle2,
        },
        { label: "Settings", route: "/settings", icon: Settings },
      ],
    },
  ];

  const navGroups = inProgramScope ? programNavGroups : workspaceNavGroups;

  async function handleCreateProgram(e: FormEvent) {
    e.preventDefault();
    if (!progCode.trim() || !progName.trim()) return;
    setCreatingProg(true);
    try {
      const created = await api.createProgram({
        code: progCode.trim().toUpperCase(),
        name: progName.trim(),
        host: progHost,
        acq_phase: progPhase,
        rmf_step: "Prepare",
        confidentiality: progC,
        integrity: progI,
        availability: progA,
        owner: progOwner,
      });
      if (progBaselineLayer) {
        await api.applyBaselineLayers(created.id, {
          profile_ids: [progBaselineLayer],
          dry_run: false,
        });
      }
      setActiveProgramId(created.id, created.code);
      setCreateProgramOpen(false);
      setProgCode("");
      setProgName("");
      setProgBaselineLayer("nist-moderate");
      await refresh();
      bump();
      toast(`Created program ${created.code} · ${created.name}`);
      navigate("/overview", { programCode: created.code });
    } catch (err) {
      toast(err instanceof Error ? err.message : "Failed to create program", "error");
    } finally {
      setCreatingProg(false);
    }
  }

  const initials = actor
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  const renderSidebarBody = () => (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Zone 1: Scope-aware Header (ONLY shown inside a program) */}
      {inProgramScope && (
        <div className="shrink-0 border-b border-[#ebedf0] px-3 py-3">
          <button
            type="button"
            onClick={() => navigate("/home")}
            className="mb-1.5 inline-flex items-center gap-1 rounded-[7px] px-1.5 py-0.5 text-[11.5px] font-semibold text-[#0b5cff] transition hover:bg-[#e8efff] cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Workspace</span>
          </button>
          <Select
            variant="compact"
            className="w-full"
            value={activeProgramId}
            onChange={(val) => {
              const nextProg = programs.find((p) => p.program.id === val);
              setActiveProgramId(val, nextProg?.program.code);
              toast(`Switched to ${nextProg?.program.code || "program"}`);
              const root = collectionRootOfProgramRoute(route);
              navigate(root, { programCode: nextProg?.program.code });
            }}
            options={programOptions}
            placeholder="Select program…"
          />
          <div className="mt-1.5 h-4 truncate px-1 text-[11px] font-medium leading-4 text-[#6e7380]">
            {activeProgram
              ? `${activeProgram.program.acq_phase} · ${activeProgram.program.rmf_step}`
              : "\u00A0"}
          </div>
        </div>
      )}

      {/* Zone 2: Scoped Independently Scrollable Navigation */}
      <nav
        aria-label={inProgramScope ? "Program navigation" : "Workspace navigation"}
        className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3 space-y-4"
      >
        {navGroups.map((group) => (
          <div key={group.title}>
            <div className="mb-1 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[#8c92a0] whitespace-nowrap truncate">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active = isRouteActive(route, item);
                const Icon = item.icon;
                return (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => navigate(item.route)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] font-medium transition cursor-pointer ${
                      active
                        ? "bg-[#e8efff] text-[#0b5cff]"
                        : "text-[#373b47] hover:bg-[#eef0f3] hover:text-[#1f2128]"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate whitespace-nowrap">{item.label}</span>
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="num shrink-0 whitespace-nowrap rounded-full bg-[#fff3df] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#c87600]">
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
    </div>
  );

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-white text-[#1f2128]">
      {/* Fixed 60px top bar */}
      <header className="z-30 flex h-[60px] shrink-0 items-center justify-between gap-2 border-b border-[#ebedf0] bg-white px-3 sm:gap-3 sm:px-4 lg:px-5">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-label="Toggle navigation"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#4a4f5c] hover:bg-[#f2f3f5] lg:hidden cursor-pointer"
          >
            {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={() => navigate("/home")}
            className="flex min-w-0 items-center gap-2 rounded-lg py-1 pr-0.5 text-left sm:gap-2.5 sm:pr-1 cursor-pointer"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-[20px] w-[20px] shrink-0 text-[#0b5cff] sm:h-[22px] sm:w-[22px]"
              fill="none"
            >
              <path
                d="M12 2.5L4.5 5.6v5.7c0 5.1 3.2 9.4 7.5 10.7 4.3-1.3 7.5-5.6 7.5-10.7V5.6L12 2.5z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="11.8" r="2.6" fill="currentColor" />
            </svg>
            <span className="truncate whitespace-nowrap text-[14px] font-bold tracking-[-0.02em] text-[#1f2128] sm:text-[15px]">
              Program Assurance
            </span>
          </button>

          <div ref={createMenuRef} className="relative shrink-0 sm:ml-1">
            <button
              type="button"
              aria-label="Create new"
              aria-haspopup="menu"
              aria-expanded={createMenuOpen}
              onClick={() => setCreateMenuOpen((v) => !v)}
              className="flex h-[28px] w-[28px] items-center justify-center rounded-lg border border-[#d6dae2] bg-white text-[#353a46] transition hover:border-[#bcc2cf] hover:bg-[#f6f7f8] sm:h-[30px] sm:w-[30px] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
            </button>
            {createMenuOpen && (
              <div
                role="menu"
                style={{ boxShadow: "var(--sh-pop)" }}
                className="absolute left-0 mt-2 w-56 rounded-[12px] border border-[#e3e5e9] bg-white p-1.5 z-50"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => openQuickModal("system")}
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-[#1f2128] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
                >
                  <Layers className="h-4 w-4 shrink-0" />
                  <span>New system / subsystem</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => openQuickModal("requirement")}
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-[#1f2128] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
                >
                  <FileText className="h-4 w-4 shrink-0" />
                  <span>New requirement</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => openQuickModal("evidence")}
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-[#1f2128] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
                >
                  <FolderCheck className="h-4 w-4 shrink-0" />
                  <span>Upload evidence</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => openQuickModal("finding")}
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-[#1f2128] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
                >
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>New finding / gap</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => openQuickModal("risk")}
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-[#1f2128] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
                >
                  <Shield className="h-4 w-4 shrink-0" />
                  <span>New risk</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => openQuickModal("poam")}
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-[#1f2128] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
                >
                  <ListChecks className="h-4 w-4 shrink-0" />
                  <span>New POA&amp;M item</span>
                </button>
                <div className="my-1 border-t border-[#ebedf0]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    navigate("/programs/new");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-[#1f2128] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
                >
                  <Sparkles className="h-4 w-4 shrink-0 text-[#0b5cff]" />
                  <span>New program…</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    navigate("/workspace");
                  }}
                  className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-[#1f2128] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
                >
                  <Upload className="h-4 w-4 shrink-0" />
                  <span>Workspace backup…</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Center search trigger */}
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="hidden sm:flex h-[34px] w-full max-w-[460px] items-center justify-between gap-2 rounded-lg border border-[#e3e5e9] bg-[#f4f5f7] px-3 text-[13px] text-[#6e7380] transition hover:border-[#cfd4dc] hover:bg-white cursor-pointer"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#8c92a0]" />
            <span className="truncate">Search programs, controls, evidence, findings…</span>
          </span>
          <kbd className="shrink-0 whitespace-nowrap rounded border border-[#e3e5e9] bg-white px-1.5 py-0.5 text-[10.5px] font-semibold text-[#5e6370]">
            ⌘K
          </kbd>
        </button>

        {/* Right controls */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Open search"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#e3e5e9] bg-white text-[#4a4f5c] hover:bg-[#f2f3f5] sm:hidden cursor-pointer"
          >
            <Search className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => navigate("/review-queue")}
            aria-label="Review queue"
            title="Review queue"
            className="relative flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg border border-[#e3e5e9] bg-white text-[#4a4f5c] transition hover:bg-[#f2f3f5] cursor-pointer"
          >
            <Inbox className="h-4 w-4" />
            {reviewCount > 0 && (
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#f59e0b] ring-2 ring-white" />
            )}
          </button>

          <div ref={userMenuRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={userMenuOpen}
              onClick={() => setUserMenuOpen((v) => !v)}
              className="flex items-center gap-2 whitespace-nowrap rounded-lg border border-[#e3e5e9] bg-white py-1 pl-1.5 pr-2.5 text-[12.5px] font-medium text-[#1f2128] transition hover:bg-[#f2f3f5] cursor-pointer"
            >
              <span className="flex h-[24px] w-[24px] shrink-0 items-center justify-center rounded-md bg-[#e8efff] text-[11px] font-bold text-[#0b5cff]">
                {initials || "PA"}
              </span>
              <span className="hidden md:inline max-w-[130px] truncate">{actor}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#6e7380]" />
            </button>
            {userMenuOpen && (
              <div
                role="menu"
                style={{ boxShadow: "var(--sh-pop)" }}
                className="absolute right-0 mt-2 w-56 rounded-[12px] border border-[#e3e5e9] bg-white p-1.5 z-50"
              >
                <div className="px-3 py-1.5 text-[11px] font-medium text-[#6e7380] truncate">
                  Signed in as <span className="font-semibold text-[#1f2128]">{actor}</span>
                </div>
                <div className="my-1 border-t border-[#ebedf0]" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    setSwitchUserOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-[#1f2128] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
                >
                  <Users className="h-4 w-4 shrink-0" />
                  <span>Switch user…</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    navigate("/my-work");
                  }}
                  className="flex w-full items-center gap-2 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-[#1f2128] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
                >
                  <ListChecks className="h-4 w-4 shrink-0" />
                  <span>My work</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    navigate("/settings/deadlines");
                  }}
                  className="flex w-full items-center gap-2 rounded-[8px] px-3 py-2 text-left text-[13px] font-medium text-[#1f2128] hover:bg-[#e8efff] hover:text-[#0b5cff] cursor-pointer"
                >
                  <Settings className="h-4 w-4 shrink-0" />
                  <span>Workspace settings</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Bounded viewport row: fixed sidebar + independently scrolling main canvas */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="hidden lg:flex lg:w-[244px] lg:shrink-0 lg:flex-col border-r border-[#ebedf0] bg-[#fafbfc]">
          {renderSidebarBody()}
        </aside>

        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-40 flex bg-[#1f2128]/35 backdrop-blur-[1.5px] lg:hidden"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setMobileNavOpen(false);
            }}
          >
            <aside className="flex h-full w-[268px] flex-col border-r border-[#ebedf0] bg-white shadow-xl">
              <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-[#ebedf0] px-4">
                <span className="text-[14px] font-bold text-[#1f2128]">Navigation</span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation"
                  className="flex h-7 w-7 items-center justify-center rounded-full text-[#6e7380] hover:bg-[#f2f3f5]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {renderSidebarBody()}
            </aside>
          </div>
        )}

        <main
          id="main"
          className="@container min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-white"
        >
          <div className="mx-auto max-w-[1380px] px-4 py-6 sm:px-8">{children}</div>
        </main>

        <RecordUtilitiesBar />
      </div>

      {/* Create program modal */}
      <Dialog
        open={createProgramOpen}
        onClose={() => setCreateProgramOpen(false)}
        title="New program"
        footer={
          <>
            <button
              type="button"
              onClick={() => setCreateProgramOpen(false)}
              className="rounded-lg border border-[#d6dae2] bg-white px-3.5 py-2 text-[12.5px] font-medium text-[#1f2128] hover:bg-[#f2f3f5] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="create-prog-form"
              disabled={creatingProg}
              className="rounded-lg bg-[#0b5cff] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#094ed6] disabled:opacity-60 cursor-pointer"
            >
              {creatingProg ? "Creating…" : "Create program"}
            </button>
          </>
        }
      >
        <form id="create-prog-form" onSubmit={handleCreateProgram} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">Code</label>
              <input
                type="text"
                required
                value={progCode}
                onChange={(e) => setProgCode(e.target.value)}
                placeholder="SP-70"
                className="w-full rounded-[10px] border border-[#e3e5e9] bg-white px-3 py-2 text-[13px] text-[#1f2128] focus:border-[#0b5cff] focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
                Program name
              </label>
              <input
                type="text"
                required
                value={progName}
                onChange={(e) => setProgName(e.target.value)}
                placeholder="Precision Strike Pod"
                className="w-full rounded-[10px] border border-[#e3e5e9] bg-white px-3 py-2 text-[13px] text-[#1f2128] focus:border-[#0b5cff] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
                Host / Organization
              </label>
              <Select
                value={progHost}
                onChange={setProgHost}
                options={[
                  { value: "Air Armament Center", label: "Air Armament Center" },
                  { value: "Naval Air Systems", label: "Naval Air Systems" },
                  { value: "Space Rapid Capabilities", label: "Space Rapid Capabilities" },
                  { value: "Enterprise Platform", label: "Enterprise Platform" },
                ]}
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">Owner</label>
              <Select
                value={progOwner}
                onChange={setProgOwner}
                options={users.map((u) => ({
                  value: u.name,
                  label: `${u.name} (${u.workspace_role})`,
                }))}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
              Acquisition phase
            </label>
            <Select
              value={progPhase}
              onChange={setProgPhase}
              options={[
                { value: "MSA", label: "MSA · Material Solution Analysis" },
                { value: "TMRR", label: "TMRR · Tech Maturation & Risk Reduction" },
                { value: "EMD", label: "EMD · Engineering & Manufacturing Dev" },
                { value: "Production & Deployment", label: "P&D · Production & Deployment" },
                { value: "O&S", label: "O&S · Operations & Support" },
              ]}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
                Confidentiality
              </label>
              <Select
                value={progC}
                onChange={setProgC}
                options={["Low", "Moderate", "High"].map((v) => ({ value: v, label: v }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">Integrity</label>
              <Select
                value={progI}
                onChange={setProgI}
                options={["Low", "Moderate", "High"].map((v) => ({ value: v, label: v }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
                Availability
              </label>
              <Select
                value={progA}
                onChange={setProgA}
                options={["Low", "Moderate", "High"].map((v) => ({ value: v, label: v }))}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
              Initial baseline layer (optional)
            </label>
            <Select
              value={progBaselineLayer}
              onChange={setProgBaselineLayer}
              options={[
                { value: "", label: "None (8-control starter)" },
                { value: "nist-low", label: "NIST SP 800-53r5 Low" },
                { value: "nist-moderate", label: "NIST SP 800-53r5 Moderate" },
                { value: "nist-high", label: "NIST SP 800-53r5 High" },
                { value: "overlay-space", label: "CNSSI 1253 Space Overlay" },
                { value: "cnssi-1253-classified", label: "CNSSI 1253 Classified Overlay" },
              ]}
            />
          </div>
        </form>
      </Dialog>

      {/* Switch user modal */}
      <Dialog
        open={switchUserOpen}
        onClose={() => setSwitchUserOpen(false)}
        title="Switch active user"
        subtitle="Audit entries and sign-offs record this identity."
      >
        <div className="space-y-1.5">
          {users.map((u) => {
            const active = u.name === actor;
            return (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  setActor(u.name);
                  setSwitchUserOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-3 rounded-[10px] border px-3.5 py-2.5 text-left transition cursor-pointer ${
                  active
                    ? "border-[#0b5cff] bg-[#e8efff]"
                    : "border-[#e3e5e9] bg-white hover:bg-[#f6f7f8]"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-[13px] font-semibold text-[#1f2128]">
                      {u.name}
                    </span>
                    {u.dod_8140_role && (
                      <span className="rounded bg-[#f0f3f9] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0b5cff]">
                        {u.dod_8140_role}
                      </span>
                    )}
                  </div>
                  <div className="truncate text-[12px] text-[#6e7380]">
                    {u.title || u.workspace_role} · {u.email}
                  </div>
                </div>
                {active && (
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-[#0b5cff] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                    Active
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </Dialog>

      <CommandPalette />
      <ToastStack />

      <Dialog
        open={quickModal !== null}
        onClose={() => setQuickModal(null)}
        title={
          quickModal === "system"
            ? "New system / subsystem"
            : quickModal === "requirement"
              ? "New requirement"
              : quickModal === "evidence"
                ? "Upload evidence"
                : quickModal === "finding"
                  ? "New finding / gap"
                  : quickModal === "risk"
                    ? "New risk"
                    : "New POA&M item"
        }
        subtitle={
          activeProgram
            ? `Creating in ${activeProgram.program.code} · ${activeProgram.program.name}`
            : undefined
        }
        footer={
          <>
            <button
              type="button"
              onClick={() => setQuickModal(null)}
              className="rounded-full border border-[#e3e5e9] bg-white px-4 py-2 text-[12.5px] font-medium text-[#1f2128] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="quick-create-form"
              disabled={qmBusy}
              className="rounded-full bg-[#0b5cff] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#094ed6] disabled:opacity-60 cursor-pointer"
            >
              {qmBusy ? "Saving…" : "Create"}
            </button>
          </>
        }
      >
        <form id="quick-create-form" onSubmit={handleQuickCreateSubmit} className="space-y-3.5">
          {(quickModal === "system" || quickModal === "requirement") && (
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
                Code (optional — auto-generated if blank)
              </label>
              <input
                value={qmCode}
                onChange={(e) => setQmCode(e.target.value)}
                placeholder={quickModal === "system" ? "SUB-01" : "REQ-110"}
                className="w-full rounded-[10px] border border-[#e3e5e9] px-3 py-2 font-mono text-[13px]"
              />
            </div>
          )}
          <div>
            <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
              Title / Name
            </label>
            <input
              required
              value={qmTitle}
              onChange={(e) => setQmTitle(e.target.value)}
              placeholder="Enter descriptive title…"
              className="w-full rounded-[10px] border border-[#e3e5e9] px-3 py-2 text-[13px]"
            />
          </div>
          {quickModal !== "system" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
                  Linked control(s)
                </label>
                <input
                  list="qm-control-suggestions"
                  value={qmControl}
                  onChange={(e) => setQmControl(e.target.value)}
                  placeholder={quickModal === "requirement" ? "AC-2, IA-2" : "AC-2"}
                  className="w-full rounded-[10px] border border-[#e3e5e9] px-3 py-2 font-mono text-[13px]"
                />
                <datalist id="qm-control-suggestions">
                  {qmControlOpts.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              {quickModal === "evidence" ? (
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
                    Artifact kind
                  </label>
                  <Select
                    value={qmKind}
                    onChange={setQmKind}
                    options={[
                      "Test report",
                      "Scan export",
                      "Configuration",
                      "Policy",
                      "Audit log",
                    ].map((v) => ({ value: v, label: v }))}
                  />
                </div>
              ) : quickModal === "requirement" ? (
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
                    Allocated to subsystem
                  </label>
                  <Select
                    value={qmAlloc}
                    onChange={setQmAlloc}
                    options={[
                      { value: "System Enclave", label: "System Enclave" },
                      ...qmSystemOpts.map((s) => ({ value: s, label: s })),
                    ]}
                  />
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
                    Severity
                  </label>
                  <Select
                    value={qmSeverity}
                    onChange={setQmSeverity}
                    options={["Critical", "High", "Moderate", "Low"].map((v) => ({
                      value: v,
                      label: v,
                    }))}
                  />
                </div>
              )}
            </div>
          )}
          {quickModal === "evidence" ? (
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
                Attach artifact file (optional)
              </label>
              <input
                type="file"
                onChange={(e) => setQmFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-full file:border file:border-[#e3e5e9] file:bg-[#f7f8fa] file:px-3 file:py-1.5 file:text-xs file:font-semibold"
              />
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-[12px] font-medium text-[#4a4f5c]">
                {quickModal === "system"
                  ? "Kind (e.g. Subsystem, LRU, Enclave, Guard)"
                  : quickModal === "poam"
                    ? "Milestones / Remediation plan"
                    : "Statement / Description"}
              </label>
              <textarea
                rows={3}
                value={qmDetail}
                onChange={(e) => setQmDetail(e.target.value)}
                placeholder="Optional details…"
                className="w-full rounded-[10px] border border-[#e3e5e9] px-3 py-2 text-[13px]"
              />
            </div>
          )}
        </form>
      </Dialog>
    </div>
  );
}
