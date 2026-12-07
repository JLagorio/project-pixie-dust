import { lazy, Suspense } from "react";
import { AppShell } from "./components/layout/AppShell";
import { ToastStack } from "./components/primitives/Toast";
import { Button } from "./components/ui/button";
import { Card, CardContent, CardHeader } from "./components/ui/card";
import { Skeleton } from "./components/ui/skeleton";
import { AppProvider, useApp } from "./context/AppContext";
import { matchSubRouteId } from "./lib/routes";

// Lazy-loaded pages for clean Vite chunk splitting
const ControlShowPage = lazy(() =>
  import("./pages/ControlShowPage").then((m) => ({ default: m.ControlShowPage })),
);
const SystemShowPage = lazy(() =>
  import("./pages/show/SystemAssetShowPages").then((m) => ({ default: m.SystemShowPage })),
);
const AssetShowPage = lazy(() =>
  import("./pages/show/SystemAssetShowPages").then((m) => ({ default: m.AssetShowPage })),
);
const RequirementShowPage = lazy(() =>
  import("./pages/show/RequirementEvidenceShowPages").then((m) => ({
    default: m.RequirementShowPage,
  })),
);
const EvidenceShowPage = lazy(() =>
  import("./pages/show/RequirementEvidenceShowPages").then((m) => ({
    default: m.EvidenceShowPage,
  })),
);
const FindingShowPage = lazy(() =>
  import("./pages/show/FindingAssessmentStigShowPages").then((m) => ({
    default: m.FindingShowPage,
  })),
);
const AssessmentShowPage = lazy(() =>
  import("./pages/show/FindingAssessmentStigShowPages").then((m) => ({
    default: m.AssessmentShowPage,
  })),
);
const StigShowPage = lazy(() =>
  import("./pages/show/FindingAssessmentStigShowPages").then((m) => ({ default: m.StigShowPage })),
);
const PoamShowPage = lazy(() =>
  import("./pages/show/RiskPoamThreatShowPages").then((m) => ({ default: m.PoamShowPage })),
);
const RiskShowPage = lazy(() =>
  import("./pages/show/RiskPoamThreatShowPages").then((m) => ({ default: m.RiskShowPage })),
);
const ThreatShowPage = lazy(() =>
  import("./pages/show/RiskPoamThreatShowPages").then((m) => ({ default: m.ThreatShowPage })),
);
const PlanShowPage = lazy(() =>
  import("./pages/show/PlanPolicyShowPages").then((m) => ({ default: m.PlanShowPage })),
);
const PolicyShowPage = lazy(() =>
  import("./pages/show/PlanPolicyShowPages").then((m) => ({ default: m.PolicyShowPage })),
);
const ProductShowPage = lazy(() =>
  import("./pages/show/ProductComponentSupplierShowPages").then((m) => ({
    default: m.ProductShowPage,
  })),
);
const ComponentShowPage = lazy(() =>
  import("./pages/show/ProductComponentSupplierShowPages").then((m) => ({
    default: m.ComponentShowPage,
  })),
);
const SupplierShowPage = lazy(() =>
  import("./pages/show/ProductComponentSupplierShowPages").then((m) => ({
    default: m.SupplierShowPage,
  })),
);
const FrameworkShowPage = lazy(() =>
  import("./pages/show/FrameworkTaskShowPages").then((m) => ({ default: m.FrameworkShowPage })),
);
const TaskShowPage = lazy(() =>
  import("./pages/show/FrameworkTaskShowPages").then((m) => ({ default: m.TaskShowPage })),
);

