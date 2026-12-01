import { useEffect, useRef } from "react";
import { Link } from "wouter";
import {
  PiArrowUpLeft,
  PiEnvelopeSimple,
  PiFacebookLogo,
  PiInstagramLogo,
  PiMapPin,
  PiPhone,
  PiTiktokLogo,
  PiWaveform,
  PiWhatsappLogo,
  PiYoutubeLogo,
} from "react-icons/pi";
import type { LandingSettings } from "@/types/landing-settings";
import {
  DISPLAY_FONT,
  FOCUS_RING,
  MOTION,
  SHADOWS,
  TEXT_STYLES,
} from "../landing-tokens";
import {
  formatPhoneHref,
  formatWhatsAppUrl,
  hasFooterContactInfo,
  type PublicSchoolContactLike,
} from "../landing-utils";
import { LEGAL_HAS_PLACEHOLDERS } from "../LegalPages";
import { DoodleSquiggle, DoodleStar } from "./CreativeElements";
import { Logo } from "./Logo";

export interface PublicSchoolFooterInfo extends PublicSchoolContactLike {
  [key: string]: unknown;
}

interface LandingFooterProps {
  tagline: LandingSettings["footer"]["tagline"];
  school: PublicSchoolFooterInfo | null;
  topBgClass?: string;
  onNavigateSection: (id: string) => void;
  onLogin: () => void;
  onVisibilityChange?: (visible: boolean) => void;
}

