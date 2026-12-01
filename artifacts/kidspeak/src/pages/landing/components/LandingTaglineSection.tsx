import { useEffect, useMemo, useRef, useState } from "react";
import { PiWaveform } from "react-icons/pi";
import {
  ANIMATION_TIMINGS,
  DISPLAY_FONT,
  TEXT_STYLES,
} from "../landing-tokens";
import { computeTaglineLitCount, splitTaglineLines } from "../landing-utils";
import { DoodleSquiggle, DoodleStar, StickerBadge } from "./CreativeElements";

export const TAGLINE_LINES = [
  "حين يصبحُ الصوتُ بدايةَ التعلّم،",
  "يتحوّل الخجلُ إلى كلماتٍ حيّةٍ وجُمَلٍ واثقة.",
] as const;

export function LandingTaglineSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const lines = useMemo(() => splitTaglineLines(TAGLINE_LINES), []);
  const totalWords = useMemo(
    () => lines.reduce((sum, line) => sum + line.length, 0),
    [lines],
  );

  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return Boolean(
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
    );
  });

  const [litCount, setLitCount] = useState<number>(() =>
    reducedMotion ? totalWords : 0,
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    const mediaQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const handleMotionChange = () => {
      const nextReduced = Boolean(mediaQuery?.matches);
      setReducedMotion(nextReduced);
      if (nextReduced) {
        setLitCount(totalWords);
      }
    };

    mediaQuery?.addEventListener?.("change", handleMotionChange);

    let rafId: number | null = null;

    const measure = () => {
      rafId = null;
      const node = sectionRef.current;
      if (!node) return;

      const isReduced = Boolean(
        window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches,
      );
      const rect = node.getBoundingClientRect();
      const nextLit = computeTaglineLitCount(
        rect.top,
        rect.height,
        window.innerHeight,
        totalWords,
        isReduced,
      );
      setLitCount((prev) => (prev === nextLit ? prev : nextLit));
    };

    const scheduleMeasure = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener("scroll", scheduleMeasure, { passive: true });
    window.addEventListener("resize", scheduleMeasure, { passive: true });

    return () => {
      mediaQuery?.removeEventListener?.("change", handleMotionChange);
      window.removeEventListener("scroll", scheduleMeasure);
      window.removeEventListener("resize", scheduleMeasure);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [totalWords]);

  return (
    <section
      ref={sectionRef}
      id="tagline"
      aria-labelledby="tagline-heading"
      className="relative scroll-mt-24 sm:scroll-mt-28 bg-[#FFFBF2] py-20 sm:py-28 px-4 sm:px-6 overflow-x-clip"
    >
      {/* Subtle warm spotlight behind statement */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_50%,rgba(255,181,0,0.13),transparent_60%)] pointer-events-none"
      />

      <div className="relative max-w-4xl mx-auto text-center flex flex-col items-center gap-7 sm:gap-9">
        <DoodleStar className="hidden sm:block absolute -top-4 start-2 w-8 h-8 text-[#B85000]" />
        <DoodleStar className="hidden sm:block absolute bottom-2 end-2 w-7 h-7 text-[#002786]/35" />

        <StickerBadge
          tone="creamSoft"
          tilt="right"
          icon={
            <PiWaveform
              className="w-4 h-4 text-[#B85000] shrink-0"
              aria-hidden="true"
            />
          }
        >
          جوهر الطريقة في كيدسبيك
        </StickerBadge>

        <h2
          id="tagline-heading"
          className={`${DISPLAY_FONT} text-3xl sm:text-4xl lg:text-5xl font-extrabold leading-[1.45] sm:leading-[1.42] lg:leading-[1.38] tracking-normal text-[#002786]`}
          style={{
            transitionTimingFunction: ANIMATION_TIMINGS.easeCurve,
          }}
        >
          {lines.map((lineTokens, lineIdx) => (
            <span key={lineIdx} className="block mb-2 last:mb-0">
              {lineTokens.map((token) => {
                const isLit = reducedMotion || token.globalIndex < litCount;
                const colorClass = token.highlight
                  ? isLit
                    ? "text-[#B85000]"
                    : "text-[#002786]"
                  : "text-[#002786]";

                return (
                  <span
                    key={token.globalIndex}
                    data-tagline-word="true"
                    data-lit={isLit ? "true" : "false"}
                    className={`inline-block ms-[0.26em] first:ms-0 transition-[opacity,color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${colorClass} ${
                      isLit ? "opacity-100" : "opacity-30"
                    }`}
                  >
                    {token.word}
                  </span>
                );
              })}
            </span>
          ))}
        </h2>

        <div className="flex flex-col items-center gap-3">
          <DoodleSquiggle className="w-24 h-5 text-[#B85000]/65" />
          <p className={`${TEXT_STYLES["caption-1"]} text-[#475569] max-w-xl`}>
            من الصوت الحيّ إلى الثقة الكاملة في النطق — خطوةً بعد خطوة
          </p>
        </div>
      </div>
    </section>
  );
}
