import { useEffect, useState } from "react";
import { PiArrowLeft, PiSignIn } from "react-icons/pi";
import { FOCUS_RING, MOTION, TEXT_STYLES } from "../landing-tokens";
import { Logo } from "./Logo";

export interface NavItem {
  id: string;
  label: string;
}

interface LandingHeaderProps {
  navItems: NavItem[];
  activeSectionId: string;
  primaryCtaText: string;
  onNavigateSection: (id: string) => void;
  onPrimaryCta: () => void;
  onLogin: () => void;
  onMobileMenuChange?: (open: boolean) => void;
}

export function LandingHeader({
  navItems,
  activeSectionId,
  primaryCtaText,
  onNavigateSection,
  onPrimaryCta,
  onLogin,
  onMobileMenuChange,
}: LandingHeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const setMenuOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    setMobileMenuOpen((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      onMobileMenuChange?.(resolved);
      return resolved;
    });
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileMenuOpen]);

  const handleMobileNav = (id: string) => {
    setMenuOpen(false);
    onNavigateSection(id);
  };

  const handleMobileCta = () => {
    setMenuOpen(false);
    onPrimaryCta();
  };

  const handleMobileLogin = () => {
    setMenuOpen(false);
    onLogin();
  };

  return (
    <>
      <a
        href="#main-content"
        className={`sr-only focus:not-sr-only focus:fixed focus:top-4 focus:start-4 focus:z-[60] focus:inline-flex focus:items-center focus:min-h-[44px] bg-[#002786] text-[#FFFBF2] px-4 py-2.5 rounded-xl ${TEXT_STYLES["button-sm"]} ${FOCUS_RING}`}
      >
        انتقل إلى المحتوى الرئيسي
      </a>

      <header className="fixed top-[max(0.75rem,env(safe-area-inset-top))] inset-x-0 z-50 px-3 sm:px-4 pointer-events-none">
        <nav
          aria-label="التنقل الرئيسي"
          className="max-w-5xl mx-auto pointer-events-auto rounded-2xl border-2 border-[#002786]/12 bg-[#FFFBF2]/95 px-2.5 sm:px-3 py-1.5 flex items-center justify-between gap-2 sm:gap-3 shadow-[0_8px_24px_-10px_rgba(0,39,134,0.16)]"
        >
          {/* Brand: official Kidspeak Logo (full-color on desktop/tablet, framed mark-only on mobile) */}
          <a
            href="#hero"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: "smooth" });
              setMenuOpen(false);
            }}
            aria-label="العودة إلى أعلى صفحة كيدسبيك"
            className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl shrink-0 group transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 active:scale-95 motion-reduce:transform-none ${FOCUS_RING}`}
          >
            <span className="hidden sm:inline-flex">
              <Logo variant="full-color" size="md" />
            </span>
            <span className="inline-flex sm:hidden">
              <Logo variant="mark-only" size="sm" framed />
            </span>
          </a>

          {/* Desktop nav links */}
          <div className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              const isActive = activeSectionId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateSection(item.id)}
                  aria-current={isActive ? "location" : undefined}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl ${TEXT_STYLES["title-4"]} ${MOTION.hover} active:scale-[0.97] ${FOCUS_RING} ${
                    isActive
                      ? "bg-[#FEF3C7] text-[#002786] border border-[#FFB500]/50"
                      : "text-[#334155] hover:text-[#002786] hover:bg-[#FEF3C7]/60 border border-transparent"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          {/* Actions: Login + Tactile Orange Primary CTA (same action as Hero) + Mobile menu toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onLogin}
              className={`hidden sm:inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl text-[#002786]/85 hover:text-[#002786] hover:bg-[#FEF3C7]/60 active:scale-[0.98] ${TEXT_STYLES["button-sm"]} ${MOTION.hover} ${FOCUS_RING}`}
            >
              <PiSignIn className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>دخول</span>
            </button>

            <button
              type="button"
              onClick={onPrimaryCta}
              className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FFB500] hover:bg-[#FFC42E] active:bg-[#FFC42E] text-[#002786] border-2 border-[#002786] shadow-[0_3px_0_#002786] hover:shadow-[0_4px_0_#002786] hover:-translate-y-0.5 active:translate-y-[2px] active:shadow-[0_1px_0_#002786] whitespace-nowrap ${TEXT_STYLES["button-sm"]} font-bold ${MOTION.hover} ${FOCUS_RING}`}
            >
              <span>{primaryCtaText}</span>
              <PiArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-panel"
              aria-label={mobileMenuOpen ? "إغلاق القائمة" : "فتح القائمة"}
              className={`md:hidden inline-flex items-center justify-center w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border-2 border-[#002786]/20 bg-white hover:bg-[#FEF3C7]/50 active:bg-[#FEF3C7] text-[#002786] active:scale-[0.95] ${MOTION.hover} ${FOCUS_RING}`}
            >
              <span className="relative w-4 h-4 block" aria-hidden="true">
                <span
                  className={`absolute inset-x-0 top-1 h-0.5 bg-current rounded-full transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    mobileMenuOpen ? "translate-y-1 rotate-45" : "translate-y-0 rotate-0"
                  }`}
                />
                <span
                  className={`absolute inset-x-0 top-2 h-0.5 bg-current rounded-full transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    mobileMenuOpen ? "opacity-0 scale-x-0" : "opacity-100 scale-x-100"
                  }`}
                />
                <span
                  className={`absolute inset-x-0 top-3 h-0.5 bg-current rounded-full transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                    mobileMenuOpen ? "-translate-y-1 -rotate-45" : "translate-y-0 rotate-0"
                  }`}
                />
              </span>
            </button>
          </div>
        </nav>
      </header>

      {/* Full-height warm cream mobile menu panel using 100dvh and safe-area insets */}
      <div
        id="mobile-nav-panel"
        aria-hidden={!mobileMenuOpen}
        className={`md:hidden fixed inset-0 z-40 h-[100dvh] min-h-[100svh] overflow-y-auto bg-[#FFFBF2] px-5 pt-[max(5.75rem,calc(env(safe-area-inset-top)+4.75rem))] pb-[max(2rem,calc(env(safe-area-inset-bottom)+1.5rem))] flex flex-col justify-between transition-[opacity,visibility] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
          mobileMenuOpen
            ? "opacity-100 visible pointer-events-auto"
            : "opacity-0 invisible pointer-events-none"
        }`}
      >
        <div className="flex flex-col gap-3">
          {navItems.map((item, idx) => {
            const delayMs = Math.min(idx * 50, 200);
            const isActive = activeSectionId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                tabIndex={mobileMenuOpen ? 0 : -1}
                onClick={() => handleMobileNav(item.id)}
                style={{ transitionDelay: mobileMenuOpen ? `${delayMs}ms` : "0ms" }}
                className={`text-start min-h-[52px] px-4 py-3.5 rounded-2xl border-2 ${TEXT_STYLES["heading-5"]} ${MOTION.layout} active:scale-[0.98] ${FOCUS_RING} ${
                  mobileMenuOpen
                    ? "translate-y-0 opacity-100"
                    : "translate-y-4 opacity-0"
                } ${
                  isActive
                    ? "border-[#002786] bg-[#FEF3C7] text-[#002786] shadow-[3px_3px_0_#002786]"
                    : "border-[#002786]/15 bg-white text-[#002786] hover:bg-[#FEF3C7]/40 active:bg-[#FEF3C7]"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div
          style={{
            transitionDelay: mobileMenuOpen
              ? `${Math.min(navItems.length * 50, 250)}ms`
              : "0ms",
          }}
          className={`flex flex-col gap-3 pt-6 ${MOTION.layout} ${
            mobileMenuOpen ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"
          }`}
        >
          <button
            type="button"
            tabIndex={mobileMenuOpen ? 0 : -1}
            onClick={handleMobileCta}
            className={`w-full min-h-[52px] inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-2xl bg-[#FFB500] hover:bg-[#FFC42E] active:bg-[#FFC42E] text-[#002786] border-2 border-[#002786] shadow-[0_4px_0_#002786] active:translate-y-[3px] active:shadow-[0_1px_0_#002786] ${TEXT_STYLES["button-lg"]} ${MOTION.hover} ${FOCUS_RING}`}
          >
            <span>{primaryCtaText}</span>
            <PiArrowLeft className="w-5 h-5 shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            tabIndex={mobileMenuOpen ? 0 : -1}
            onClick={handleMobileLogin}
            className={`w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border-2 border-[#002786]/20 bg-white hover:bg-[#FEF3C7]/40 active:bg-[#FEF3C7] text-[#002786] active:scale-[0.98] ${TEXT_STYLES["button-md"]} ${MOTION.hover} ${FOCUS_RING}`}
          >
            <PiSignIn className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>دخول المنصة</span>
          </button>

          <button
            type="button"
            tabIndex={mobileMenuOpen ? 0 : -1}
            onClick={() => setMenuOpen(false)}
            className={`w-full min-h-[44px] inline-flex items-center justify-center px-4 py-2 rounded-xl text-[#475569] hover:text-[#002786] active:bg-[#FEF3C7]/50 ${TEXT_STYLES["button-sm"]} ${MOTION.hover} ${FOCUS_RING}`}
          >
            إغلاق القائمة
          </button>
        </div>
      </div>
    </>
  );
}
