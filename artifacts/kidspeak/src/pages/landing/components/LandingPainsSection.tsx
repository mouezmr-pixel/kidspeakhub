import {
  PiArrowLeft,
  PiChatCircleDots,
  PiCheckCircle,
  PiWaveform,
} from "react-icons/pi";
import type { LandingSettings } from "@/types/landing-settings";
import {
  ANIMATION_TIMINGS,
  DISPLAY_FONT,
  FOCUS_RING,
  MOTION,
  SHADOWS,
  TEXT_STYLES,
} from "../landing-tokens";
import { BidiText } from "./BidiText";
import {
  DoodleSquiggle,
  DoodleStar,
  SectionHeading,
  SpeechBubble,
  useScrollReveal,
} from "./CreativeElements";

interface LandingPainsSectionProps {
  pains: LandingSettings["pains"];
  primaryCtaText: string;
  onPrimaryCta: () => void;
}

const RESOLUTION_CUES = [
  "الحل: نبدأ بالتحدّث الفعلي من الحصة الأولى",
  "الحل: ممارسة تفاعلية تُنمّي الجرأة تدريجياً",
  "الحل: اكتساب طبيعي يناسب الأعمار 7–13 سنة",
] as const;

export function LandingPainsSection({
  pains,
  primaryCtaText,
  onPrimaryCta,
}: LandingPainsSectionProps) {
  const { ref, revealed } = useScrollReveal(0.12);

  if (!pains.items || pains.items.length === 0) return null;

  return (
    <section
      id="pains"
      aria-labelledby="pains-heading"
      className="relative bg-[#FFF6E5] border-y-2 border-[#002786]/10 py-16 sm:py-24 px-4 sm:px-6 overflow-x-clip"
    >
      {/* Subtle warm radial glow */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_15%_20%,rgba(255,181,0,0.16),transparent_50%),radial-gradient(ellipse_at_85%_80%,rgba(0,39,134,0.05),transparent_50%)] pointer-events-none"
      />

      <div ref={ref} className="relative max-w-6xl mx-auto">
        <SectionHeading
          titleId="pains-heading"
          badge="من التردّد إلى الانطلاق"
          badgeIcon={
            <PiChatCircleDots
              className="w-4 h-4 text-[#B85000] shrink-0"
              aria-hidden="true"
            />
          }
          title={pains.title}
          subtitle="مخاوف يشاركها الأولياء معنا يومياً — وكيف تتحوّل داخل حصص كيدسبيك إلى تحدّث فعلي"
        />

        {/* Parents' worries as interactive speech bubbles that resolve into Speaking First */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 sm:gap-7 items-stretch">
          {pains.items.map((item, idx) => {
            const tilt =
              idx % 3 === 0 ? "slightLeft" : idx % 3 === 1 ? "none" : "right";
            const resolutionText =
              RESOLUTION_CUES[idx] ??
              "الحل: ننتقل بالطفل من الاستماع إلى التحدّث بثقة";

            return (
              <div
                key={idx}
                style={{
                  transitionDelay: revealed
                    ? `${idx * ANIMATION_TIMINGS.revealStaggerMs}ms`
                    : "0ms",
                }}
                className={`flex flex-col ${MOTION.layout} ${
                  revealed
                    ? "opacity-100 translate-y-0"
                    : "opacity-0 translate-y-6"
                }`}
              >
                <SpeechBubble
                  variant="white"
                  tailSide="start"
                  tilt={tilt}
                  className="h-full p-5 sm:p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        dir="ltr"
                        lang="en"
                        className={`${DISPLAY_FONT} text-xs font-bold px-2.5 py-1 rounded-lg bg-[#FEF3C7] border border-[#002786] text-[#002786]`}
                      >
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B85000]">
                        <PiWaveform className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>قلق شائع</span>
                      </span>
                    </div>

                    <h3 className={`${DISPLAY_FONT} text-xl font-bold text-[#002786] leading-snug`}>
                      <BidiText text={item.title} />
                    </h3>

                    <p className={`${TEXT_STYLES["body-6"]} text-[#334155]`}>
                      <BidiText text={item.body} />
                    </p>
                  </div>

                  {/* Resolution cue inside each speech bubble */}
                  <div className="rounded-xl border border-[#FFB500] bg-[#FFFBF2] px-3 py-2.5 flex items-start gap-2">
                    <PiCheckCircle
                      className="w-4 h-4 text-[#B85000] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span className={`${TEXT_STYLES["caption-3"]} text-[#002786] leading-relaxed`}>
                      <BidiText text={resolutionText} />
                    </span>
                  </div>
                </SpeechBubble>
              </div>
            );
          })}
        </div>

        {/* Resolving solution bridge banner */}
        <div
          style={{
            transitionDelay: revealed
              ? `${Math.min(pains.items.length * ANIMATION_TIMINGS.revealStaggerMs, 360)}ms`
              : "0ms",
          }}
          className={`relative mt-12 rounded-[2rem] border-2 border-[#002786] bg-[#002786] text-[#FFFBF2] p-6 sm:p-8 ${SHADOWS.stickerOrangeLg} flex flex-col md:flex-row items-start md:items-center justify-between gap-6 ${MOTION.layout} ${
            revealed ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6"
          }`}
        >
          <DoodleStar className="hidden sm:block absolute -top-4 -end-3 w-9 h-9 text-[#B85000]" />

          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-[#FDE68A]">
              <PiWaveform className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className={TEXT_STYLES["caption-3"]}>
                هنا يبدأ الحل في كيدسبيك
              </span>
            </div>
            <p className={`${DISPLAY_FONT} text-xl sm:text-2xl font-bold text-white leading-snug`}>
              نحوّل الصمت والحفظ إلى جُمَلٍ منطوقة منذ الحصة الأولى
            </p>
            <DoodleSquiggle className="w-20 h-4 text-[#FFB500]/70" />
          </div>

          <button
            type="button"
            onClick={onPrimaryCta}
            className={`inline-flex items-center justify-center gap-2.5 min-h-[48px] px-5 py-3 rounded-2xl bg-[#FFB500] hover:bg-[#FFC42E] active:bg-[#FFC42E] text-[#002786] border-2 border-[#FFFBF2] ${SHADOWS.ctaSm} hover:-translate-y-0.5 active:translate-y-[2px] shrink-0 ${TEXT_STYLES["button-md"]} ${MOTION.hover} ${FOCUS_RING}`}
          >
            <span>{primaryCtaText}</span>
            <PiArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}