const HomePage = lazy(() => import("./pages/HomePage").then((m) => ({ default: m.HomePage })));
const PortfolioPage = lazy(() =>
  import("./pages/PortfolioPage").then((m) => ({ default: m.PortfolioPage })),
);
const ProgramWizardPage = lazy(() =>
  import("./pages/ProgramWizardPage").then((m) => ({ default: m.ProgramWizardPage })),
);
const MyWorkPage = lazy(() =>
  import("./pages/MyWorkPage").then((m) => ({ default: m.MyWorkPage })),
);
const ReviewQueuePage = lazy(() =>
  import("./pages/ReviewQueuePage").then((m) => ({ default: m.ReviewQueuePage })),
);
const ProductsPage = lazy(() =>
  import("./pages/ProductsPage").then((m) => ({ default: m.ProductsPage })),
);
const LibraryPage = lazy(() =>
  import("./pages/LibraryPage").then((m) => ({ default: m.LibraryPage })),
);
const AiAgentsPage = lazy(() =>
  import("./pages/AiAgentsPage").then((m) => ({ default: m.AiAgentsPage })),
);
const SettingsHubPage = lazy(() =>
  import("./pages/SettingsHubPage").then((m) => ({ default: m.SettingsHubPage })),
);
const ProgramOverviewPage = lazy(() =>
  import("./pages/ProgramOverviewPage").then((m) => ({ default: m.ProgramOverviewPage })),
);
const LifecyclePage = lazy(() =>
  import("./pages/LifecyclePage").then((m) => ({ default: m.LifecyclePage })),
);
const SystemHubPage = lazy(() =>
  import("./pages/SystemHubPage").then((m) => ({ default: m.SystemHubPage })),
);
const ControlsPage = lazy(() =>
  import("./pages/ControlsPage").then((m) => ({ default: m.ControlsPage })),
);
const SctmWorkbookPage = lazy(() =>
  import("./pages/SctmWorkbookPage").then((m) => ({ default: m.SctmWorkbookPage })),
);
const RequirementsPage = lazy(() =>
  import("./pages/RequirementsPage").then((m) => ({ default: m.RequirementsPage })),
);
const EvidencePage = lazy(() =>
  import("./pages/EvidencePage").then((m) => ({ default: m.EvidencePage })),
);
const DocumentsHubPage = lazy(() =>
  import("./pages/DocumentsHubPage").then((m) => ({ default: m.DocumentsHubPage })),
);
const AssessmentsFindingsPage = lazy(() =>
  import("./pages/AssessmentsFindingsPage").then((m) => ({ default: m.AssessmentsFindingsPage })),
);
const StigPage = lazy(() => import("./pages/StigPage").then((m) => ({ default: m.StigPage })));
const RisksPoamPage = lazy(() =>
  import("./pages/RisksPoamPage").then((m) => ({ default: m.RisksPoamPage })),
);
const AuthorizationPage = lazy(() =>
  import("./pages/AuthorizationPage").then((m) => ({ default: m.AuthorizationPage })),
);
const ProgramSettingsPage = lazy(() =>
  import("./pages/ProgramSettingsPage").then((m) => ({ default: m.ProgramSettingsPage })),
);
const PeopleRolesPage = lazy(() =>
  import("./pages/PeopleRolesPage").then((m) => ({ default: m.PeopleRolesPage })),
);
const EventLogPage = lazy(() =>
  import("./pages/EventLogPage").then((m) => ({ default: m.EventLogPage })),
);
const WorkspaceSettingsPage = lazy(() =>
  import("./pages/WorkspaceSettingsPage").then((m) => ({ default: m.WorkspaceSettingsPage })),
);

