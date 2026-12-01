// Shared design language tokens for Kidspeak "Speaking First" landing page:
// Warm sunlit cream canvas paired with the official Kidspeak logo palette:
// Deep royal navy (#002786), vibrant golden amber (#FFB500),
// Baloo Bhaijaan 2 for playful Arabic display headings, IBM Plex Sans Arabic for calm body copy.

export const PALETTE = {
  cream: "#FFFBF2",
  creamAlt: "#FFF6E5",
  creamSoft: "#FEF3C7",
  creamTint: "#FFF3D6",
  navy: "#002786",
  navyDeep: "#001858",
  orange: "#FFB500",
  orangeHover: "#FFC42E",
  orangeText: "#B85000",
  slate: "#334155",
  muted: "#475569",
  white: "#FFFFFF",
} as const;

export const DISPLAY_FONT = "font-['Baloo_Bhaijaan_2','IBM_Plex_Sans_Arabic',sans-serif]";
export const BODY_FONT = "font-['IBM_Plex_Sans_Arabic',sans-serif]";

export const RADII = {
  pill: "rounded-full",
  badge: "rounded-xl",
  bubble: "rounded-2xl",
  card: "rounded-3xl",
  panel: "rounded-[2rem]",
} as const;

export const SHADOWS = {
  header: "shadow-[0_8px_24px_-10px_rgba(0,39,134,0.16)]",
  stickerNavySm: "shadow-[2px_2px_0_#002786]",
  stickerNavy: "shadow-[3px_3px_0_#002786]",
  stickerNavyLg: "shadow-[5px_5px_0_#002786]",
  stickerOrange: "shadow-[3px_3px_0_#FFB500]",
  stickerOrangeLg: "shadow-[6px_6px_0_#FFB500]",
  cta: "shadow-[0_5px_0_#002786] hover:shadow-[0_6px_0_#002786] active:shadow-[0_1px_0_#002786]",
  ctaSm: "shadow-[0_3px_0_#002786] hover:shadow-[0_4px_0_#002786] active:shadow-[0_1px_0_#002786]",
} as const;

export const STICKER_ROTATIONS = [
  "-rotate-1",
  "rotate-1",
  "-rotate-1",
  "rotate-1",
] as const;

export const ANIMATION_TIMINGS = {
  wordStaggerMs: 90,
  revealStaggerMs: 110,
  underlineDelayMs: 420,
  easeCurve: "cubic-bezier(0.22,1,0.36,1)",
} as const;

export const TEXT_STYLES = {
  "heading-1":
    "font-['Baloo_Bhaijaan_2','IBM_Plex_Sans_Arabic',sans-serif] text-[1.85rem] sm:text-4xl lg:text-5xl leading-[1.35] sm:leading-[1.3] lg:leading-[1.25] font-bold not-italic text-balance",
  "heading-2":
    "font-['Baloo_Bhaijaan_2','IBM_Plex_Sans_Arabic',sans-serif] text-2xl sm:text-3xl lg:text-4xl leading-[1.4] font-bold not-italic text-balance",
  "heading-3":
    "font-['Baloo_Bhaijaan_2','IBM_Plex_Sans_Arabic',sans-serif] text-2xl sm:text-3xl leading-[1.4] font-bold not-italic text-balance",
  "heading-4":
    "font-['Baloo_Bhaijaan_2','IBM_Plex_Sans_Arabic',sans-serif] text-xl sm:text-2xl leading-[1.45] font-bold not-italic text-balance",
  "heading-5":
    "font-['Baloo_Bhaijaan_2','IBM_Plex_Sans_Arabic',sans-serif] text-lg sm:text-xl leading-snug font-bold not-italic",
  "heading-6":
    "font-['Baloo_Bhaijaan_2','IBM_Plex_Sans_Arabic',sans-serif] text-base sm:text-lg leading-snug font-bold not-italic",
  "title-1": "text-xl font-semibold not-italic leading-[1.7]",
  "title-2": "text-base sm:text-lg font-normal not-italic leading-[1.75]",
  "title-3": "text-base font-semibold not-italic leading-[1.65]",
  "title-4": "text-sm font-semibold not-italic",
  "title-5": "text-xs font-semibold not-italic",
  "body-1": "text-base font-semibold not-italic text-pretty leading-[1.75]",
  "body-2": "text-base font-normal not-italic text-pretty leading-[1.75]",
  "body-3": "text-base font-normal not-italic text-pretty leading-[1.8]",
  "body-4": "text-sm font-semibold not-italic text-pretty leading-relaxed",
  "body-5": "text-base font-normal not-italic text-pretty leading-[1.75]",
  "body-6": "text-base font-normal not-italic text-pretty leading-[1.75]",
  "button-lg": "text-base sm:text-lg font-bold not-italic",
  "button-md": "text-base font-bold not-italic",
  "button-sm": "text-sm font-semibold not-italic",
  "button-xsm": "text-xs font-semibold not-italic",
  "caption-1": "text-sm font-semibold not-italic leading-relaxed",
  "caption-2": "text-sm font-normal not-italic leading-relaxed",
  "caption-3": "text-xs font-bold not-italic",
  "caption-4": "text-xs font-semibold not-italic",
  "caption-5": "text-xs font-normal not-italic",
} as const;

export const MOTION = {
  layout:
    "transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-opacity motion-reduce:transform-none",
  hover:
    "transition-[background-color,border-color,color,transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-colors motion-reduce:transform-none",
} as const;

export const FOCUS_RING =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#002786] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFFBF2]";