export function LandingFooter({
  tagline,
  school,
  topBgClass = "bg-[#FFF6E5]",
  onNavigateSection,
  onLogin,
  onVisibilityChange,
}: LandingFooterProps) {
  const footerRef = useRef<HTMLElement>(null);
  const showContact = hasFooterContactInfo(school);
  const displayTagline =
    tagline?.trim() || "مركز كيدسبيك لتعليم اللغات — منهج التحدث أولاً";

  useEffect(() => {
    const node = footerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        onVisibilityChange?.(entry.isIntersecting);
      },
      { threshold: 0.02 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [onVisibilityChange]);

  const primaryPhoneHref = formatPhoneHref(school?.phone);
  const secondaryPhoneHref = formatPhoneHref(school?.phone2);
  const whatsappUrl = formatWhatsAppUrl(school?.whatsapp);

  return (
    <footer
      ref={footerRef}
      dir="rtl"
      lang="ar"
      className="relative bg-[#002786] text-[#FFFBF2] overflow-x-clip"
    >
      {/* Sound-wave divider transitioning smoothly from preceding section into deep navy (#002786) */}
      <div aria-hidden="true" className={`relative w-full ${topBgClass} leading-none`}>
        <svg
          viewBox="0 0 1440 88"
          preserveAspectRatio="none"
          className="block w-full h-12 sm:h-16 md:h-20"
          fill="none"
        >
          <path
            d="M0 54 C 140 16, 260 16, 390 48 C 520 80, 640 12, 760 44 C 880 76, 1020 18, 1160 46 C 1280 70, 1370 28, 1440 42 L 1440 88 L 0 88 Z"
            fill="#002786"
          />
          <path
            d="M0 54 C 140 16, 260 16, 390 48 C 520 80, 640 12, 760 44 C 880 76, 1020 18, 1160 46 C 1280 70, 1370 28, 1440 42"
            stroke="#FFB500"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Subtle warm radial glow */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-20 bottom-0 bg-[radial-gradient(ellipse_at_18%_25%,rgba(255,181,0,0.12),transparent_48%),radial-gradient(ellipse_at_85%_75%,rgba(255,255,255,0.06),transparent_45%)] pointer-events-none"
      />

      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-10 sm:pt-10 sm:pb-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          {/* Brand Column */}
          <div
            className={`${
              showContact ? "md:col-span-5" : "md:col-span-7"
            } flex flex-col items-start gap-4`}
          >
            <div className="relative inline-flex items-center">
              <Logo variant="light" size="xl" />
              <DoodleStar className="hidden sm:block -ms-1 -mt-8 w-7 h-7 text-[#FFB500]" />
            </div>

            <p className={`${TEXT_STYLES["body-3"]} text-[#FFFBF2]/90 max-w-md`}>
              {displayTagline}
            </p>

            {/* Friendly sticker + doodle accent */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <span
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border-2 border-[#FFFBF2] bg-[#FFB500] text-[#002786] ${SHADOWS.stickerNavySm} -rotate-1`}
              >
                <PiWaveform className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className={TEXT_STYLES["caption-3"]}>
                  التحدّث أولاً · Speaking First
                </span>
              </span>
              <DoodleSquiggle className="w-16 h-4 text-[#FFB500]/75" />
            </div>
          </div>

          {/* Quick Links Column */}
          <div
            className={`${
              showContact ? "md:col-span-3" : "md:col-span-5"
            } space-y-2`}
          >
            <h3 className={`${DISPLAY_FONT} text-lg font-bold text-[#FFB500] pb-1`}>
              روابط سريعة
            </h3>
            <ul className="space-y-1">
              {[
                { label: "البرامج التعليمية", action: () => onNavigateSection("programs") },
                { label: "منهج التعليم", action: () => onNavigateSection("method") },
                { label: "الأسئلة الشائعة", action: () => onNavigateSection("faq") },
                { label: "التسجيل", action: () => onNavigateSection("register") },
                { label: "دخول المنصة", action: onLogin },
              ].map((link) => (
                <li key={link.label}>
                  <button
                    type="button"
                    onClick={link.action}
                    className={`group min-h-[44px] w-full sm:w-auto inline-flex items-center justify-between sm:justify-start gap-2 text-base font-medium text-[#FFFBF2]/90 hover:text-[#FFB500] active:text-[#FFB500] ${MOTION.hover} ${FOCUS_RING} focus-visible:ring-[#FFB500] focus-visible:ring-offset-[#002786] rounded-xl px-2 -mx-2 py-2`}
                  >
                    <span>{link.label}</span>
                    <PiArrowUpLeft
                      className="w-4 h-4 opacity-70 group-hover:opacity-100 transition-opacity shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact Column — hidden gracefully when /api/public/settings contact info is empty */}
          {showContact && school && (
            <div className="md:col-span-4 space-y-2">
              <h3 className={`${DISPLAY_FONT} text-lg font-bold text-[#FFB500] pb-1`}>
                تواصل معنا
              </h3>
              <ul className="space-y-1 text-base text-[#FFFBF2]/90">
                {school.email?.trim() && (
                  <li className="flex items-center gap-2.5">
                    <PiEnvelopeSimple
                      className="w-5 h-5 text-[#FFB500] shrink-0"
                      aria-hidden="true"
                    />
                    <a
                      href={`mailto:${school.email.trim()}`}
                      className={`min-h-[44px] inline-flex items-center hover:text-[#FFB500] break-all rounded-xl px-1 ${MOTION.hover} ${FOCUS_RING} focus-visible:ring-[#FFB500] focus-visible:ring-offset-[#002786]`}
                    >
                      {school.email.trim()}
                    </a>
                  </li>
                )}
                {primaryPhoneHref && school.phone?.trim() && (
                  <li className="flex items-center gap-2.5">
                    <PiPhone
                      className="w-5 h-5 text-[#FFB500] shrink-0"
                      aria-hidden="true"
                    />
                    <a
                      href={primaryPhoneHref}
                      dir="ltr"
                      className={`min-h-[44px] inline-flex items-center hover:text-[#FFB500] rounded-xl px-1 ${MOTION.hover} ${FOCUS_RING} focus-visible:ring-[#FFB500] focus-visible:ring-offset-[#002786]`}
                    >
                      {school.phone.trim()}
                    </a>
                  </li>
                )}
                {secondaryPhoneHref && school.phone2?.trim() && (
                  <li className="flex items-center gap-2.5">
                    <PiPhone
                      className="w-5 h-5 text-[#FFB500] shrink-0"
                      aria-hidden="true"
                    />
                    <a
                      href={secondaryPhoneHref}
                      dir="ltr"
                      className={`min-h-[44px] inline-flex items-center hover:text-[#FFB500] rounded-xl px-1 ${MOTION.hover} ${FOCUS_RING} focus-visible:ring-[#FFB500] focus-visible:ring-offset-[#002786]`}
                    >
                      {school.phone2.trim()}
                    </a>
                  </li>
                )}
                {whatsappUrl && (
                  <li className="flex items-center gap-2.5">
                    <PiWhatsappLogo
                      className="w-5 h-5 text-[#FFB500] shrink-0"
                      aria-hidden="true"
                    />
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={`min-h-[44px] inline-flex items-center hover:text-[#FFB500] rounded-xl px-1 ${MOTION.hover} ${FOCUS_RING} focus-visible:ring-[#FFB500] focus-visible:ring-offset-[#002786]`}
                    >
                      تواصل عبر واتساب
                    </a>
                  </li>
                )}
                {school.address?.trim() && (
                  <li className="flex items-start gap-2.5 py-2">
                    <PiMapPin
                      className="w-5 h-5 text-[#FFB500] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{school.address.trim()}</span>
                  </li>
                )}
              </ul>

              {(school.instagram?.trim() ||
                school.facebook?.trim() ||
                school.youtube?.trim() ||
                school.tiktok?.trim()) && (
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {school.instagram?.trim() && (
                    <a
                      href={school.instagram.trim()}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Instagram"
                      className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border border-[#FFFBF2]/20 bg-white/10 hover:bg-[#FFB500] active:scale-95 text-[#FFFBF2] hover:text-[#002786] flex items-center justify-center ${MOTION.hover} ${FOCUS_RING} focus-visible:ring-[#FFB500] focus-visible:ring-offset-[#002786]`}
                    >
                      <PiInstagramLogo className="w-5 h-5" aria-hidden="true" />
                    </a>
                  )}
                  {school.facebook?.trim() && (
                    <a
                      href={school.facebook.trim()}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Facebook"
                      className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border border-[#FFFBF2]/20 bg-white/10 hover:bg-[#FFB500] active:scale-95 text-[#FFFBF2] hover:text-[#002786] flex items-center justify-center ${MOTION.hover} ${FOCUS_RING} focus-visible:ring-[#FFB500] focus-visible:ring-offset-[#002786]`}
                    >
                      <PiFacebookLogo className="w-5 h-5" aria-hidden="true" />
                    </a>
                  )}
                  {school.youtube?.trim() && (
                    <a
                      href={school.youtube.trim()}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="YouTube"
                      className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border border-[#FFFBF2]/20 bg-white/10 hover:bg-[#FFB500] active:scale-95 text-[#FFFBF2] hover:text-[#002786] flex items-center justify-center ${MOTION.hover} ${FOCUS_RING} focus-visible:ring-[#FFB500] focus-visible:ring-offset-[#002786]`}
                    >
                      <PiYoutubeLogo className="w-5 h-5" aria-hidden="true" />
                    </a>
                  )}
                  {school.tiktok?.trim() && (
                    <a
                      href={school.tiktok.trim()}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="TikTok"
                      className={`w-11 h-11 min-w-[44px] min-h-[44px] rounded-xl border border-[#FFFBF2]/20 bg-white/10 hover:bg-[#FFB500] active:scale-95 text-[#FFFBF2] hover:text-[#002786] flex items-center justify-center ${MOTION.hover} ${FOCUS_RING} focus-visible:ring-[#FFB500] focus-visible:ring-offset-[#002786]`}
                    >
                      <PiTiktokLogo className="w-5 h-5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Legal & Copyright Bar */}
      <div className="relative bg-[#001858] border-t border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col sm:flex-row items-center justify-between gap-2 sm:gap-4 text-sm text-[#FFFBF2]/85">
          <p className="text-center sm:text-start">
            © {new Date().getFullYear()} Kidspeak Language Center — جميع الحقوق محفوظة
          </p>
          {!LEGAL_HAS_PLACEHOLDERS && (
            <div className="flex items-center gap-3">
              <Link
                href="/privacy"
                className={`min-h-[44px] inline-flex items-center hover:text-[#FFB500] underline-offset-4 hover:underline rounded-xl px-2 ${MOTION.hover} ${FOCUS_RING} focus-visible:ring-[#FFB500] focus-visible:ring-offset-[#001858]`}
              >
                سياسة الخصوصية
              </Link>
              <span aria-hidden="true" className="text-white/30">
                ·
              </span>
              <Link
                href="/terms"
                className={`min-h-[44px] inline-flex items-center hover:text-[#FFB500] underline-offset-4 hover:underline rounded-xl px-2 ${MOTION.hover} ${FOCUS_RING} focus-visible:ring-[#FFB500] focus-visible:ring-offset-[#001858]`}
              >
                الشروط والأحكام
              </Link>
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}
