import type { ComponentType } from "react";
import {
  PiBookOpen,
  PiChatCircleDots,
  PiFileText,
  PiGraduationCap,
  PiHeart,
  PiMedal,
  PiShieldCheck,
  PiSmiley,
  PiSparkle,
  PiTarget,
  PiUsersThree,
} from "react-icons/pi";
import type { LandingSettings } from "@/types/landing-settings";
import {
  ANIMATION_TIMINGS,
  DISPLAY_FONT,
  MOTION,
  SHADOWS,
  STICKER_ROTATIONS,
  TEXT_STYLES,
} from "../landing-tokens";
import { BidiText } from "./BidiText";
import {
  DoodleSquiggle,
  DoodleStar,
  SectionHeading,
  useScrollReveal,
} from "./CreativeElements";

interface LandingDifferentiatorsSectionProps {
  differentiators: LandingSettings["differentiators"];
}

const PHOSPHOR_ICON_MAP: Record<string, ComponentType<{ className?: string }>> = {
  Users: PiUsersThree,
  Heart: PiHeart,
  FileText: PiFileText,
  BookOpen: PiBookOpen,
  GraduationCap: PiGraduationCap,
  Award: PiMedal,
  Target: PiTarget,
  ShieldCheck: PiShieldCheck,
  Smile: PiSmiley,
  MessageSquare: PiChatCircleDots,
  Sparkles: PiSparkle,
};

export function LandingDifferentiatorsSection({
  differentiators,
}: LandingDifferentiatorsSectionProps) {
  const { ref, revealed } = useScrollReveal(0.12);

  if (!differentiators.items || differentiators.items.length === 0) return null;

  return (
    <section
      id="differentiators"
      aria-labelledby="differentiators-heading"
      className="relative bg-[#FFFBF2] py-16 sm:py-24 px-4 sm:px-6 overflow-x-clip"
    >
      {/* Soft cream-amber background wash */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_80%_25%,rgba(255,181,0,0.12),transparent_48%),radial-gradient(ellipse_at_15%_80%,rgba(0,39,134,0.05),transparent_48%)] pointer-events-none"
      />

      <div ref={ref} className="relative max-w-5xl mx-auto">
        <div className="relative">
          <DoodleStar className="hidden sm:block absolute -top-2 end-4 w-8 h-8 text-[#B85000]" />
          <SectionHeading
            titleId="differentiators-heading"
            badge="النتائج التي يلمسها طفلك"
            badgeIcon={
              <PiSparkle
                className="w-4 h-4 text-[#B85000] shrink-0"
                aria-hidden="true"
              />
            }
            title={differentiators.title}
            subtitle="ركائز عملية تجعل كل حصة خطوة حقيقية نحو التحدّث بثقة"
          />
        </div>

        {/* Outcome-driven sticker cards with slight alternating rotation + hover state */}
        <div
          className={`grid grid-cols-1 gap-6 sm:gap-7 ${
            differentiators.items.length === 3 ? "md:grid-cols-3" : "sm:grid-cols-2"
          }`}
        >
          {differentiators.items.map((item, idx) => {
            const Icon = PHOSPHOR_ICON_MAP[item.icon] ?? PiSparkle;
            const isWarmCard = idx === 1 || idx === 2;
            const rotationClass = STICKER_ROTATIONS[idx % STICKER_ROTATIONS.length];

            return (
              <div
                key={idx}
                style={{
                  transitionDelay: revealed
                    ? `${idx * ANIMATION_TIMINGS.revealStaggerMs}ms`
                    : "0ms",
                }}
                className={`${MOTION.layout} ${
                  revealed
                    ? "opacity-100 translate-y-0"
                    : "opacity-0 translate-y-6"
                }`}
              >
                <article
                  className={`group h-full rounded-3xl border-2 border-[#002786] p-6 sm:p-7 flex items-start gap-4 ${rotationClass} hover:rotate-0 hover:-translate-y-1.5 ${MOTION.hover} ${
                    isWarmCard
                      ? `bg-[#FEF3C7] ${SHADOWS.stickerOrangeLg} hover:shadow-[7px_7px_0_#002786]`
                      : `bg-white ${SHADOWS.stickerNavyLg} hover:shadow-[7px_7px_0_#FFB500]`
                  }`}
                >
                  <div
                    className={`w-12 h-12 rounded-2xl border-2 border-[#002786] flex items-center justify-center shrink-0 transition-transform duration-300 group-hover:scale-105 motion-reduce:transform-none ${
                      isWarmCard
                        ? "bg-[#002786] text-[#FFB500]"
                        : "bg-[#FFB500] text-[#002786]"
                    }`}
                  >
                    <Icon className="w-6 h-6" aria-hidden="true" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        dir="ltr"
                        lang="en"
                        className={`${DISPLAY_FONT} text-xs font-bold text-[#B85000]`}
                      >
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <DoodleSquiggle className="w-12 h-3 text-[#002786]/25 opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                    </div>

                    <h3 className={`${DISPLAY_FONT} text-xl font-bold text-[#002786] leading-snug`}>
                      <BidiText text={item.title} />
                    </h3>

                    <p className={`${TEXT_STYLES["body-6"]} text-[#334155]`}>
                      <BidiText text={item.body} />
                    </p>
                  </div>
                </article>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
