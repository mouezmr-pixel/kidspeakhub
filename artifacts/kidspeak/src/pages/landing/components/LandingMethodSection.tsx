import type { ComponentType } from "react";
import {
  PiBookOpen,
  PiEar,
  PiMicrophoneStage,
  PiWaveform,
} from "react-icons/pi";
import type { LandingSettings } from "@/types/landing-settings";
import {
  ANIMATION_TIMINGS,
  DISPLAY_FONT,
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
  StickerBadge,
  useScrollReveal,
} from "./CreativeElements";

interface LandingMethodSectionProps {
  method: LandingSettings["method"];
}

interface MethodStep {
  number: string;
  title: string;
  description: string;
  tag: string;
  variant: "white" | "orange";
  tilt: "slightLeft" | "none" | "right";
  offsetClass: string;
  Icon: ComponentType<{ className?: string }>;
}

const METHOD_STEPS: readonly MethodStep[] = [
  {
    number: "01",
    title: "الاستماع والفهم",
    description:
      "يستقبل الطفل الإنجليزية عبر الأصوات والمواقف الحيّة، فيفهم المعنى مباشرةً من السياق قبل التلقين.",
    tag: "البداية السمعية",
    variant: "white",
    tilt: "slightLeft",
    offsetClass: "md:mt-0",
    Icon: PiEar,
  },
  {
    number: "02",
    title: "التحدّث وبناء الجُمَل",
    description:
      "ينتقل من الكلمات المفردة إلى صياغة جُمَل واضحة ينطقها بتفاعل مباشر داخل الحصة.",
    tag: "قلب المنهج",
    variant: "orange",
    tilt: "none",
    offsetClass: "md:-mt-4",
    Icon: PiMicrophoneStage,
  },
  {
    number: "03",
    title: "القراءة والكتابة",
    description:
      "بعد أن يترسّخ النطق والفهم، تأتي القراءة والكتابة بسلاسة لربط الصوت بالشكل المكتوب.",
    tag: "الترسيخ اللغوي",
    variant: "white",
    tilt: "right",
    offsetClass: "md:mt-2",
    Icon: PiBookOpen,
  },
];

