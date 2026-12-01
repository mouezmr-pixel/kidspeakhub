import { Switch, Route, Router as WouterRouter } from "wouter";
import { Component, Suspense, type ReactNode } from "react";
import { Logo } from "@/pages/landing/components/Logo";
import { lazyWithRetry } from "@/lib/lazyWithRetry";

function AppShellLoader() {
  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-3 bg-[#FFFBF2]">
      <Logo variant="mark-only" size="lg" framed className="animate-pulse" />
      <p className="text-xs font-medium text-[#002786]/70">جاري التحميل...</p>
    </div>
  );
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { crashed: false };
  }
  static getDerivedStateFromError() {
    return { crashed: true };
  }
  componentDidCatch(_error: unknown, info: { componentStack: string }) {
    console.error("AppErrorBoundary caught:", _error);
    console.error("Component stack:", info.componentStack);
  }
  render() {
    if (this.state.crashed) {
      return (
        <div className="min-h-[100dvh] flex items-center justify-center bg-[#002786] px-4">
          <div className="text-center text-[#FFFBF2] space-y-4">
            <Logo variant="light" size="lg" />
            <p className="text-sm text-[#FFFBF2]/80">حدث خطأ غير متوقع أثناء تحميل الصفحة.</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-[#F5A600] text-[#002786] text-xs font-bold hover:opacity-90 transition-opacity"
            >
              إعادة التحميل / Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Public routes — completely isolated from LmsAppShell
const LandingPage = lazyWithRetry(() => import("@/pages/landing"));
const PrivacyPolicyPage = lazyWithRetry(() =>
  import("@/pages/landing/LegalPages").then((m) => ({ default: m.PrivacyPolicyPage })),
);
const TermsPage = lazyWithRetry(() =>
  import("@/pages/landing/LegalPages").then((m) => ({ default: m.TermsPage })),
);
const PublicLanguageShell = lazyWithRetry(() => import("@/components/public-language-shell"));
const PublicPageRenderer = lazyWithRetry(() => import("@/pages/public-page"));
const CampaignLandingPage = lazyWithRetry(() => import("@/pages/campaign-landing"));

// LMS application shell — loaded only for /login and authenticated routes
const LmsAppShell = lazyWithRetry(() => import("@/LmsAppShell"));

function App() {
  return (
    <AppErrorBoundary>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
        <Suspense fallback={<AppShellLoader />}>
          <Switch>
            <Route path="/" component={LandingPage} />
            <Route path="/privacy" component={PrivacyPolicyPage} />
            <Route path="/terms" component={TermsPage} />
            <Route path="/p/:slug">
              <PublicLanguageShell>
                <PublicPageRenderer />
              </PublicLanguageShell>
            </Route>
            <Route path="/lp/:slug">
              <PublicLanguageShell withToaster>
                <CampaignLandingPage />
              </PublicLanguageShell>
            </Route>
            <Route>
              <LmsAppShell />
            </Route>
          </Switch>
        </Suspense>
      </WouterRouter>
    </AppErrorBoundary>
  );
}

export default App;
