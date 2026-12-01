import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import type { LandingSettings } from "@/types/landing-settings";
import { lazyWithRetry } from "@/lib/lazyWithRetry";
import { LandingHeader, type NavItem } from "./components/LandingHeader";
import { LandingHero } from "./components/LandingHero";
import {
  SAFE_LANDING_DEFAULTS,
  filterActivePublicLevels,
  parseLandingV3Response,
  resolveConsistentLandingData,
  resolveLandingSettingsForEnv,
  validateRegistrationForm,
  type RegistrationFormErrors,
} from "./landing-utils";

const LandingPainsSection = lazyWithRetry(() =>
  import("./components/LandingPainsSection").then((m) => ({
    default: m.LandingPainsSection,
  })),
);
const LandingTaglineSection = lazyWithRetry(() =>
  import("./components/LandingTaglineSection").then((m) => ({
    default: m.LandingTaglineSection,
  })),
);
const LandingMethodSection = lazyWithRetry(() =>
  import("./components/LandingMethodSection").then((m) => ({
    default: m.LandingMethodSection,
  })),
);
const LandingDifferentiatorsSection = lazyWithRetry(() =>
  import("./components/LandingDifferentiatorsSection").then((m) => ({
    default: m.LandingDifferentiatorsSection,
  })),
);
const LandingExtraSections = lazyWithRetry(() =>
  import("./components/LandingExtraSections").then((m) => ({
    default: m.LandingExtraSections,
  })),
);
const LandingFaqSection = lazyWithRetry(() =>
  import("./components/LandingFaqSection").then((m) => ({
    default: m.LandingFaqSection,
  })),
);
const LandingCtaBanner = lazyWithRetry(() =>
  import("./components/LandingRegisterSection").then((m) => ({
    default: m.LandingCtaBanner,
  })),
);
const LandingRegisterSection = lazyWithRetry(() =>
  import("./components/LandingRegisterSection").then((m) => ({
    default: m.LandingRegisterSection,
  })),
);
const LandingFooter = lazyWithRetry(() =>
  import("./components/LandingFooter").then((m) => ({
    default: m.LandingFooter,
  })),
);
const StickyMobileCtaBar = lazyWithRetry(() =>
  import("./components/StickyMobileCtaBar").then((m) => ({
    default: m.StickyMobileCtaBar,
  })),
);

const NAV_ITEMS: NavItem[] = [
  { id: "method", label: "المنهج" },
  { id: "differentiators", label: "ما يميِّزنا" },
  { id: "programs", label: "البرامج" },
  { id: "register", label: "التسجيل" },
];

