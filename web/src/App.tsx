import { AppProvider, useApp } from "./context/AppContext";
import { AppShell } from "./components/layout/AppShell";
import { ToastStack } from "./components/primitives/Toast";
import { matchSubRouteId } from "./lib/routes";
import {
  AssessmentShowPage,
  AssetShowPage,
  EvidenceShowPage,
  FindingShowPage,
  PlanShowPage,
  PoamShowPage,
  PolicyShowPage,
  RequirementShowPage,
  RiskShowPage,
  StigShowPage,
  SystemShowPage,
} from "./pages/AssuranceShowPages";
import { ControlShowPage } from "./pages/ControlShowPage";
import {
  ComponentShowPage,
  FrameworkShowPage,
  ProductShowPage,
  SupplierShowPage,
  TaskShowPage,
} from "./pages/WorkspaceRecordShowPages";
import { HomePage } from "./pages/HomePage";
import { PortfolioPage } from "./pages/PortfolioPage";
import { ProgramWizardPage } from "./pages/ProgramWizardPage";
import { MyWorkPage } from "./pages/MyWorkPage";
import { ReviewQueuePage } from "./pages/ReviewQueuePage";
import { ProductsPage } from "./pages/ProductsPage";
import { LibraryPage } from "./pages/LibraryPage";
import { AiAgentsPage } from "./pages/AiAgentsPage";
import { SettingsHubPage } from "./pages/SettingsHubPage";
import { ProgramOverviewPage } from "./pages/ProgramOverviewPage";
import { LifecyclePage } from "./pages/LifecyclePage";
import { SystemHubPage } from "./pages/SystemHubPage";
import { ControlsPage } from "./pages/ControlsPage";
import { SctmWorkbookPage } from "./pages/SctmWorkbookPage";
import { RequirementsPage } from "./pages/RequirementsPage";
import { EvidencePage } from "./pages/EvidencePage";
import { DocumentsHubPage } from "./pages/DocumentsHubPage";
import { AssessmentsFindingsPage } from "./pages/AssessmentsFindingsPage";
import { StigPage } from "./pages/StigPage";
import { RisksPoamPage } from "./pages/RisksPoamPage";
import { AuthorizationPage } from "./pages/AuthorizationPage";
import { ProgramSettingsPage } from "./pages/ProgramSettingsPage";
import { PeopleRolesPage } from "./pages/PeopleRolesPage";
import { EventLogPage } from "./pages/EventLogPage";
import { WorkspaceSettingsPage } from "./pages/WorkspaceSettingsPage";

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
    case "/programs/new":
      return <ProgramWizardPage />;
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
      return <HomePage />;
  }
}

function AppContent() {
  const { innerPath } = useApp();
  if (innerPath === "/programs/new" || innerPath.startsWith("/programs/new/")) {
    return (
      <>
        <ProgramWizardPage />
        <ToastStack />
      </>
    );
  }
  return (
    <AppShell>
      <RouteView />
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
