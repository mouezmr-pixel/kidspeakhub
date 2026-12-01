import { useState } from "react";
import {
  PiBookOpen,
  PiEar,
  PiMicrophoneStage,
  PiPlayCircle,
  PiSparkle,
  PiX,
} from "react-icons/pi";
import {
  DISPLAY_FONT,
  FOCUS_RING,
  MOTION,
  SHADOWS,
  TEXT_STYLES,
} from "../landing-tokens";
import { toEmbedUrl } from "../landing-utils";
import { BidiText } from "./BidiText";
import {
  DoodleSquiggle,
  DoodleStar,
  SpeechBubble,
} from "./CreativeElements";
import { Logo } from "./Logo";

interface HeroVisualProps {
  videoUrl: string | null;
  ageRange?: string;
  groupSize?: string;
}

const STAGES = [
  {
    step: "01",
    title: "الاستماع والفهم",
    detail: "تلقّي اللغة من السياق قبل الحفظ",
    Icon: PiEar,
    highlighted: false,
  },
  {
    step: "02",
    title: "التحدّث وبناء الجُمَل",
    detail: "محور الحصة منذ اليوم الأول",
    Icon: PiMicrophoneStage,
    highlighted: true,
  },
  {
    step: "03",
    title: "القراءة والكتابة",
    detail: "تثبيت المهارة بعد تشكّل النطق",
    Icon: PiBookOpen,
    highlighted: false,
  },
] as const;

const WAVE_BARS = [
  { height: 18, peak: false, hideMobile: true },
  { height: 32, peak: false, hideMobile: false },
  { height: 48, peak: true, hideMobile: false },
  { height: 28, peak: false, hideMobile: true },
  { height: 58, peak: true, hideMobile: false },
  { height: 42, peak: false, hideMobile: false },
  { height: 64, peak: true, hideMobile: false },
  { height: 36, peak: false, hideMobile: true },
  { height: 52, peak: true, hideMobile: false },
  { height: 30, peak: false, hideMobile: false },
  { height: 40, peak: false, hideMobile: true },
  { height: 22, peak: false, hideMobile: false },
];

type BubbleId = "ar" | "en" | "phrase";