export function LandingMethodSection({ method }: LandingMethodSectionProps) {
  const { ref, revealed } = useScrollReveal(0.12);

  return (
    <section
      id="method"
      aria-labelledby="method-heading"
      className="relative scroll-mt-24 sm:scroll-mt-28 bg-[#FFF6E5] border-y-2 border-[#002786]/10 py-16 sm:py-24 px-4 sm:px-6 overflow-x-clip"
    >
      {/* Subtle warm radial glow */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_85%_18%,rgba(255,181,0,0.16),transparent_48%),radial-gradient(ellipse_at_12%_82%,rgba(0,39,134,0.06),transparent_48%)] pointer-events-none"
      />

      <div ref={ref} className="relative max-w-6xl mx-auto">
        <div className="relative">
          <DoodleStar className="hidden sm:block absolute -top-2 start-4 w-8 h-8 text-[#B85000]" />
          <SectionHeading
            titleId="method-heading"
            badge="منهج Speaking First"
            badgeIcon={
              <PiWaveform
                className="w-4 h-4 text-[#B85000] shrink-0"
                aria-hidden="true"
              />
            }
            title={method.title}
            subtitle={<BidiText text={method.body} />}
          />
        </div>

        {/* 3-step winding speech-bubble road */}
        <div className="relative mt-6 sm:mt-8">
          {/* Visible desktop winding road track with 3 numbered stop markers (RTL: 01 right -> 02 center -> 03 left) */}
          <div aria-hidden="true" className="hidden md:block relative max-w-4xl mx-auto mb-5">
            <svg
              viewBox="0 0 900 76"
              fill="none"
              className="w-full h-16 overflow-visible"
            >
              <path
                d="M780 42 C 670 8, 560 8, 450 38 C 340 68, 230 68, 120 34"
                stroke="#002786"
                strokeOpacity="0.28"
                strokeWidth="4"
                strokeDasharray="10 10"
                strokeLinecap="round"
              />
              {/* Stop 01 marker (right in RTL) */}
              <g transform="translate(780, 42)">
                <circle r="18" fill="#FFFFFF" stroke="#002786" strokeWidth="3" />
                <text
                  x="0"
                  y="5"
                  textAnchor="middle"
                  fill="#002786"
                  fontSize="13"
                  fontWeight="800"
                  fontFamily="Baloo Bhaijaan 2, sans-serif"
                >
                  01
                </text>
              </g>
              {/* Intermediate sound dot 1 */}
              <circle cx="615" cy="18" r="5.5" fill="#FFB500" stroke="#002786" strokeWidth="2" />
              {/* Stop 02 marker (center focal stop) */}
              <g transform="translate(450, 38)">
                <circle r="20" fill="#FFB500" stroke="#002786" strokeWidth="3" />
                <text
                  x="0"
                  y="5"
                  textAnchor="middle"
                  fill="#002786"
                  fontSize="14"
                  fontWeight="800"
                  fontFamily="Baloo Bhaijaan 2, sans-serif"
                >
                  02
                </text>
              </g>
              {/* Intermediate sound dot 2 */}
              <circle cx="285" cy="58" r="5.5" fill="#FFB500" stroke="#002786" strokeWidth="2" />
              {/* Stop 03 marker (left in RTL) */}
              <g transform="translate(120, 34)">
                <circle r="18" fill="#FFFFFF" stroke="#002786" strokeWidth="3" />
                <text
                  x="0"
                  y="5"
                  textAnchor="middle"
                  fill="#002786"
                  fontSize="13"
                  fontWeight="800"
                  fontFamily="Baloo Bhaijaan 2, sans-serif"
                >
                  03
                </text>
              </g>
            </svg>
          </div>

          <ol className="relative grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-7 items-stretch">
            {METHOD_STEPS.map((step, idx) => {
              const Icon = step.Icon;
              const isCenterStep = step.variant === "orange";

              return (
                <li
                  key={step.number}
                  style={{
                    transitionDelay: revealed
                      ? `${idx * ANIMATION_TIMINGS.revealStaggerMs}ms`
                      : "0ms",
                  }}
                  className={`relative flex flex-col ${step.offsetClass} ${MOTION.layout} ${
                    revealed
                      ? "opacity-100 translate-y-0"
                      : "opacity-0 translate-y-6"
                  }`}
                >
                  {/* Mobile vertical dashed connector between stops */}
                  {idx < METHOD_STEPS.length - 1 && (
                    <span
                      aria-hidden="true"
                      className="md:hidden absolute -bottom-7 left-1/2 -translate-x-1/2 h-6 border-s-2 border-dashed border-[#002786]/35"
                    />
                  )}

                  <SpeechBubble
                    variant={step.variant}
                    tailSide="start"
                    tilt={step.tilt}
                    className="h-full p-6 flex flex-col justify-between gap-5"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-3">
                        <span
                          dir="ltr"
                          lang="en"
                          className={`${DISPLAY_FONT} inline-flex items-center justify-center px-3 py-1 rounded-xl border-2 border-[#002786] text-sm font-extrabold ${
                            isCenterStep
                              ? "bg-[#002786] text-[#FFB500]"
                              : "bg-[#FEF3C7] text-[#002786]"
                          }`}
                        >
                          {step.number}
                        </span>

                        <div
                          className={`w-11 h-11 rounded-2xl border-2 border-[#002786] flex items-center justify-center shrink-0 ${
                            isCenterStep
                              ? "bg-[#FFFBF2] text-[#002786]"
                              : "bg-[#FFB500] text-[#002786]"
                          }`}
                        >
                          <Icon className="w-6 h-6" aria-hidden="true" />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <span
                          className={`inline-block ${TEXT_STYLES["caption-3"]} ${
                            isCenterStep ? "text-[#002786]" : "text-[#B85000]"
                          }`}
                        >
                          {step.tag}
                        </span>
                        <h3 className={`${DISPLAY_FONT} text-2xl font-bold text-[#002786] leading-snug`}>
                          {step.title}
                        </h3>
                        <p
                          className={`${TEXT_STYLES["body-6"]} ${
                            isCenterStep ? "text-[#002786]/90" : "text-[#334155]"
                          }`}
                        >
                          {step.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#002786]/12">
                      <span className={`${TEXT_STYLES["caption-4"]} text-[#002786]/75`}>
                        المرحلة {idx + 1} من 3
                      </span>
                      <DoodleSquiggle
                        className={`w-14 h-3.5 ${
                          isCenterStep ? "text-[#002786]/45" : "text-[#B85000]/55"
                        }`}
                      />
                    </div>
                  </SpeechBubble>
                </li>
              );
            })}
          </ol>
        </div>

        {/* CMS Method Points Panel */}
        {Array.isArray(method.points) && method.points.length > 0 && (
          <div
            style={{
              transitionDelay: revealed
                ? `${Math.min(METHOD_STEPS.length * ANIMATION_TIMINGS.revealStaggerMs, 360)}ms`
                : "0ms",
            }}
            className={`relative mt-12 sm:mt-14 rounded-[2rem] border-2 border-[#002786] bg-white p-6 sm:p-8 ${SHADOWS.stickerOrangeLg} ${MOTION.layout} ${
              revealed ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6"
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-5 mb-6 border-b-2 border-[#002786]/10">
              <div className="space-y-1">
                <StickerBadge tone="orange" tilt="none">
                  داخل حصص كيدسبيك
                </StickerBadge>
                <h3 className={`${DISPLAY_FONT} text-xl sm:text-2xl font-bold text-[#002786] pt-1`}>
                  كيف يُطبَّق هذا المنهج مع طفلك أسبوعياً؟
                </h3>
              </div>
              <DoodleSquiggle className="hidden sm:block w-20 h-4 text-[#B85000]/65 shrink-0" />
            </div>

            <ul className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
              {method.points.map((point, idx) => (
                <li
                  key={idx}
                  className="rounded-2xl border-2 border-[#002786]/15 bg-[#FFFBF2] px-4 py-3.5 flex items-start gap-3"
                >
                  <span
                    dir="ltr"
                    lang="en"
                    className={`${DISPLAY_FONT} w-7 h-7 rounded-xl bg-[#002786] text-[#FFB500] text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5`}
                  >
                    {idx + 1}
                  </span>
                  <span className={`${TEXT_STYLES["body-5"]} text-[#002786] leading-relaxed`}>
                    <BidiText text={point} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
