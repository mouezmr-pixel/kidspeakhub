import { Switch, Route, Redirect } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useGetMe } from "@workspace/api-client-react";
import { LanguageProvider } from "@/contexts/language-context";
import { Suspense } from "react";
import { BranchProvider } from "@/contexts/branch-context";
import { Logo } from "@/pages/landing/components/Logo";
import { lazyWithRetry } from "@/lib/lazyWithRetry";

function PageLoader() {
  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-3 bg-[#FFFBF2]">
      <Logo variant="mark-only" size="lg" framed className="animate-pulse" />
      <p className="text-xs font-medium text-[#002786]/70">جاري التحميل...</p>
    </div>
  );
}

function RouteContentLoader() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-3 animate-in fade-in duration-150">
      <div className="w-8 h-8 rounded-full border-2 border-[#002786]/20 border-t-[#002786] animate-spin" />
      <p className="text-xs font-medium text-muted-foreground">جاري فتح الصفحة...</p>
    </div>
  );
}

const Layout = lazyWithRetry(() =>
  import("@/components/layout").then((m) => ({ default: m.Layout })),
);
const NotFound = lazyWithRetry(() => import("@/pages/not-found"));
const Login = lazyWithRetry(() => import("@/pages/login"));
const BranchesPage = lazyWithRetry(() => import("@/pages/branches"));
const Dashboard = lazyWithRetry(() => import("@/pages/dashboard"));
const Students = lazyWithRetry(() => import("@/pages/students"));
const StudentProfile = lazyWithRetry(() => import("@/pages/students/profile"));
const Evaluations = lazyWithRetry(() => import("@/pages/evaluations"));
const Levels = lazyWithRetry(() => import("@/pages/levels"));
const Payments = lazyWithRetry(() => import("@/pages/payments"));
const Revenue = lazyWithRetry(() => import("@/pages/revenue"));
const Performance = lazyWithRetry(() => import("@/pages/performance"));
const Users = lazyWithRetry(() => import("@/pages/users"));
const Settings = lazyWithRetry(() => import("@/pages/settings"));
const Behavioral = lazyWithRetry(() => import("@/pages/behavioral"));
const Groups = lazyWithRetry(() => import("@/pages/groups"));
const GroupDetail = lazyWithRetry(() => import("@/pages/groups/detail"));
const SessionReportPage = lazyWithRetry(() => import("@/pages/groups/session-report"));
const TeacherEarnings = lazyWithRetry(() => import("@/pages/groups/earnings"));
const ParentConsultations = lazyWithRetry(() => import("@/pages/consultations/parent"));
const AdminConsultations = lazyWithRetry(() => import("@/pages/consultations/admin"));
const PsychologistConsultations = lazyWithRetry(() => import("@/pages/consultations/psychologist"));
const NewsPage = lazyWithRetry(() => import("@/pages/news"));
const InboxPage = lazyWithRetry(() => import("@/pages/inbox"));
const RequestsPage = lazyWithRetry(() => import("@/pages/requests"));
const GalleryPage = lazyWithRetry(() => import("@/pages/gallery"));
const MyProfile = lazyWithRetry(() => import("@/pages/my-profile"));
const PsychologistFeed = lazyWithRetry(() => import("@/pages/psychologist"));
const PsychologistEarnings = lazyWithRetry(() => import("@/pages/psychologist/earnings"));
const ProgramsPage = lazyWithRetry(() => import("@/pages/programs"));
const AdminFinancialRequests = lazyWithRetry(() => import("@/pages/admin/financial-requests"));
const StudioPage = lazyWithRetry(() => import("@/pages/studio"));
const StudioProjectPage = lazyWithRetry(() => import("@/pages/studio/project"));
const IdeaBoxPage = lazyWithRetry(() => import("@/pages/idea-box"));
const RegistrationRequestsPage = lazyWithRetry(() => import("@/pages/admin/registration-requests"));
const OurMethodPage = lazyWithRetry(() => import("@/pages/our-method"));
const WebContentPage = lazyWithRetry(() => import("@/pages/admin/web-content"));
const AdminLandingSettings = lazyWithRetry(() => import("@/pages/admin/landing-settings"));
const MarketingHub = lazyWithRetry(() => import("@/pages/admin/marketing-hub"));
const AdminSalaries = lazyWithRetry(() => import("@/pages/admin/salaries"));
const SchedulePage = lazyWithRetry(() => import("@/pages/schedule"));
const EmployeeDashboard = lazyWithRetry(() => import("@/pages/employee-dashboard"));
const ParentDashboard = lazyWithRetry(() => import("@/pages/parent-dashboard"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function ProtectedRoute({
  component: Component,
  allowedRoles,
  requiredPermission,
  redirectTo = "/login",
}: {
  component: any;
  allowedRoles?: string[];
  requiredPermission?: string;
  redirectTo?: string;
}) {
  const { data: user, isLoading } = useGetMe();

  if (isLoading) {
    return <RouteContentLoader />;
  }
  if (!user) return <Redirect to="/login" />;

  if ((user as any).customRoleId && requiredPermission) {
    const userPerms: string[] = (user as any).permissions ?? [];
    if (!userPerms.includes(requiredPermission)) return <Redirect to={redirectTo} />;
  } else if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Redirect to={redirectTo} />;
  }

  return (
    <Suspense fallback={<RouteContentLoader />}>
      <Component />
    </Suspense>
  );
}

export default function LmsAppShell() {
  return (
    <LanguageProvider>
      <BranchProvider>
        <QueryClientProvider client={queryClient}>
          <TooltipProvider>
            <Suspense fallback={<PageLoader />}>
              <Switch>
                <Route path="/login" component={Login} />

                <Route path="/dashboard">
                  <Layout><ProtectedRoute component={Dashboard} allowedRoles={["admin", "accountant", "branch_manager"]} requiredPermission="dashboard" /></Layout>
                </Route>
                <Route path="/students">
                  <Layout><ProtectedRoute component={Students} requiredPermission="students" /></Layout>
                </Route>
                <Route path="/students/:id">
                  <Layout><ProtectedRoute component={StudentProfile} requiredPermission="students" /></Layout>
                </Route>
                <Route path="/evaluations">
                  <Layout><ProtectedRoute component={Evaluations} allowedRoles={["admin", "teacher", "branch_manager"]} requiredPermission="evaluations" /></Layout>
                </Route>
                <Route path="/levels">
                  <Layout><ProtectedRoute component={Levels} allowedRoles={["admin"]} requiredPermission="levels" /></Layout>
                </Route>
                <Route path="/payments">
                  <Layout><ProtectedRoute component={Payments} allowedRoles={["admin", "parent", "accountant", "branch_manager", "receptionist"]} requiredPermission="payments" /></Layout>
                </Route>
                <Route path="/revenue">
                  <Layout><ProtectedRoute component={Revenue} allowedRoles={["admin", "accountant", "branch_manager"]} requiredPermission="revenue" /></Layout>
                </Route>
                <Route path="/behavioral">
                  <Layout><ProtectedRoute component={Behavioral} allowedRoles={["admin", "psychologist"]} requiredPermission="behavioral" /></Layout>
                </Route>
                <Route path="/performance">
                  <Layout><ProtectedRoute component={Performance} allowedRoles={["admin"]} requiredPermission="performance" /></Layout>
                </Route>
                <Route path="/users">
                  <Layout><ProtectedRoute component={Users} allowedRoles={["admin", "branch_manager"]} requiredPermission="users" /></Layout>
                </Route>
                <Route path="/employee-dashboard">
                  <Layout><ProtectedRoute component={EmployeeDashboard} allowedRoles={["teacher", "psychologist"]} requiredPermission="my_profile" /></Layout>
                </Route>
                <Route path="/parent-dashboard">
                  <Layout><ProtectedRoute component={ParentDashboard} allowedRoles={["parent"]} requiredPermission="my_profile" /></Layout>
                </Route>
                <Route path="/groups">
                  <Layout><ProtectedRoute component={Groups} allowedRoles={["admin", "teacher", "branch_manager", "receptionist"]} requiredPermission="groups" /></Layout>
                </Route>
                <Route path="/groups/earnings">
                  <Layout><ProtectedRoute component={TeacherEarnings} allowedRoles={["admin", "teacher", "branch_manager"]} requiredPermission="groups" /></Layout>
                </Route>
                <Route path="/groups/:groupId/sessions/:sessionId/report">
                  <Layout><ProtectedRoute component={SessionReportPage} allowedRoles={["admin", "teacher", "psychologist", "branch_manager"]} requiredPermission="groups" /></Layout>
                </Route>
                <Route path="/groups/:id">
                  <Layout><ProtectedRoute component={GroupDetail} allowedRoles={["admin", "teacher", "psychologist", "branch_manager", "receptionist"]} requiredPermission="groups" /></Layout>
                </Route>
                <Route path="/consultations">
                  <Layout><ProtectedRoute component={ParentConsultations} allowedRoles={["parent"]} requiredPermission="consultations" /></Layout>
                </Route>
                <Route path="/admin/consultations">
                  <Layout><ProtectedRoute component={AdminConsultations} allowedRoles={["admin"]} requiredPermission="consultations" /></Layout>
                </Route>
                <Route path="/psychologist/consultations">
                  <Layout><ProtectedRoute component={PsychologistConsultations} allowedRoles={["psychologist", "admin"]} requiredPermission="consultations" /></Layout>
                </Route>
                <Route path="/news">
                  <Layout><ProtectedRoute component={NewsPage} requiredPermission="news" /></Layout>
                </Route>
                <Route path="/requests">
                  <Layout><ProtectedRoute component={RequestsPage} allowedRoles={["admin", "parent"]} requiredPermission="requests" /></Layout>
                </Route>
                <Route path="/inbox">
                  <Layout><ProtectedRoute component={InboxPage} requiredPermission="inbox" /></Layout>
                </Route>
                <Route path="/gallery">
                  <Layout><ProtectedRoute component={GalleryPage} requiredPermission="gallery" /></Layout>
                </Route>
                <Route path="/psychologist/feed">
                  <Layout><ProtectedRoute component={PsychologistFeed} allowedRoles={["admin", "psychologist"]} requiredPermission="psychologist_feed" /></Layout>
                </Route>
                <Route path="/psychologist/sessions">
                  <Layout><ProtectedRoute component={Groups} allowedRoles={["psychologist", "admin"]} requiredPermission="psychologist_sessions" /></Layout>
                </Route>
                <Route path="/psychologist/earnings">
                  <Layout><ProtectedRoute component={PsychologistEarnings} allowedRoles={["psychologist", "admin", "teacher", "receptionist", "accountant", "branch_manager"]} requiredPermission="psychologist_earnings" /></Layout>
                </Route>
                <Route path="/programs">
                  <Layout><ProtectedRoute component={ProgramsPage} allowedRoles={["admin"]} requiredPermission="programs" /></Layout>
                </Route>
                <Route path="/admin/financial-requests">
                  <Layout><ProtectedRoute component={AdminFinancialRequests} allowedRoles={["admin"]} requiredPermission="financial_requests" /></Layout>
                </Route>
                <Route path="/studio/:id">
                  <Layout><ProtectedRoute component={StudioProjectPage} allowedRoles={["admin", "designer", "marketer", "photographer"]} requiredPermission="studio" /></Layout>
                </Route>
                <Route path="/studio">
                  <Layout><ProtectedRoute component={StudioPage} allowedRoles={["admin", "designer", "marketer", "photographer"]} requiredPermission="studio" /></Layout>
                </Route>
                <Route path="/settings">
                  <Layout><ProtectedRoute component={Settings} allowedRoles={["admin"]} requiredPermission="settings" redirectTo="/my-profile" /></Layout>
                </Route>
                <Route path="/my-profile">
                  <Layout><ProtectedRoute component={MyProfile} allowedRoles={["teacher", "psychologist", "accountant", "photographer", "designer", "admin", "branch_manager", "receptionist"]} requiredPermission="my_profile" /></Layout>
                </Route>
                <Route path="/idea-box">
                  <Layout><ProtectedRoute component={IdeaBoxPage} requiredPermission="idea_box" /></Layout>
                </Route>
                <Route path="/admin/registration-requests">
                  <Layout><ProtectedRoute component={RegistrationRequestsPage} allowedRoles={["admin", "receptionist"]} requiredPermission="registration_requests" /></Layout>
                </Route>
                <Route path="/our-method">
                  <Layout><ProtectedRoute component={OurMethodPage} allowedRoles={["parent", "admin"]} /></Layout>
                </Route>
                <Route path="/branches">
                  <Layout><ProtectedRoute component={BranchesPage} allowedRoles={["admin"]} requiredPermission="branches" /></Layout>
                </Route>
                <Route path="/admin/web-content">
                  <Layout><ProtectedRoute component={WebContentPage} allowedRoles={["admin"]} requiredPermission="web_content" /></Layout>
                </Route>
                <Route path="/admin/landing-settings">
                  <Layout><ProtectedRoute component={AdminLandingSettings} allowedRoles={["admin", "branch_manager"]} requiredPermission="web_content" /></Layout>
                </Route>
                <Route path="/admin/marketing-hub">
                  <Layout><ProtectedRoute component={MarketingHub} allowedRoles={["admin"]} requiredPermission="marketing_hub" /></Layout>
                </Route>
                <Route path="/admin/salaries">
                  <Layout><ProtectedRoute component={AdminSalaries} allowedRoles={["admin"]} requiredPermission="users" /></Layout>
                </Route>
                <Route path="/schedule">
                  <Layout><ProtectedRoute component={SchedulePage} requiredPermission="my_profile" /></Layout>
                </Route>

                <Route component={NotFound} />
              </Switch>
            </Suspense>
            <Toaster />
          </TooltipProvider>
        </QueryClientProvider>
      </BranchProvider>
    </LanguageProvider>
  );
}