export function HeroVisual({
  videoUrl,
  ageRange = "7–13 سنة",
  groupSize = "حتى 12 طفلاً",
}: HeroVisualProps) {
  const [activeBubble, setActiveBubble] = useState<BubbleId | null>(null);
  const [videoLoaded, setVideoLoaded] = useState(false);

  const toggleBubble = (id: BubbleId) => {
    setActiveBubble((prev) => (prev === id ? null : id));
  };

  if (videoUrl && videoLoaded) {
    return (
      <div className="relative rounded-[2rem] border-2 border-[#002786] bg-[#FFF4DC] p-3 sm:p-4 shadow-[6px_6px_0_#002786] space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <span className={`${TEXT_STYLES["caption-3"]} text-[#002786]`}>
            فيديو تعريفي عن المنهج
          </span>
          <button
            type="button"
            onClick={() => setVideoLoaded(false)}
            aria-label="إغلاق الفيديو"
            className={`inline-flex items-center gap-1 min-h-[44px] px-3 py-1.5 rounded-xl border-2 border-[#002786] bg-white text-[#002786] active:scale-95 ${TEXT_STYLES["button-xsm"]} ${MOTION.hover} ${FOCUS_RING}`}
          >
            <PiX className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>إغلاق</span>
          </button>
        </div>
        <div className="rounded-2xl border-2 border-[#002786]/15 bg-white overflow-hidden aspect-video">
          <iframe
            src={toEmbedUrl(videoUrl)}
            title="فيديو تعريفي عن منهج كيدسبيك"
            loading="lazy"
            className="w-full h-full border-0"
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      </div>
    );
  }

  return (
    <div className="relative pt-3 pb-2 px-0.5 sm:px-2">
      {/* Soft warm organic backdrop shape */}
      <div
        aria-hidden="true"
        className="absolute inset-2 rounded-[2.75rem] bg-[radial-gradient(circle_at_30%_25%,#FDE68A_0%,#FFF3D6_55%,#FFFBF2_100%)] -rotate-2 pointer-events-none"
      />

      {/* Hand-drawn doodle star & squiggle accents */}
      <DoodleStar className="hidden sm:block absolute -top-2 -start-2 w-9 h-9 text-[#B85000]" />
      <DoodleSquiggle className="hidden sm:block absolute -bottom-2 end-6 w-20 h-5 text-[#002786]/35" />

      <div className="relative space-y-3.5">
        {/* Tappable bilingual speech bubbles row ("Sound becomes shape" — touch + keyboard + hover) */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={() => toggleBubble("ar")}
            aria-pressed={activeBubble === "ar"}
            className={`min-h-[44px] text-start rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#002786] focus-visible:ring-offset-2 active:scale-95 transition-transform duration-200 motion-reduce:transform-none ${
              activeBubble === "ar" ? "scale-[1.04]" : ""
            }`}
          >
            <SpeechBubble
              variant={activeBubble === "ar" ? "orange" : "white"}
              tailSide="start"
              tilt={activeBubble === "ar" ? "none" : "left"}
              className="ks-float-a inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[44px]"
            >
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  activeBubble === "ar" ? "bg-[#002786]" : "bg-[#FFB500]"
                }`}
                aria-hidden="true"
              />
              <span className={`${DISPLAY_FONT} text-base font-bold text-[#002786]`}>
                {activeBubble === "ar" ? "أهلاً بالمتحدّث!" : "مرحباً!"}
              </span>
            </SpeechBubble>
          </button>

          <button
            type="button"
            onClick={() => toggleBubble("en")}
            aria-pressed={activeBubble === "en"}
            className={`min-h-[44px] text-start rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#002786] focus-visible:ring-offset-2 active:scale-95 transition-transform duration-200 motion-reduce:transform-none ${
              activeBubble === "en" ? "scale-[1.04]" : ""
            }`}
          >
            <SpeechBubble
              variant={activeBubble === "en" ? "navy" : "orange"}
              tailSide="end"
              tilt={activeBubble === "en" ? "none" : "right"}
              className="ks-float-b inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[44px]"
            >
              <span
                dir="ltr"
                lang="en"
                className={`${DISPLAY_FONT} text-base font-bold ${
                  activeBubble === "en" ? "text-[#FFB500]" : "text-[#002786]"
                }`}
              >
                {activeBubble === "en" ? "Hi there!" : "Hello!"}
              </span>
            </SpeechBubble>
          </button>

          <button
            type="button"
            onClick={() => toggleBubble("phrase")}
            aria-pressed={activeBubble === "phrase"}
            className={`hidden sm:inline-flex min-h-[44px] text-start rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#002786] focus-visible:ring-offset-2 active:scale-95 transition-transform duration-200 motion-reduce:transform-none ${
              activeBubble === "phrase" ? "scale-[1.04]" : ""
            }`}
          >
            <SpeechBubble
              variant={activeBubble === "phrase" ? "orange" : "navy"}
              tailSide="none"
              tilt={activeBubble === "phrase" ? "none" : "slightLeft"}
              className="ks-float-a inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px]"
            >
              <PiSparkle
                className={`w-4 h-4 shrink-0 ${
                  activeBubble === "phrase" ? "text-[#002786]" : "text-[#FFB500]"
                }`}
                aria-hidden="true"
              />
              <span
                dir="ltr"
                lang="en"
                className={`${DISPLAY_FONT} text-sm font-bold ${
                  activeBubble === "phrase" ? "text-[#002786]" : "text-[#FFFBF2]"
                }`}
              >
                {activeBubble === "phrase" ? "Yes, I can!" : "I can speak!"}
              </span>
            </SpeechBubble>
          </button>
        </div>

        {/* Central Deep-Navy Sound-Wave Studio Frame */}
        <div
          className={`relative rounded-[2rem] border-2 border-[#002786] bg-[#002786] p-4 sm:p-5 text-white ${SHADOWS.stickerOrangeLg} overflow-hidden`}
        >
          {/* Concentric acoustic ripple rings */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 240"
            className="hidden sm:block absolute -top-16 -end-16 w-56 h-56 text-[#FFB500]/15 pointer-events-none"
            fill="none"
          >
            <circle cx="120" cy="120" r="46" stroke="currentColor" strokeWidth="2" />
            <circle cx="120" cy="120" r="76" stroke="currentColor" strokeWidth="2" strokeDasharray="6 6" />
            <circle cx="120" cy="120" r="106" stroke="currentColor" strokeWidth="1.5" />
          </svg>

          <div className="relative flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <Logo variant="mark-only" size="sm" alt="kidSpeak" />
              <div className="min-w-0">
                <p className={`${DISPLAY_FONT} text-lg font-bold text-[#FFFBF2]`}>
                  الصوت يصنع اللغة
                </p>
                <p dir="ltr" lang="en" className={`${TEXT_STYLES["caption-4"]} text-[#FDE68A]`}>
                  Speaking First Method
                </p>
              </div>
            </div>

            {/* Animated SVG acoustic soundwave (compact bar count on small screens) */}
            <svg
              viewBox="0 0 190 72"
              className="w-28 sm:w-44 h-12 sm:h-14 shrink-0 overflow-visible"
              aria-hidden="true"
            >
              {WAVE_BARS.map(({ height, peak, hideMobile }, idx) => {
                const x = idx * 15 + 4;
                const y = (72 - height) / 2;
                return (
                  <rect
                    key={idx}
                    x={x}
                    y={y}
                    width="8"
                    height={height}
                    rx="4"
                    fill={peak ? "#FFB500" : "#FFFBF2"}
                    opacity={peak ? 1 : 0.45}
                    className={`ks-wave-bar ${hideMobile ? "hidden sm:block" : ""}`}
                    style={{
                      transformBox: "fill-box",
                      transformOrigin: "center",
                      animationDelay: `${idx * 90}ms`,
                    }}
                  />
                );
              })}
            </svg>
          </div>

          {/* 3 organic Speaking First stages */}
          <div className="relative space-y-2.5">
            {STAGES.map(({ step, title, detail, Icon, highlighted }) => (
              <div
                key={step}
                className={`rounded-2xl p-3 flex items-center justify-between gap-3 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transform-none ${
                  highlighted
                    ? "bg-[#FFB500] text-[#002786] border-2 border-[#FFFBF2] shadow-[0_3px_0_rgba(0,0,0,0.2)]"
                    : "bg-white/10 text-white border border-white/15"
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      highlighted
                        ? "bg-[#002786] text-[#FFB500]"
                        : "bg-[#FFFBF2]/15 text-[#FDE68A]"
                    }`}
                  >
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <p
                      className={`${DISPLAY_FONT} text-base font-bold ${
                        highlighted ? "text-[#002786]" : "text-white"
                      }`}
                    >
                      {title}
                    </p>
                    <p
                      className={`${TEXT_STYLES["caption-5"]} ${
                        highlighted ? "text-[#002786]/90 font-semibold" : "text-white/85"
                      }`}
                    >
                      {detail}
                    </p>
                  </div>
                </div>
                <span
                  dir="ltr"
                  lang="en"
                  className={`${DISPLAY_FONT} text-sm font-bold px-2.5 py-1 rounded-xl shrink-0 ${
                    highlighted
                      ? "bg-[#002786] text-[#FFB500]"
                      : "bg-white/10 text-[#FDE68A]"
                  }`}
                >
                  {step}
                </span>
              </div>
            ))}
          </div>

          {videoUrl && (
            <button
              type="button"
              onClick={() => setVideoLoaded(true)}
              className={`mt-3 w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-[#FFFBF2]/30 bg-white/10 hover:bg-white/20 active:scale-[0.98] px-4 py-2.5 text-white ${TEXT_STYLES["button-sm"]} ${MOTION.hover} ${FOCUS_RING} focus-visible:ring-[#FFB500] focus-visible:ring-offset-[#002786]`}
            >
              <PiPlayCircle className="w-5 h-5 text-[#FFB500] shrink-0" aria-hidden="true" />
              <span>شاهد الفيديو التعريفي</span>
            </button>
          )}
        </div>

        {/* Bottom rotated sticker cards with confirmed program facts */}
        <div className="grid grid-cols-2 gap-3 pt-1">
          <div
            className={`rounded-2xl border-2 border-[#002786] bg-white px-3.5 py-2.5 ${SHADOWS.stickerNavy} -rotate-1 hover:rotate-0 transition-transform duration-300 motion-reduce:transform-none`}
          >
            <p className={`${TEXT_STYLES["caption-5"]} text-[#475569]`}>
              الفئة العمرية
            </p>
            <p className={`${DISPLAY_FONT} text-base font-bold text-[#002786]`}>
              <BidiText text={ageRange} />
            </p>
          </div>
          <div
            className={`rounded-2xl border-2 border-[#002786] bg-[#FEF3C7] px-3.5 py-2.5 ${SHADOWS.stickerNavy} rotate-1 hover:rotate-0 transition-transform duration-300 motion-reduce:transform-none`}
          >
            <p className={`${TEXT_STYLES["caption-5"]} text-[#475569]`}>
              حجم الفوج
            </p>
            <p className={`${DISPLAY_FONT} text-base font-bold text-[#002786]`}>
              <BidiText text={groupSize} />
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
