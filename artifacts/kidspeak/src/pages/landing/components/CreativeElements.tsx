import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  DISPLAY_FONT,
  MOTION,
  RADII,
  SHADOWS,
  TEXT_STYLES,
} from "../landing-tokens";

/**
 * Tracks whether a section/container has entered the viewport via IntersectionObserver.
 * Respects `prefers-reduced-motion: reduce` by resolving immediately without hiding content.
 */
export function useScrollReveal(threshold = 0.14) {
  const ref = useRef<HTMLDivElement>(null);
  const [revealed, setRevealed] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    return (
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ||
      typeof IntersectionObserver === "undefined"
    );
  });

  useEffect(() => {
    if (revealed) return;
    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold, rootMargin: "0px 0px -48px 0px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [revealed, threshold]);

  return { ref, revealed };
}

interface StickerBadgeProps {
  children: ReactNode;
  icon?: ReactNode;
  tone?: "white" | "creamSoft" | "orange";
  tilt?: "left" | "right" | "none";
  className?: string;
}

export function StickerBadge({
  children,
  icon,
  tone = "white",
  tilt = "left",
  className = "",
}: StickerBadgeProps) {
  const toneClasses =
    tone === "creamSoft"
      ? `bg-[#FEF3C7] border-[#002786]/80 ${SHADOWS.stickerNavySm}`
      : tone === "orange"
        ? `bg-[#FFB500] border-[#002786] ${SHADOWS.stickerNavy}`
        : `bg-white border-[#002786] ${SHADOWS.stickerOrange}`;

  const tiltClass =
    tilt === "left" ? "-rotate-1" : tilt === "right" ? "rotate-1" : "";

  return (
    <div
      className={`inline-flex items-center gap-2 px-3.5 py-1.5 ${RADII.pill} border-2 ${toneClasses} ${tiltClass} ${className}`}
    >
      {icon}
      <span className={`${TEXT_STYLES["caption-3"]} text-[#002786]`}>
        {children}
      </span>
    </div>
  );
}

interface SpeechBubbleProps {
  children: ReactNode;
  variant?: "white" | "orange" | "navy" | "cream";
  tailSide?: "start" | "end" | "none";
  tilt?: "left" | "right" | "slightLeft" | "none";
  interactive?: boolean;
  className?: string;
}

export function SpeechBubble({
  children,
  variant = "white",
  tailSide = "start",
  tilt = "none",
  interactive = true,
  className = "",
}: SpeechBubbleProps) {
  const bgMap = {
    white: `bg-white text-[#002786] border-[#002786] ${SHADOWS.stickerNavy}`,
    cream: `bg-[#FFFBF2] text-[#002786] border-[#002786] ${SHADOWS.stickerNavy}`,
    orange: `bg-[#FFB500] text-[#002786] border-[#002786] ${SHADOWS.stickerNavy}`,
    navy: `bg-[#002786] text-[#FFFBF2] border-[#002786] ${SHADOWS.stickerOrange}`,
  };

  const tailFillMap = {
    white: "bg-white border-[#002786]",
    cream: "bg-[#FFFBF2] border-[#002786]",
    orange: "bg-[#FFB500] border-[#002786]",
    navy: "bg-[#002786] border-[#002786]",
  };

  const tiltClass =
    tilt === "left"
      ? "-rotate-2"
      : tilt === "right"
        ? "rotate-2"
        : tilt === "slightLeft"
          ? "-rotate-1"
          : "";

  const hoverClass = interactive
    ? `${MOTION.hover} hover:rotate-0 hover:scale-[1.03] hover:-translate-y-1 motion-reduce:transform-none`
    : "";

  return (
    <div
      className={`relative ${RADII.bubble} border-2 ${bgMap[variant]} ${tiltClass} ${hoverClass} ${className}`}
    >
      {children}
      {tailSide !== "none" && (
        <span
          aria-hidden="true"
          className={`absolute -bottom-2 ${
            tailSide === "start" ? "start-6" : "end-6"
          } w-3.5 h-3.5 border-b-2 border-r-2 rotate-45 ${tailFillMap[variant]}`}
        />
      )}
    </div>
  );
}

export function DoodleStar({ className = "w-8 h-8 text-[#B85000]" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 48"
      className={`pointer-events-none ${className}`}
      fill="none"
    >
      <path
        d="M24 6L27.5 18.5L40 22L27.5 25.5L24 38L20.5 25.5L8 22L20.5 18.5L24 6Z"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinejoin="round"
        fill="#FDE68A"
      />
    </svg>
  );
}

export function DoodleSquiggle({ className = "w-20 h-5 text-[#002786]/35" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 96 24"
      className={`pointer-events-none ${className}`}
      fill="none"
    >
      <path
        d="M4 14C14 4 24 20 34 10C44 2 54 18 64 10C74 4 82 16 92 8"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function DoodleArrow({ className = "w-16 h-8 text-[#002786]/40" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 72 34"
      className={`pointer-events-none ${className}`}
      fill="none"
    >
      <path
        d="M68 8C48 3 28 10 10 23M10 23L19 25M10 23L13 14"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function DoodleUnderline({ className = "w-full h-3.5 text-[#FFB500]" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 160 18"
      preserveAspectRatio="none"
      className={`pointer-events-none ${className}`}
      fill="none"
    >
      <path
        d="M4 12C42 4 114 4 156 11"
        stroke="currentColor"
        strokeWidth="4.5"
        strokeLinecap="round"
        className="ks-draw-underline"
      />
    </svg>
  );
}

export function SectionHeading({
  badge,
  badgeIcon,
  title,
  subtitle,
  titleId,
}: {
  badge: string;
  badgeIcon?: ReactNode;
  title: string;
  subtitle?: ReactNode;
  titleId: string;
}) {
  return (
    <div className="text-center max-w-2xl mx-auto mb-10 sm:mb-12 flex flex-col items-center gap-4">
      <StickerBadge icon={badgeIcon} tone="white" tilt="left">
        {badge}
      </StickerBadge>
      <h2
        id={titleId}
        className={`${TEXT_STYLES["heading-2"]} text-[#002786]`}
      >
        {title}
      </h2>
      {subtitle && (
        <p className={`${TEXT_STYLES["title-2"]} text-[#334155]`}>
          {subtitle}
        </p>
      )}
    </div>
  );
}

export { DISPLAY_FONT };
