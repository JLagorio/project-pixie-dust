import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
  Search,
  Settings,
  Shield,
  ShieldAlert,
  Upload,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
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

class UtilityRailBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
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
    toast,
    route,
    navigate,
  } = useApp();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [reviewCount, setReviewCount] = useState(0);

  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileNavOpen(false);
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
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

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
        { label: "Home", route: "/home", match: ["/", "/portfolio"], icon: Home },
        { label: "My work", route: "/my-work", match: ["/tasks"], icon: ListChecks },
        {
          label: "Review queue",
          route: "/review-queue",
          icon: Inbox,
          badge: reviewCount || undefined,
        },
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

  const initials = actor
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  const renderSidebarBody = () => (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Zone 1: Scope-aware Header (ONLY shown inside a program) */}
      {inProgramScope && (
        <div className="shrink-0 border-b border-sidebar-border px-3 py-3">
          <button
            type="button"
            onClick={() => navigate("/home")}
            className="mb-1.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium text-muted-foreground transition hover:bg-accent hover:text-primary cursor-pointer"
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
          <div className="mt-1.5 h-4 truncate px-1 text-[11.5px] font-normal leading-4 text-muted-foreground">
            {activeProgram
              ? `${activeProgram.program.acq_phase} · ${activeProgram.program.rmf_step}`
              : "\u00A0"}
          </div>
        </div>
      )}

      {/* Zone 2: Scoped Independently Scrollable Navigation */}
      <nav
        aria-label={inProgramScope ? "Program navigation" : "Workspace navigation"}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-3"
      >
        {navGroups.map((group, idx) => (
          <div key={group.title} className={cn(idx > 0 && "mt-3 border-t border-border pt-3")}>
            <div className="truncate whitespace-nowrap px-2.5 pb-1.5 text-[11.5px] font-medium text-muted-foreground">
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
                    className={cn(
                      "flex h-9 w-full items-center justify-between gap-2 rounded-xl px-3 text-left text-[13.5px] transition cursor-pointer",
                      active
                        ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                        : "font-normal text-[#474e5c] hover:bg-accent hover:text-foreground",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={cn(
                          "h-4 w-4 shrink-0",
                          active ? "text-sidebar-accent-foreground" : "text-[#666d7c]",
                        )}
                      />
                      <span className="truncate whitespace-nowrap">{item.label}</span>
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={cn(
                          "num shrink-0 whitespace-nowrap text-[12px] font-medium",
                          active ? "text-sidebar-accent-foreground" : "text-muted-foreground",
                        )}
                      >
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
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
      {/* Fixed 56px top bar */}
      <header className="z-30 flex h-[56px] shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-3 sm:gap-3 sm:px-4 lg:px-5">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-label="Toggle navigation"
            className="shrink-0 text-muted-foreground hover:text-foreground lg:hidden"
          >
            {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </Button>

          <button
            type="button"
            onClick={() => navigate("/home")}
            className="flex min-w-0 items-center gap-2 rounded-lg py-1 pr-0.5 text-left sm:gap-2.5 sm:pr-1 cursor-pointer"
          >
            <svg
              viewBox="0 0 24 24"
              className="h-[20px] w-[20px] shrink-0 text-primary sm:h-[22px] sm:w-[22px]"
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
            <span className="truncate whitespace-nowrap text-sm font-bold tracking-[-0.015em] text-foreground sm:text-[15.5px]">
              Project Pixie Dust
            </span>
          </button>
        </div>

        {/* Center search trigger */}
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="hidden h-9 w-full max-w-[520px] items-center justify-between gap-2 rounded-full border border-input bg-background px-4 text-[13px] text-muted-foreground transition hover:border-info-border hover:bg-primary-soft/20 cursor-pointer sm:flex"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">Search programs, controls, evidence, findings…</span>
          </span>
          <kbd className="shrink-0 whitespace-nowrap rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            ⌘K
          </kbd>
        </button>

        {/* Right controls */}
        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => setSearchOpen(true)}
            aria-label="Open search"
            className="border-border text-muted-foreground sm:hidden"
          >
            <Search className="h-4 w-4" />
          </Button>

          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => navigate("/review-queue")}
            aria-label="Review queue"
            title="Review queue"
            className="relative h-8 w-8 shrink-0 rounded-full border-border text-muted-foreground hover:border-info-border hover:text-primary"
          >
            <Inbox className="h-4 w-4" />
            {reviewCount > 0 && (
              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-warning ring-2 ring-background" />
            )}
          </Button>

          <div ref={userMenuRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={userMenuOpen}
              onClick={() => setUserMenuOpen((v) => !v)}
              className="flex h-8 items-center gap-2 whitespace-nowrap rounded-full border border-border bg-background pr-2.5 pl-1.5 text-[12.5px] font-medium text-foreground transition hover:border-info-border hover:bg-primary-soft/30 cursor-pointer"
            >
              <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-primary-soft text-[11px] font-bold text-primary">
                {initials || "PD"}
              </span>
              <span className="hidden max-w-[130px] truncate md:inline">{actor}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            </button>
            {userMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 z-50 mt-2 w-56 rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-md"
              >
                <div className="truncate px-3 py-1.5 text-[11px] font-medium text-muted-foreground">
                  Signed in as <span className="font-semibold text-foreground">{actor}</span>
                </div>
                <div className="my-1 border-t border-border" />
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setUserMenuOpen(false);
                    setSwitchUserOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-popover-foreground hover:bg-primary-soft hover:text-primary cursor-pointer"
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
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-popover-foreground hover:bg-primary-soft hover:text-primary cursor-pointer"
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
                  className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-medium text-popover-foreground hover:bg-primary-soft hover:text-primary cursor-pointer"
                >
                  <Settings className="h-4 w-4 shrink-0" />
                  <span>Workspace settings</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Bounded viewport row: pure-white sidebar + independently scrolling pure-white canvas */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <aside className="hidden border-r border-sidebar-border bg-sidebar lg:flex lg:w-[244px] lg:shrink-0 lg:flex-col">
          {renderSidebarBody()}
        </aside>

        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-40 flex bg-foreground/35 backdrop-blur-[1.5px] lg:hidden"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setMobileNavOpen(false);
            }}
          >
            <aside className="flex h-full w-[268px] flex-col border-r border-sidebar-border bg-sidebar shadow-xl">
              <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-sidebar-border px-4">
                <span className="text-sm font-bold text-foreground">Navigation</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation"
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              {renderSidebarBody()}
            </aside>
          </div>
        )}

        <main
          id="main"
          className="@container min-w-0 flex-1 overflow-y-auto overflow-x-hidden bg-background"
        >
          <div className="mx-auto max-w-[1360px] px-5 py-7 sm:px-10">{children}</div>
        </main>

        <UtilityRailBoundary>
          <RecordUtilitiesBar />
        </UtilityRailBoundary>
      </div>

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
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-[10px] border px-3.5 py-2.5 text-left transition cursor-pointer",
                  active
                    ? "border-primary bg-primary-soft"
                    : "border-border bg-card hover:bg-accent",
                )}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-[13px] font-semibold text-foreground">
                      {u.name}
                    </span>
                    {u.dod_8140_role && (
                      <Badge
                        variant="secondary"
                        className="rounded bg-primary-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-primary"
                      >
                        {u.dod_8140_role}
                      </Badge>
                    )}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {u.title || u.workspace_role} · {u.email}
                  </div>
                </div>
                {active && (
                  <Badge className="shrink-0 whitespace-nowrap px-2.5 py-0.5 text-[11px] font-semibold">
                    Active
                  </Badge>
                )}
              </button>
            );
          })}
        </div>
      </Dialog>

      <CommandPalette />
      <ToastStack />
    </div>
  );
}
