export type LogoVariant = "full-color" | "light" | "mark-only";
export type LogoSize = "sm" | "md" | "lg" | "xl";

interface LogoProps {
  variant?: LogoVariant;
  size?: LogoSize;
  /**
   * When using `mark-only` on light/cream backgrounds, `framed` places the golden mark
   * inside a deep-navy rounded tile with clear space so contrast and legibility stay crisp.
   */
  framed?: boolean;
  alt?: string;
  className?: string;
}

const WORDMARK_SIZE_CLASSES: Record<LogoSize, string> = {
  sm: "h-7 min-h-[28px] w-auto min-w-[92px]",
  md: "h-9 min-h-[36px] w-auto min-w-[118px]",
  lg: "h-12 min-h-[48px] w-auto min-w-[156px]",
  xl: "h-14 min-h-[56px] w-auto min-w-[182px]",
};

const MARK_SIZE_CLASSES: Record<LogoSize, string> = {
  sm: "h-7 w-7 min-h-[28px] min-w-[28px]",
  md: "h-8 w-8 min-h-[32px] min-w-[32px]",
  lg: "h-11 w-11 min-h-[44px] min-w-[44px]",
  xl: "h-14 w-14 min-h-[56px] min-w-[56px]",
};

const FRAMED_WRAPPER_CLASSES: Record<LogoSize, string> = {
  sm: "p-1.5 rounded-xl bg-[#002786]",
  md: "p-2 rounded-xl bg-[#002786]",
  lg: "p-2.5 rounded-2xl bg-[#002786]",
  xl: "p-3 rounded-2xl bg-[#002786]",
};

const LOGO_ASSETS: Record<
  LogoVariant,
  { src: string; width: number; height: number }
> = {
  "full-color": {
    src: "/brand/logo-color.svg",
    width: 2088,
    height: 641,
  },
  light: {
    src: "/brand/logo-light.svg",
    width: 2088,
    height: 641,
  },
  "mark-only": {
    src: "/brand/logo-mark.svg",
    width: 2080,
    height: 2080,
  },
};

export function Logo({
  variant = "full-color",
  size = "md",
  framed = false,
  alt = "kidSpeak",
  className = "",
}: LogoProps) {
  const asset = LOGO_ASSETS[variant];
  const isMark = variant === "mark-only";
  const imgSizeClass = isMark
    ? MARK_SIZE_CLASSES[size]
    : WORDMARK_SIZE_CLASSES[size];

  const clearSpaceClass =
    isMark && framed
      ? FRAMED_WRAPPER_CLASSES[size]
      : "p-1";

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 select-none ${clearSpaceClass} ${className}`}
    >
      <img
        src={asset.src}
        alt={alt}
        width={asset.width}
        height={asset.height}
        draggable={false}
        className={`${imgSizeClass} max-w-none object-contain block`}
      />
    </span>
  );
}