export default function Landing() {
  const [, navigate] = useLocation();
  const [school, setSchool] = useState<any>(null);
  const [levels, setLevels] = useState<any[]>([]);
  const [cms, setCms] = useState<LandingSettings>(SAFE_LANDING_DEFAULTS);
  const [hasRemoteCms, setHasRemoteCms] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedSuccess, setSubmittedSuccess] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<RegistrationFormErrors>({});

  // Sticky mobile CTA visibility state
  const [heroVisible, setHeroVisible] = useState(true);
  const [registerVisible, setRegisterVisible] = useState(false);
  const [footerVisible, setFooterVisible] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  const [form, setForm] = useState({
    parentName: "",
    parentPhone: "",
    parentEmail: "",
    childName: "",
    childAge: "",
    preferredLevel: "",
    notes: "",
  });

  // Enforce Arabic RTL + zero horizontal overflow while landing is mounted
  useEffect(() => {
    const root = document.documentElement;
    const prevDir = root.dir;
    const prevLang = root.lang;
    const prevOverflowX = root.style.overflowX;

    const enforceRtl = () => {
      if (root.dir !== "rtl") root.dir = "rtl";
      if (root.lang !== "ar") root.lang = "ar";
    };

    enforceRtl();
    root.style.overflowX = "clip";

    const observer = new MutationObserver(() => enforceRtl());
    observer.observe(root, { attributes: true, attributeFilter: ["dir", "lang"] });

    return () => {
      observer.disconnect();
      root.dir = prevDir || "ltr";
      root.lang = prevLang || "en";
      root.style.overflowX = prevOverflowX;
    };
  }, []);

  // Detect soft keyboard open (visualViewport shrink + input focus fallback for in-app browsers)
  useEffect(() => {
    if (typeof window === "undefined") return;

    const baseHeight = window.innerHeight;
    const updateKeyboardState = () => {
      const vv = window.visualViewport;
      const activeTag = document.activeElement?.tagName;
      const isFieldFocused =
        activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT";
      const viewportShrunk = vv ? baseHeight - vv.height > 140 : false;
      setKeyboardOpen(isFieldFocused || viewportShrunk);
    };

    const vv = window.visualViewport;
    vv?.addEventListener("resize", updateKeyboardState);
    document.addEventListener("focusin", updateKeyboardState);
    document.addEventListener("focusout", updateKeyboardState);

    return () => {
      vv?.removeEventListener("resize", updateKeyboardState);
      document.removeEventListener("focusin", updateKeyboardState);
      document.removeEventListener("focusout", updateKeyboardState);
    };
  }, []);

  // Fetch public settings, levels, and landing_v3 CMS configuration
  useEffect(() => {
    fetch("/api/public/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then(setSchool)
      .catch(() => {});

    fetch("/api/public/levels")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => setLevels(filterActivePublicLevels(Array.isArray(rows) ? rows : [])))
      .catch(() => {});

    fetch("/api/public/cms/settings/landing_v3")
      .then((r) => (r.ok ? r.json() : null))
      .then((payload) => {
        const parsed = parseLandingV3Response(payload);
        setCms(parsed.settings);
        setHasRemoteCms(parsed.hasRemoteData);
      })
      .catch(() => {});
  }, []);

  // Track active nav section with IntersectionObserver
  useEffect(() => {
    const ids = NAV_ITEMS.map((item) => item.id);
    const elements = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);

    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length > 0) {
          setActiveSectionId(visible[0].target.id);
        }
      },
      { rootMargin: "-25% 0px -55% 0px", threshold: [0.1, 0.4] },
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [cms.sections]);

  const scrollTo = useCallback((id: string) => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    document.getElementById(id)?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
      block: "start",
    });
  }, []);

  const envCms = useMemo(
    () => resolveLandingSettingsForEnv(cms, import.meta.env.PROD),
    [cms],
  );
  const { cms: activeCms, heroBadges, heroVisualGroupSize } = useMemo(
    () => resolveConsistentLandingData(envCms, levels),
    [envCms, levels],
  );
  const primaryCtaText = activeCms.hero.primaryCta?.trim() || "سجّل طفلك الآن";
  const handlePrimaryCta = useCallback(() => scrollTo("register"), [scrollTo]);

  const handleClearFieldError = useCallback((field: keyof RegistrationFormErrors) => {
    setFormErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }, []);

  const handleSubmit = async () => {
    const validation = validateRegistrationForm(form);
    if (Object.keys(validation).length > 0) {
      setFormErrors(validation);
      setSubmittedSuccess(false);
      setSubmitError("يُرجى التحقق من الحقول الموضحة باللون الأحمر.");
      const firstInvalidId = validation.parentName
        ? "reg-parent-name"
        : validation.parentPhone
          ? "reg-parent-phone"
          : validation.parentEmail
            ? "reg-parent-email"
            : "reg-child-name";
      document.getElementById(firstInvalidId)?.focus();
      return;
    }

    setFormErrors({});
    setSubmitError(null);
    setSubmitting(true);
    try {
      const r = await fetch("/api/public/enquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (!r.ok) throw new Error("submit failed");
      setSubmittedSuccess(true);
      setForm({
        parentName: "",
        parentPhone: "",
        parentEmail: "",
        childName: "",
        childAge: "",
        preferredLevel: "",
        notes: "",
      });
    } catch {
      setSubmitError("تعذّر إرسال الطلب حالياً. يُرجى المحاولة مرة أخرى أو الاتصال بنا مباشرة.");
    } finally {
      setSubmitting(false);
    }
  };

  const stickyCtaVisible =
    !heroVisible && !registerVisible && !footerVisible && !mobileMenuOpen && !keyboardOpen;

  return (
    <div
      dir="rtl"
      lang="ar"
      className="min-h-[100dvh] bg-[#FFFBF2] text-[#002786] font-['IBM_Plex_Sans_Arabic',sans-serif] not-italic overflow-x-clip"
    >
      <style>{`
        @keyframes ksSpokenWord {
          0% {
            opacity: 0;
            transform: translateY(12px) scale(0.95);
          }
          100% {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        @keyframes ksDrawUnderline {
          0% {
            stroke-dashoffset: 180;
          }
          100% {
            stroke-dashoffset: 0;
          }
        }
        @keyframes ksFloatA {
          0%, 100% {
            transform: translateY(0px) rotate(-2deg);
          }
          50% {
            transform: translateY(-6px) rotate(-1deg);
          }
        }
        @keyframes ksFloatB {
          0%, 100% {
            transform: translateY(0px) rotate(2deg);
          }
          50% {
            transform: translateY(-7px) rotate(3deg);
          }
        }
        @keyframes ksWaveBar {
          0%, 100% {
            transform: scaleY(0.72);
          }
          50% {
            transform: scaleY(1.12);
          }
        }
        .ks-spoken-word {
          animation: ksSpokenWord 540ms cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .ks-draw-underline {
          stroke-dasharray: 180;
          stroke-dashoffset: 180;
          animation: ksDrawUnderline 700ms cubic-bezier(0.22, 1, 0.36, 1) 420ms forwards;
        }
        .ks-float-a {
          animation: ksFloatA 4.8s ease-in-out infinite;
        }
        .ks-float-b {
          animation: ksFloatB 5.4s ease-in-out infinite;
        }
        .ks-wave-bar {
          animation: ksWaveBar 1.8s ease-in-out infinite;
        }
        [data-hero-offscreen="true"] .ks-float-a,
        [data-hero-offscreen="true"] .ks-float-b,
        [data-hero-offscreen="true"] .ks-wave-bar {
          animation-play-state: paused !important;
        }
        @media (prefers-reduced-motion: reduce) {
          .ks-spoken-word,
          .ks-draw-underline,
          .ks-float-a,
          .ks-float-b,
          .ks-wave-bar {
            animation: none !important;
            opacity: 1 !important;
            transform: none !important;
            stroke-dashoffset: 0 !important;
          }
        }
      `}</style>

      <LandingHeader
        navItems={NAV_ITEMS}
        activeSectionId={activeSectionId}
        primaryCtaText={primaryCtaText}
        onNavigateSection={scrollTo}
        onPrimaryCta={handlePrimaryCta}
        onLogin={() => navigate("/login")}
        onMobileMenuChange={setMobileMenuOpen}
      />

      <main id="main-content">
        <LandingHero
          badge={activeCms.hero.badge}
          title={activeCms.hero.title}
          subtitle={activeCms.hero.subtitle}
          primaryCtaText={primaryCtaText}
          videoUrl={activeCms.hero.videoUrl}
          badges={heroBadges}
          visualGroupSize={heroVisualGroupSize}
          onPrimaryCta={handlePrimaryCta}
          onVisibilityChange={setHeroVisible}
        />

        <Suspense fallback={null}>
          {activeCms.sections.pains && (
            <LandingPainsSection
              pains={activeCms.pains}
              primaryCtaText={primaryCtaText}
              onPrimaryCta={handlePrimaryCta}
            />
          )}

          <LandingTaglineSection />

          {activeCms.sections.method && (
            <LandingMethodSection method={activeCms.method} />
          )}

          {activeCms.sections.differentiators && (
            <LandingDifferentiatorsSection
              differentiators={activeCms.differentiators}
            />
          )}

          <LandingExtraSections
            cms={activeCms}
            levels={levels}
            primaryCtaText={primaryCtaText}
            onScrollToRegister={handlePrimaryCta}
          />

          <LandingFaqSection
            cms={activeCms}
            levels={levels}
            school={school}
            hasRemoteCms={hasRemoteCms}
          />

          {activeCms.sections.ctaBanner && (
            <LandingCtaBanner
              ctaBanner={activeCms.ctaBanner}
              onPrimaryCta={handlePrimaryCta}
            />
          )}

          {activeCms.sections.register && (
            <LandingRegisterSection
              register={activeCms.register}
              levels={levels}
              form={form}
              setForm={setForm}
              errors={formErrors}
              onClearFieldError={handleClearFieldError}
              submitting={submitting}
              submittedSuccess={submittedSuccess}
              submitError={submitError}
              onResetSuccess={() => setSubmittedSuccess(false)}
              school={school}
              primaryCtaText={primaryCtaText}
              onSubmit={handleSubmit}
              onSectionVisibilityChange={setRegisterVisible}
            />
          )}
        </Suspense>
      </main>

      <Suspense fallback={null}>
        <LandingFooter
          tagline={activeCms.footer.tagline}
          school={school}
          topBgClass={activeCms.sections.register ? "bg-[#FFF6E5]" : "bg-[#FFFBF2]"}
          onNavigateSection={scrollTo}
          onLogin={() => navigate("/login")}
          onVisibilityChange={setFooterVisible}
        />
      </Suspense>

      <Suspense fallback={null}>
        <StickyMobileCtaBar
          visible={stickyCtaVisible}
          ctaText={primaryCtaText}
          school={school}
          onPrimaryCta={handlePrimaryCta}
        />
      </Suspense>
    </div>
  );
}
