import { useState } from "react";
import { PiCaretDown, PiQuestion, PiWaveform } from "react-icons/pi";
import type { LandingSettings } from "@/types/landing-settings";
import {
  ANIMATION_TIMINGS,
  DISPLAY_FONT,
  FOCUS_RING,
  MOTION,
  SHADOWS,
  TEXT_STYLES,
} from "../landing-tokens";
import {
  buildFaqItems,
  type PublicLevelLike,
  type PublicSchoolContactLike,
} from "../landing-utils";
import { BidiText } from "./BidiText";
import {
  DoodleSquiggle,
  DoodleStar,
  SectionHeading,
  useScrollReveal,
} from "./CreativeElements";

interface LandingFaqSectionProps {
  cms: LandingSettings;
  levels: PublicLevelLike[];
  school?: PublicSchoolContactLike | null;
  hasRemoteCms?: boolean;
}

export function LandingFaqSection({
  cms,
  levels,
  school,
  hasRemoteCms = false,
}: LandingFaqSectionProps) {
  const { ref, revealed } = useScrollReveal(0.1);
  const items = buildFaqItems({
    cms,
    levels,
    school,
    hasRemoteCms,
    isProd: import.meta.env.PROD,
  });
  const [openId, setOpenId] = useState<string | null>(null);

  if (items.length === 0) return null;

  const toggleItem = (id: string) => {
    setOpenId((prev) => (prev === id ? null : id));
  };

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="relative scroll-mt-24 sm:scroll-mt-28 bg-[#FFFBF2] py-14 sm:py-20 px-4 sm:px-6 overflow-x-clip"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_15%_20%,rgba(255,181,0,0.12),transparent_48%),radial-gradient(ellipse_at_85%_80%,rgba(0,39,134,0.05),transparent_48%)] pointer-events-none"
      />

      <div ref={ref} className="relative max-w-4xl mx-auto">
        <div className="relative">
          <DoodleStar className="hidden sm:block absolute -top-2 start-4 w-8 h-8 text-[#B85000]" />
          <SectionHeading
            titleId="faq-heading"
            badge="إجابات تهمّ أولياء الأمور"
            badgeIcon={
              <PiQuestion
                className="w-4 h-4 text-[#B85000] shrink-0"
                aria-hidden="true"
              />
            }
            title="أسئلة شائعة قبل التسجيل"
            subtitle="إجابات واضحة على أكثر الأسئلة التي يطرحها الأولياء حول منهج Speaking First والتسجيل"
          />
        </div>

        <div className="space-y-4">
          {items.map((item, idx) => {
            const isOpen = openId === item.id;
            const triggerId = `faq-trigger-${item.id}`;
            const panelId = `faq-panel-${item.id}`;

            return (
              <div
                key={item.id}
                style={{
                  transitionDelay: revealed
                    ? `${Math.min(idx * ANIMATION_TIMINGS.revealStaggerMs, 360)}ms`
                    : "0ms",
                }}
                className={`${MOTION.layout} ${
                  revealed
                    ? "opacity-100 translate-y-0"
                    : "opacity-0 translate-y-5"
                }`}
              >
                <article
                  className={`rounded-3xl border-2 border-[#002786] overflow-hidden ${MOTION.hover} ${
                    isOpen
                      ? `bg-[#FFF6E5] ${SHADOWS.stickerOrange}`
                      : `bg-white ${SHADOWS.stickerNavy}`
                  }`}
                >
                  <h3>
                    <button
                      id={triggerId}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => toggleItem(item.id)}
                      className={`w-full min-h-[56px] px-4 sm:px-6 py-4 flex items-center justify-between gap-3 text-start active:scale-[0.99] ${MOTION.hover} ${FOCUS_RING}`}
                    >
                      <span className="flex items-center gap-3 min-w-0">
                        <span
                          dir="ltr"
                          lang="en"
                          className={`${DISPLAY_FONT} w-8 h-8 rounded-xl border-2 border-[#002786] text-xs font-extrabold inline-flex items-center justify-center shrink-0 ${
                            isOpen
                              ? "bg-[#FFB500] text-[#002786]"
                              : "bg-[#FEF3C7] text-[#002786]"
                          }`}
                        >
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span
                          className={`${DISPLAY_FONT} text-base sm:text-lg font-bold text-[#002786] leading-snug`}
                        >
                          {item.question}
                        </span>
                      </span>

                      <span
                        aria-hidden="true"
                        className={`w-9 h-9 rounded-xl border border-[#002786]/25 flex items-center justify-center shrink-0 transition-transform duration-300 motion-reduce:transition-none ${
                          isOpen
                            ? "bg-[#002786] text-[#FFB500] rotate-180"
                            : "bg-[#FFFBF2] text-[#002786] rotate-0"
                        }`}
                      >
                        <PiCaretDown className="w-5 h-5" />
                      </span>
                    </button>
                  </h3>

                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={triggerId}
                    hidden={!isOpen}
                    className="px-4 sm:px-6 pb-5 pt-1"
                  >
                    <div className="rounded-2xl border border-[#002786]/15 bg-white px-4 py-3.5 flex items-start gap-2.5">
                      <PiWaveform
                        className="w-5 h-5 text-[#B85000] shrink-0 mt-1"
                        aria-hidden="true"
                      />
                      <p className={`${TEXT_STYLES["body-5"]} text-[#334155]`}>
                        <BidiText text={item.answer} />
                      </p>
                    </div>
                  </div>
                </article>
              </div>
            );
          })}
        </div>

        <div className="flex justify-center pt-8">
          <DoodleSquiggle className="w-24 h-5 text-[#002786]/30" />
        </div>
      </div>
    </section>
  );
}