function PageSkeleton() {
  return (
    <div className="space-y-4 p-1" aria-busy="true" aria-label="Loading view">
      <Card>
        <CardHeader className="space-y-2.5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-7 w-72 max-w-full" />
        </CardHeader>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardContent className="space-y-3">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-3">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-24 w-full" />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function NotFoundView({ path }: { path: string }) {
  const { navigate } = useApp();
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <Card className="w-full max-w-md py-6">
        <CardContent className="space-y-4 px-6 text-center">
          <div className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            404 · Page not found
          </div>
          <h1 className="text-lg font-semibold text-foreground">
            We couldn&apos;t find that route
          </h1>
          <p className="text-sm text-muted-foreground">
            No view is registered for <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">{path}</code>.
          </p>
          <div>
            <Button type="button" onClick={() => navigate("/home")}>
              Back to Home
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function RouteView() {
  const { innerPath } = useApp();
  const path = innerPath || "/";

  const controlId = matchSubRouteId(path, "/controls");
  if (controlId) return <ControlShowPage id={controlId} />;
  const sysId = matchSubRouteId(path, "/systems");
  if (sysId) return <SystemShowPage id={sysId} />;
  const reqId = matchSubRouteId(path, "/requirements");
  if (reqId) return <RequirementShowPage id={reqId} />;
  const evId = matchSubRouteId(path, "/evidence");
  if (evId) return <EvidenceShowPage id={evId} />;
  const fndId = matchSubRouteId(path, "/findings");
  if (fndId) return <FindingShowPage id={fndId} />;
  const poamId = matchSubRouteId(path, "/poam");
  if (poamId) return <PoamShowPage id={poamId} />;
  const riskId = matchSubRouteId(path, "/risks");
  if (riskId) return <RiskShowPage id={riskId} />;
  const threatId = matchSubRouteId(path, "/threats");
  if (threatId) return <ThreatShowPage id={threatId} />;
  const stigId = matchSubRouteId(path, "/stig");
  if (stigId) return <StigShowPage id={stigId} />;
  const asmtId = matchSubRouteId(path, "/assessments");
  if (asmtId) return <AssessmentShowPage id={asmtId} />;
  const planId = matchSubRouteId(path, "/plans");
  if (planId) return <PlanShowPage id={planId} />;
  const policyId = matchSubRouteId(path, "/policies");
  if (policyId) return <PolicyShowPage id={policyId} />;
  const invId = matchSubRouteId(path, "/inventory");
  if (invId) return <AssetShowPage id={invId} />;

  const prodId = matchSubRouteId(path, "/products");
  if (prodId) return <ProductShowPage id={prodId} />;
  const cmpId = matchSubRouteId(path, "/components");
  if (cmpId) return <ComponentShowPage id={cmpId} />;
  const supId = matchSubRouteId(path, "/suppliers");
  if (supId) return <SupplierShowPage id={supId} />;
  const fwId = matchSubRouteId(path, "/frameworks");
  if (fwId) return <FrameworkShowPage id={fwId} />;
  const taskId = matchSubRouteId(path, "/tasks");
  if (taskId) return <TaskShowPage id={taskId} />;

  switch (path) {
    case "/":
    case "/home":
      return <HomePage />;
    case "/portfolio":
      return <PortfolioPage />;
    case "/my-work":
      return <MyWorkPage />;
    case "/review-queue":
      return <ReviewQueuePage />;
    case "/products":
      return <ProductsPage initialTab="products" />;
    case "/components":
      return <ProductsPage initialTab="components" />;
    case "/suppliers":
      return <ProductsPage initialTab="suppliers" />;
    case "/frameworks":
      return <LibraryPage initialTab="frameworks" />;
    case "/integrations":
      return <LibraryPage initialTab="integrations" />;
    case "/data-calls":
      return <LibraryPage initialTab="data-calls" />;
    case "/reports":
      return <LibraryPage initialTab="reports" />;
    case "/ai-agents":
      return <AiAgentsPage />;
    case "/settings/deadlines":
      return <SettingsHubPage initialTab="deadlines" />;
    case "/settings/notifications":
      return <SettingsHubPage initialTab="notifications" />;
    case "/settings/enclaves":
      return <SettingsHubPage initialTab="enclaves" />;
    case "/settings/providers":
      return <SettingsHubPage initialTab="providers" />;
    case "/overview":
      return <ProgramOverviewPage />;
    case "/lifecycle":
      return <LifecyclePage />;
    case "/system":
    case "/inventory":
      return <SystemHubPage initialTab="inventory" />;
    case "/reuse":
      return <SystemHubPage initialTab="reuse" />;
    case "/boundary":
      return <SystemHubPage initialTab="boundary" />;
    case "/providers":
      return <SystemHubPage initialTab="providers" />;
    case "/interconnections":
    case "/ppsm":
      return <SystemHubPage initialTab="interconnections" />;
    case "/controls":
      return <ControlsPage initialTab="register" />;
    case "/sctm":
      return <SctmWorkbookPage />;
    case "/requirements":
      return <RequirementsPage />;
    case "/evidence":
      return <EvidencePage />;
    case "/evidence-search":
      return <EvidencePage initialTab="search" />;
    case "/documents":
    case "/ssp":
      return <DocumentsHubPage initialTab="ssp" />;
    case "/plans":
      return <DocumentsHubPage initialTab="plans" />;
    case "/policies":
      return <DocumentsHubPage initialTab="policies" />;
    case "/agreements":
      return <DocumentsHubPage initialTab="agreements" />;
    case "/findings":
      return <AssessmentsFindingsPage initialTab="findings" />;
    case "/assessments":
      return <AssessmentsFindingsPage initialTab="assessments" />;
    case "/cyber-te":
      return <AssessmentsFindingsPage initialTab="cyber-te" />;
    case "/conmon":
      return <AssessmentsFindingsPage initialTab="conmon" />;
    case "/stig":
      return <StigPage />;
    case "/poam":
      return <RisksPoamPage initialTab="poam" />;
    case "/risks":
      return <RisksPoamPage initialTab="risks" />;
    case "/threats":
      return <RisksPoamPage initialTab="threats" />;
    case "/authorization":
      return <AuthorizationPage initialTab="decision" />;
    case "/monitoring":
    case "/sia":
      return <AuthorizationPage initialTab="sia" />;
    case "/package-room":
      return <AuthorizationPage initialTab="package-room" />;
    case "/settings":
      return <ProgramSettingsPage />;
    case "/people":
      return <PeopleRolesPage />;
    case "/event-log":
      return <EventLogPage />;
    case "/workspace":
      return <WorkspaceSettingsPage />;
    default:
      return <NotFoundView path={path} />;
  }
}

function AppContent() {
  const { innerPath } = useApp();
  if (innerPath === "/programs/new" || innerPath.startsWith("/programs/new/")) {
    return (
      <>
        <Suspense fallback={<PageSkeleton />}>
          <ProgramWizardPage />
        </Suspense>
        <ToastStack />
      </>
    );
  }
  return (
    <AppShell>
      <Suspense fallback={<PageSkeleton />}>
        <RouteView />
      </Suspense>
    </AppShell>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
