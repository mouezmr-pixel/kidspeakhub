import { useEffect, useRef, useState } from "react";
import {
  PiArrowLeft,
  PiCalendarBlank,
  PiMedal,
  PiSparkle,
  PiUsersThree,
} from "react-icons/pi";
import type { LandingSettings } from "@/types/landing-settings";
import {
  ANIMATION_TIMINGS,
  FOCUS_RING,
  MOTION,
  SHADOWS,
  TEXT_STYLES,
} from "../landing-tokens";
import { splitHeadlineLines } from "../landing-utils";
import { BidiText } from "./BidiText";
import {
  DoodleArrow,
  DoodleUnderline,
  StickerBadge,
} from "./CreativeElements";
import { HeroVisual } from "./HeroVisual";

interface LandingHeroProps {
  badge: string;
  title: string;
  subtitle: string;
  primaryCtaText: string;
  videoUrl: string | null;
  badges?: LandingSettings["hero"]["badges"];
  visualGroupSize?: string;
  onPrimaryCta: () => void;
  onVisibilityChange?: (visible: boolean) => void;
}

const DEFAULT_HERO_BADGES: LandingSettings["hero"]["badges"] = {
  ageRange: "7–13 سنة",
  groupSize: "حتى 12 طفلاً في الفوج",
  certificate: "شهادة بعد كل مستوى",
};

export function LandingHero({
  badge,
  title,
  subtitle,
  primaryCtaText,
  videoUrl,
  badges = DEFAULT_HERO_BADGES,
  visualGroupSize,
  onPrimaryCta,
  onVisibilityChange,
}: LandingHeroProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const [offscreen, setOffscreen] = useState(false);
  const headlineLines = splitHeadlineLines(title);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        const isVisible = entry.isIntersecting;
        setOffscreen(!isVisible);
        onVisibilityChange?.(isVisible);
      },
      { threshold: 0.05 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [onVisibilityChange]);

  return (
    <section
      ref={sectionRef}
      id="hero"
      data-hero-offscreen={offscreen ? "true" : "false"}
      aria-labelledby="hero-heading"
      className="relative bg-[#FFFBF2] pt-[max(5.5rem,calc(env(safe-area-inset-top)+4.75rem))] pb-12 sm:pt-32 sm:pb-20 px-4 sm:px-6 overflow-x-clip"
    >
      {/* Subtle warm radial atmosphere on cream paper */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_85%_15%,rgba(255,181,0,0.16),transparent_50%),radial-gradient(ellipse_at_15%_75%,rgba(0,39,134,0.06),transparent_48%)] pointer-events-none"
      />

      <div className="relative max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        {/* Copy Column (RTL right side) */}
        <div className="lg:col-span-7 flex flex-col items-start gap-4 sm:gap-6 min-w-0">
          {/* Tilted sticker eyebrow */}
          <StickerBadge
            tone="white"
            tilt="left"
            icon={
              <PiSparkle
                className="w-4 h-4 text-[#B85000] shrink-0"
                aria-hidden="true"
              />
            }
          >
            <BidiText text={badge} />
          </StickerBadge>

          {/* Word-by-word spoken headline with orange highlighted key word + hand-drawn underline */}
          <h1
            id="hero-heading"
            className={`${TEXT_STYLES["heading-1"]} text-[#002786] max-w-[660px] flex flex-col gap-1.5 sm:gap-2`}
          >
            {headlineLines.map((words, lineIndex) => (
              <span key={lineIndex} className="block">
                {words.map((token, wordIdx) => (
                  <span key={`${lineIndex}-${wordIdx}`}>
                    <span
                      style={{
                        animationDelay: `${token.globalIndex * ANIMATION_TIMINGS.wordStaggerMs}ms`,
                      }}
                      className={`ks-spoken-word inline-block ${
                        token.highlight ? "relative text-[#B85000] pb-1.5" : ""
                      }`}
                    >
                      <BidiText text={token.word} />
                      {token.highlight && (
                        <DoodleUnderline className="absolute inset-x-0 -bottom-0.5 w-full h-3.5 text-[#FFB500]" />
                      )}
                    </span>
                    {wordIdx < words.length - 1 ? " " : ""}
                  </span>
                ))}
              </span>
            ))}
          </h1>

          {/* Calm, trustworthy subtitle for parents */}
          <p className={`${TEXT_STYLES["title-2"]} text-[#334155] max-w-[600px]`}>
            <BidiText text={subtitle} />
          </p>

          {/* Big warm tactile orange CTA + hand-drawn directional arrow doodle */}
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <button
              type="button"
              onClick={onPrimaryCta}
              className={`inline-flex items-center justify-center gap-3 min-h-[48px] px-6 py-3.5 rounded-2xl bg-[#FFB500] hover:bg-[#FFC42E] active:bg-[#FFC42E] text-[#002786] border-2 border-[#002786] ${SHADOWS.cta} hover:-translate-y-0.5 active:translate-y-[4px] ${TEXT_STYLES["button-lg"]} ${MOTION.hover} ${FOCUS_RING}`}
            >
              <span>{primaryCtaText}</span>
              <PiArrowLeft className="w-5 h-5 shrink-0" aria-hidden="true" />
            </button>

            <DoodleArrow className="hidden sm:block w-16 h-8 text-[#002786]/40" />
          </div>

          {/* Factual CMS-editable sticker badges (no stats, ratings, or testimonials) */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
            {badges.ageRange && (
              <StickerBadge
                tone="white"
                tilt="left"
                className="rounded-xl"
                icon={
                  <PiCalendarBlank
                    className="w-4 h-4 text-[#B85000] shrink-0"
                    aria-hidden="true"
                  />
                }
              >
                <BidiText text={badges.ageRange} />
              </StickerBadge>
            )}

            {badges.groupSize && (
              <StickerBadge
                tone="creamSoft"
                tilt="right"
                className="rounded-xl"
                icon={
                  <PiUsersThree
                    className="w-4 h-4 text-[#B85000] shrink-0"
                    aria-hidden="true"
                  />
                }
              >
                <BidiText text={badges.groupSize} />
              </StickerBadge>
            )}

            {badges.certificate && (
              <StickerBadge
                tone="white"
                tilt="left"
                className="rounded-xl"
                icon={
                  <PiMedal
                    className="w-4 h-4 text-[#B85000] shrink-0"
                    aria-hidden="true"
                  />
                }
              >
                <BidiText text={badges.certificate} />
              </StickerBadge>
            )}
          </div>
        </div>

        {/* Hero Visual Column (RTL left side) */}
        <div className="lg:col-span-5 min-w-0">
          <HeroVisual
            videoUrl={videoUrl}
            ageRange={badges.ageRange}
            groupSize={visualGroupSize ?? badges.groupSize}
          />
        </div>
      </div>
    </section>
  );
}
