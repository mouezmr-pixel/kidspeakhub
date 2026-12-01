import type { LandingSettings } from "@/types/landing-settings";

export const SAFE_LANDING_DEFAULTS: LandingSettings = {
  hero: {
    badge: "منهج التحدث أولاً · للأعمار 7–13 سنة",
    title: "طفلك يتحدّث الإنجليزية بثقة\nكما تعلّم لغته الأم",
    subtitle:
      "في كيدسبيك نبدأ بالاستماع والتحدث قبل القواعد والحفظ، في أفواج حتى 12 طفلاً للأعمار من 7 إلى 13 سنة، {{psychological_support_claim}}.",
    primaryCta: "سجّل طفلك الآن",
    secondaryCta: "",
    videoUrl: null,
    badges: {
      ageRange: "7–13 سنة",
      groupSize: "حتى 12 طفلاً في الفوج",
      certificate: "شهادة بعد كل مستوى",
    },
  },

  sections: {
    pains: true,
    method: true,
    differentiators: true,
    stats: false,
    programs: true,
    testimonials: false,
    gallery: false,
    ctaBanner: true,
    register: true,
  },

  pains: {
    title: "ربما تواجه واحدةً من هذه المخاوف",
    items: [
      {
        title: "طفلك يعرف الكلمات لكنه لا يستطيع التحدُّث",
        body: "يحفظ المفردات في المدرسة ويجيب في الامتحان، لكن أمام موقف حقيقي يصمت لأن التعليم التقليدي يبدأ من الكتابة لا من النطق.",
      },
      {
        title: "جرَّبتَ من قبل ولم تحصل على نتيجة",
        body: "سَجَّلتَه في دروس خصوصية أو في مركز، ومرَّت أشهر دون فرق واضح في الجرأة على التحدّث.",
      },
      {
        title: "تخشى أن تفوت سنوات الاكتساب المبكّر",
        body: "بين 7 و 13 سنة يكتسب الدماغ اللغات بسرعة أكبر، والتأخر يجعل التحدّث بطلاقة أصعب لاحقاً.",
      },
    ],
  },

  method: {
    title: "كيف يعمل منهج Speaking First؟",
    body: "بدلاً من البدء بالحروف والقواعد المنفصلة، يتدرّب طفلك على الاستماع وبناء الجُمَل منذ الحصة الأولى، ثم تأتي القراءة والكتابة بعد أن يتكوّن أساس التحدّث.",
    points: [
      "كل أستاذ في كيدسبيك مُدَرَّبٌ على منهجنا الخاص ويَتابعه فريقُنا التربوي أسبوعياً",
      "الحصص تفاعلية يشارك فيها الطفل بالتحدّث الفعلي",
      "{{psychological_support_claim}}",
      "في نهاية كل مستوى: شهادة إتمام المستوى من المركز توثّق تقدّم طفلك",
      "تنظيم الفوج حتى 12 طفلاً في الفوج لإتاحة فرصة المشاركة لكل طفل",
    ],
  },

  differentiators: {
    title: "ما الذي يَجعل كيدسبيك مختلفاً",
    items: [
      {
        title: "يتعلّم على يد أستاذ مُدرَّب على المنهج",
        body: "كل أستاذ يمرّ بتدريب على منهجنا قبل دخول القسم، مع متابعة مستمرّة من فريقنا التربوي.",
        icon: "Users",
      },
      {
        title: "{{psychological_support_claim}}",
        body: "{{psychological_support_claim}}",
        icon: "Heart",
      },
      {
        title: "شهادة إتمام المستوى من المركز",
        body: "في نهاية كل مستوى يحصل طفلك على شهادة إتمام المستوى من المركز تعكس تطوّره في النطق وبناء الجُمَل والثقة.",
        icon: "FileText",
      },
      {
        title: "يشارك فعلياً حتى 12 طفلاً في الفوج",
        body: "نُنظّم عدد الأطفال بحيث يكون حتى 12 طفلاً في الفوج ليحظى كل طفل بفرصة تحدّث حقيقية.",
        icon: "BookOpen",
      },
    ],
  },

  stats: {
    title: "أرقام كيدسبيك",
    students: { mode: "hidden", value: 0, label: "تلميذ" },
    teachers: { mode: "hidden", value: 0, label: "أستاذ" },
    programs: { mode: "hidden", value: 0, label: "برنامج تعليمي" },
    satisfaction: { mode: "hidden", value: 0, label: "رضا الأولياء" },
  },

  testimonials: {
    title: "ماذا يقول الأولياء",
    items: [],
  },

  gallery: {
    title: "من داخل كيدسبيك",
    images: [],
  },

  ctaBanner: {
    title: "ابدأ رحلة طفلك اليوم",
    subtitle: "سجّل طفلك الآن وسيتواصل معك فريقنا لتأكيد التسجيل والمواعيد المناسبة",
    buttonText: "سجّل طفلك الآن",
  },

  register: {
    title: "سجّل طفلك الآن",
    subtitle: "أرسل لنا طلبك وسيتواصل معك فريقنا لتأكيد التسجيل واختيار الفوج المناسب",
  },

  footer: {
    tagline: "مركز كيدسبيك لتعليم اللغات — منهج التحدث أولاً",
  },
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function deepMergeLandingSettings<T extends object>(
  defaults: T,
  overrides: Partial<T> | null | undefined,
): T {
  if (!overrides || !isPlainObject(overrides)) return { ...defaults };
  const result: Record<string, unknown> = { ...(defaults as Record<string, unknown>) };

  for (const key of Object.keys(overrides)) {
    const ov = (overrides as Record<string, unknown>)[key];
    const dv = result[key];

    if (isPlainObject(ov) && isPlainObject(dv)) {
      result[key] = deepMergeLandingSettings(dv, ov);
    } else if (ov !== undefined) {
      result[key] = ov;
    }
  }

  return result as T;
}

export interface ParsedLandingCmsResult {
  settings: LandingSettings;
  hasRemoteData: boolean;
}

/**
 * Parses `/api/public/cms/settings/landing_v3` responses.
 * Backend returns `{ key: "landing_v3", data: <parsedJson | null> }`.
 * Also handles legacy `{ valueJson: string }` defensively.
 */
export function parseLandingV3Response(payload: unknown): ParsedLandingCmsResult {
  if (!isPlainObject(payload)) {
    return { settings: SAFE_LANDING_DEFAULTS, hasRemoteData: false };
  }

  let rawOverrides: unknown = null;

  if ("data" in payload && payload.data !== undefined && payload.data !== null) {
    if (typeof payload.data === "string") {
      try {
        rawOverrides = JSON.parse(payload.data);
      } catch {
        rawOverrides = null;
      }
    } else if (isPlainObject(payload.data)) {
      rawOverrides = payload.data;
    }
  } else if ("valueJson" in payload && payload.valueJson !== undefined && payload.valueJson !== null) {
    if (typeof payload.valueJson === "string") {
      try {
        rawOverrides = JSON.parse(payload.valueJson);
      } catch {
        rawOverrides = null;
      }
    } else if (isPlainObject(payload.valueJson)) {
      rawOverrides = payload.valueJson;
    }
  }

  if (!isPlainObject(rawOverrides)) {
    return { settings: SAFE_LANDING_DEFAULTS, hasRemoteData: false };
  }

  return {
    settings: deepMergeLandingSettings(SAFE_LANDING_DEFAULTS, rawOverrides as Partial<LandingSettings>),
    hasRemoteData: true,
  };
}

/**
 * Returns true if the given string contains any `{{placeholder}}` token.
 */
export function containsPlaceholder(value: unknown): boolean {
  return typeof value === "string" && /\{\{[^}]+\}\}/.test(value);
}

/**
 * Strips unresolved `{{placeholder}}` clauses cleanly in production (`isProd = true`)
 * without inventing claims, while preserving `{{placeholders}}` verbatim in development.
 */
export function sanitizeInlinePlaceholders(
  text: string,
  isProd: boolean,
): string {
  if (!isProd || !containsPlaceholder(text)) return text;

  const cleaned = text
    .replace(/\s*[،,]?\s*\{\{psychological_support_claim\}\}/g, "")
    .replace(/\s*·\s*للأعمار\s*\{\{[^}]+\}\}/g, "")
    .replace(/\s*ضمن\s+مجموعات\s*\{\{[^}]+\}\}\s*و?/g, " ")
    .replace(/\s*لترتيب\s*\{\{[^}]+\}\}/g, "")
    .replace(/\s*لتنسيق\s*\{\{[^}]+\}\}/g, " قريباً")
    .replace(/\s*،?\s*كما\s+نحدّد\s+المستوى\s+المناسب\s+لطفلك\s+عبر\s*\{\{[^}]+\}\}/g, "")
    .replace(/\s*\{\{[^}]+\}\}/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([،.؟!])/g, "$1")
    .replace(/[،,]\s*\./g, ".")
    .trim();

  return cleaned;
}

/**
 * Resolves LandingSettings for the active runtime environment:
 * - In development (`isProd = false`): returns CMS merged with visible `{{placeholders}}`.
 * - In production (`isProd = true`): hides items whose core claim depends on an unresolved
 *   placeholder, disables stats/testimonials sections, and strips unresolved inline
 *   placeholder tokens so `{{` never reaches visitors.
 */
export function resolveLandingSettingsForEnv(
  cms: LandingSettings,
  isProd: boolean,
): LandingSettings {
  if (!isProd) return cms;

  const painsItems = (cms.pains?.items ?? [])
    .filter((item) => !containsPlaceholder(item.title) && !containsPlaceholder(item.body));

  const methodPoints = (cms.method?.points ?? [])
    .filter((pt) => !containsPlaceholder(pt));

  const diffItems = (cms.differentiators?.items ?? [])
    .filter((item) => !containsPlaceholder(item.title) && !containsPlaceholder(item.body))
    .map((item) => ({
      ...item,
      body: sanitizeInlinePlaceholders(item.body, true),
    }));

  return {
    ...cms,
    sections: {
      ...cms.sections,
      stats: false,
      testimonials: false,
    },
    hero: {
      ...cms.hero,
      badge: sanitizeInlinePlaceholders(cms.hero.badge, true),
      title: sanitizeInlinePlaceholders(cms.hero.title, true),
      subtitle: sanitizeInlinePlaceholders(cms.hero.subtitle, true),
      primaryCta: sanitizeInlinePlaceholders(cms.hero.primaryCta, true),
      badges: {
        ageRange: sanitizeInlinePlaceholders(
          cms.hero.badges?.ageRange ?? SAFE_LANDING_DEFAULTS.hero.badges.ageRange,
          true,
        ),
        groupSize: sanitizeInlinePlaceholders(
          cms.hero.badges?.groupSize ?? SAFE_LANDING_DEFAULTS.hero.badges.groupSize,
          true,
        ),
        certificate: sanitizeInlinePlaceholders(
          cms.hero.badges?.certificate ?? SAFE_LANDING_DEFAULTS.hero.badges.certificate,
          true,
        ),
      },
    },
    pains: {
      ...cms.pains,
      title: sanitizeInlinePlaceholders(cms.pains.title, true),
      items: painsItems,
    },
    method: {
      ...cms.method,
      title: sanitizeInlinePlaceholders(cms.method.title, true),
      body: sanitizeInlinePlaceholders(cms.method.body, true),
      points: methodPoints,
    },
    differentiators: {
      ...cms.differentiators,
      title: sanitizeInlinePlaceholders(cms.differentiators.title, true),
      items: diffItems,
    },
    testimonials: {
      ...cms.testimonials,
      items: [],
    },
    ctaBanner: {
      ...cms.ctaBanner,
      title: sanitizeInlinePlaceholders(cms.ctaBanner.title, true),
      subtitle: sanitizeInlinePlaceholders(cms.ctaBanner.subtitle, true),
      buttonText: sanitizeInlinePlaceholders(cms.ctaBanner.buttonText, true),
    },
    register: {
      ...cms.register,
      title: sanitizeInlinePlaceholders(cms.register.title, true),
      subtitle: sanitizeInlinePlaceholders(cms.register.subtitle, true),
    },
    footer: {
      ...cms.footer,
      tagline: sanitizeInlinePlaceholders(cms.footer.tagline, true),
    },
  };
}

export interface PublicLevelLike {
  id: number | string;
  name?: string;
  nameAr?: string | null;
  price?: number | string | null;
  isActive?: boolean;
  active?: boolean;
  visible?: boolean;
  hidden?: boolean;
  status?: string | null;
  [key: string]: unknown;
}

/**
 * Filters `/api/public/levels` items to exclude any inactive or hidden levels.
 */
export function filterActivePublicLevels<T extends PublicLevelLike>(levels: T[]): T[] {
  if (!Array.isArray(levels)) return [];
  return levels.filter((lv) => {
    if (!lv || typeof lv !== "object") return false;
    if (lv.isActive === false || lv.active === false) return false;
    if (lv.visible === false || lv.hidden === true) return false;
    if (lv.status === "inactive" || lv.status === "hidden" || lv.status === "archived") return false;
    return true;
  });
}

/**
 * Returns true only if the level carries a real positive numeric price from the backend.
 */
export function hasValidLevelPrice(price: unknown): boolean {
  if (price === null || price === undefined || price === "") return false;
  const num = Number(price);
  return Number.isFinite(num) && num > 0;
}

export interface ResolvedGroupSizeSummary {
  minMax: number;
  maxMax: number;
  badgeLabel: string;
  shortLabel: string;
}

/**
 * Extracts active group capacity bounds from `/api/public/levels` (`groups[].maxStudents`).
 * Returns null if no groups specify a positive `maxStudents`.
 */
export function resolveGroupSizeFromLevels(
  levels: PublicLevelLike[],
): ResolvedGroupSizeSummary | null {
  const maxSizes = (Array.isArray(levels) ? levels : [])
    .flatMap((lv: any) => (Array.isArray(lv?.groups) ? lv.groups : []))
    .map((g: any) => g?.maxStudents)
    .filter((n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0);

  if (maxSizes.length === 0) return null;

  const uniqueMaxSizes = Array.from(new Set(maxSizes)).sort((a, b) => a - b);
  const minMax = uniqueMaxSizes[0];
  const maxMax = uniqueMaxSizes[uniqueMaxSizes.length - 1];

  if (uniqueMaxSizes.length === 1) {
    return {
      minMax,
      maxMax,
      badgeLabel: `حتى ${minMax} طفلاً في الفوج`,
      shortLabel: `حتى ${minMax} طفلاً`,
    };
  }

  return {
    minMax,
    maxMax,
    badgeLabel: `${minMax}–${maxMax} طفلاً في الفوج`,
    shortLabel: `${minMax}–${maxMax} طفلاً`,
  };
}

function replaceGroupSizePhrases(
  text: string,
  badgeLabel: string,
  shortLabel: string,
): string {
  return text
    .replace(/حتى\s+\d+\s+طفلاً\s+في\s+الفوج/g, badgeLabel)
    .replace(/حتى\s+\d+\s+طفلاً/g, shortLabel);
}

export interface ConsistentLandingData {
  cms: LandingSettings;
  heroBadges: LandingSettings["hero"]["badges"];
  heroVisualGroupSize: string;
}

/**
 * Ensures the landing page never displays two different group-size numbers:
 * - Uses CMS `hero.badges` (falling back to confirmed defaults)
 * - When `/api/public/levels` returns `maxStudents`, replaces default/CMS group-size copy
 *   in hero badges, HeroVisual card, hero subtitle, method points, and differentiators.
 */
export function resolveConsistentLandingData(
  cms: LandingSettings,
  levels: PublicLevelLike[],
): ConsistentLandingData {
  const defaultBadges = SAFE_LANDING_DEFAULTS.hero.badges;
  const rawBadges = cms.hero.badges ?? defaultBadges;
  const levelSummary = resolveGroupSizeFromLevels(levels);

  const ageRange = rawBadges.ageRange?.trim() || defaultBadges.ageRange;
  const certificate = rawBadges.certificate?.trim() || defaultBadges.certificate;
  const cmsGroupSize = rawBadges.groupSize?.trim() || defaultBadges.groupSize;

  const groupSize = levelSummary ? levelSummary.badgeLabel : cmsGroupSize;
  const heroVisualGroupSize = levelSummary
    ? levelSummary.shortLabel
    : cmsGroupSize.replace(/\s*في\s+الفوج\s*$/u, "").trim() || "حتى 12 طفلاً";

  if (!levelSummary) {
    return {
      cms: {
        ...cms,
        hero: {
          ...cms.hero,
          badges: { ageRange, groupSize, certificate },
        },
      },
      heroBadges: { ageRange, groupSize, certificate },
      heroVisualGroupSize,
    };
  }

  const syncedCms: LandingSettings = {
    ...cms,
    hero: {
      ...cms.hero,
      subtitle: replaceGroupSizePhrases(
        cms.hero.subtitle,
        levelSummary.badgeLabel,
        levelSummary.shortLabel,
      ),
      badges: { ageRange, groupSize, certificate },
    },
    method: {
      ...cms.method,
      points: (cms.method.points ?? []).map((pt) =>
        replaceGroupSizePhrases(pt, levelSummary.badgeLabel, levelSummary.shortLabel),
      ),
    },
    differentiators: {
      ...cms.differentiators,
      items: (cms.differentiators.items ?? []).map((item) => ({
        ...item,
        title: replaceGroupSizePhrases(
          item.title,
          levelSummary.badgeLabel,
          levelSummary.shortLabel,
        ),
        body: replaceGroupSizePhrases(
          item.body,
          levelSummary.badgeLabel,
          levelSummary.shortLabel,
        ),
      })),
    },
  };

  return {
    cms: syncedCms,
    heroBadges: { ageRange, groupSize, certificate },
    heroVisualGroupSize,
  };
}

export function toEmbedUrl(url: string): string {
  try {
    if (url.includes("youtube.com/watch")) {
      const id = new URL(url).searchParams.get("v");
      return id ? `https://www.youtube.com/embed/${id}` : url;
    }
    if (url.includes("youtu.be/")) {
      const id = url.split("youtu.be/")[1]?.split(/[?&]/)[0];
      return id ? `https://www.youtube.com/embed/${id}` : url;
    }
  } catch {
    return url;
  }
  return url;
}

const AR_DAY_NAMES_SHORT = ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"];

export function formatSchedule(g: Record<string, any>): string | null {
  if (g.sessionDayTimes && typeof g.sessionDayTimes === "object" && !Array.isArray(g.sessionDayTimes)) {
    const entries = Object.entries(g.sessionDayTimes as Record<string, string>);
    if (entries.length > 0) {
      return entries.map(([day, time]) => `${AR_DAY_NAMES_SHORT[Number(day)] ?? day} ${time}`).join(" • ");
    }
  }
  if (g.recurringDays) {
    let days: number[] = [];
    try {
      days = typeof g.recurringDays === "string" ? JSON.parse(g.recurringDays) : g.recurringDays;
    } catch {
      /* fallthrough */
    }
    if (Array.isArray(days) && days.length > 0) {
      const dayLabels = days.map((d) => AR_DAY_NAMES_SHORT[d] ?? String(d)).join("، ");
      return g.sessionStartTime ? `${dayLabels} • ${g.sessionStartTime}` : dayLabels;
    }
  }
  if (g.schedule) return String(g.schedule);
  return null;
}

export interface BidiSegment {
  text: string;
  isPlaceholder: boolean;
}

/**
 * Splits Arabic RTL text into plain segments and `{{placeholder}}` tokens
 * so neutral braces stay LTR (`<bdi dir="ltr">`) and never invert visually.
 */
export function splitBidiTokens(input: string): BidiSegment[] {
  if (!input) return [];
  const parts = input.split(/(\{\{[^}]+\}\})/g).filter(Boolean);
  return parts.map((text) => ({
    text,
    isPlaceholder: /^\{\{[^}]+\}\}$/.test(text),
  }));
}

export interface SpokenWordToken {
  word: string;
  globalIndex: number;
  highlight: boolean;
}

const HIGHLIGHT_KEYWORDS = new Set([
  "يتحدّث",
  "يتحدث",
  "تتحدّث",
  "تتحدث",
  "Speaking",
]);

/**
 * Splits a multi-line headline into lines of word tokens with cumulative timing index
 * and marks the core Speaking First action word for orange highlight + hand-drawn underline.
 */
export function splitHeadlineLines(title: string): SpokenWordToken[][] {
  const lines = title
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  let globalIndex = 0;
  return lines.map((line) =>
    line
      .split(/\s+/)
      .filter(Boolean)
      .map((word) => {
        const clean = word.replace(/[،.؟!؛:]/g, "");
        const token: SpokenWordToken = {
          word,
          globalIndex,
          highlight: HIGHLIGHT_KEYWORDS.has(clean),
        };
        globalIndex += 1;
        return token;
      }),
  );
}

const TAGLINE_HIGHLIGHT_WORDS = new Set([
  "الصوتُ",
  "كلماتٍ",
  "حيّةٍ",
  "واثقة",
]);

export function splitTaglineLines(lines: readonly string[]): SpokenWordToken[][] {
  let globalIndex = 0;
  return lines
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) =>
      line
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => {
          const clean = word.replace(/[،.؟!؛:]/g, "");
          const token: SpokenWordToken = {
            word,
            globalIndex,
            highlight: TAGLINE_HIGHLIGHT_WORDS.has(clean),
          };
          globalIndex += 1;
          return token;
        }),
    );
}

/**
 * Pure scroll-progress calculation for word-by-word tagline illumination.
 * Returns how many words from the start should currently be at full opacity.
 */
export function computeTaglineLitCount(
  sectionTop: number,
  sectionHeight: number,
  viewportHeight: number,
  totalWords: number,
  reducedMotion: boolean,
): number {
  if (totalWords <= 0) return 0;
  if (reducedMotion || viewportHeight <= 0) return totalWords;

  const triggerStart = viewportHeight * 0.82;
  const travelSpan = Math.max(1, viewportHeight * 0.32 + sectionHeight * 0.38);
  const rawProgress = (triggerStart - sectionTop) / travelSpan;
  const clamped = Math.max(0, Math.min(1, rawProgress));

  if (clamped <= 0) return 0;
  if (clamped >= 0.96) return totalWords;
  return Math.min(totalWords, Math.floor(clamped * totalWords) + 1);
}

export interface PublicSchoolContactLike {
  email?: string | null;
  phone?: string | null;
  phone2?: string | null;
  whatsapp?: string | null;
  address?: string | null;
  instagram?: string | null;
  facebook?: string | null;
  youtube?: string | null;
  tiktok?: string | null;
}

/**
 * Returns true only when /api/public/settings provides at least one non-empty
 * contact field or social link so empty contact columns are hidden gracefully.
 */
export function hasFooterContactInfo(
  school: PublicSchoolContactLike | null | undefined,
): boolean {
  if (!school || typeof school !== "object") return false;
  const fields = [
    school.email,
    school.phone,
    school.phone2,
    school.whatsapp,
    school.address,
    school.instagram,
    school.facebook,
    school.youtube,
    school.tiktok,
  ];
  return fields.some((val) => typeof val === "string" && val.trim().length > 0);
}

/**
 * Normalizes a real phone string from settings into a safe `tel:` href, or null if invalid/empty.
 */
export function formatPhoneHref(phone: string | null | undefined): string | null {
  if (typeof phone !== "string") return null;
  const cleaned = phone.trim().replace(/[^\d+]/g, "");
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length < 6) return null;
  return `tel:${cleaned}`;
}

/**
 * Converts a real phone number or wa.me URL from settings into a safe WhatsApp link, or null if empty.
 */
export function formatWhatsAppUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(trimmed)) {
    return trimmed;
  }
  let digits = trimmed.replace(/\D/g, "");
  if (digits.length < 6) return null;
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  } else if (digits.startsWith("0") && digits.length === 10) {
    // Algerian local mobile/landline format (e.g. 0555123456 -> 213555123456)
    digits = `213${digits.slice(1)}`;
  }
  return `https://wa.me/${digits}`;
}

export interface RegistrationFormInput {
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  childName: string;
  childAge: string;
  preferredLevel: string;
  notes: string;
}

export interface RegistrationFormErrors {
  parentName?: string;
  parentPhone?: string;
  parentEmail?: string;
  childName?: string;
}

/**
 * Pure Arabic field-level validator for the landing registration form.
 */
export function validateRegistrationForm(
  form: RegistrationFormInput,
): RegistrationFormErrors {
  const errors: RegistrationFormErrors = {};
  if (!form.parentName.trim()) {
    errors.parentName = "يُرجى إدخال اسم الولي الكامل.";
  }
  const phoneDigits = form.parentPhone.replace(/\D/g, "");
  if (!form.parentPhone.trim()) {
    errors.parentPhone = "يُرجى إدخال رقم الهاتف للتواصل.";
  } else if (phoneDigits.length < 8) {
    errors.parentPhone = "يُرجى إدخال رقم هاتف صحيح لا يقل عن 8 أرقام.";
  }
  if (
    form.parentEmail.trim() &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.parentEmail.trim())
  ) {
    errors.parentEmail = "صيغة البريد الإلكتروني غير صحيحة.";
  }
  if (!form.childName.trim()) {
    errors.childName = "يُرجى إدخال اسم الطفل.";
  }
  return errors;
}

export interface LandingFaqItem {
  id: string;
  question: string;
  answer: string;
}

/**
 * Builds 8 parent-objection FAQ items strictly from confirmed owner facts,
 * editable CMS data (`hasRemoteCms`), active `/api/public/levels`, and `/api/public/settings`.
 * Psychological follow-up is shown ONLY when driven by confirmed remote CMS content;
 * otherwise it stays behind `{{psychological_support_claim}}` (guarded in prod).
 */
export function buildFaqItems(params: {
  cms: LandingSettings;
  levels: PublicLevelLike[];
  school?: PublicSchoolContactLike | null;
  hasRemoteCms?: boolean;
  isProd: boolean;
}): LandingFaqItem[] {
  const { cms, levels, school, hasRemoteCms = false, isProd } = params;

  const cmsPsychPoints = (cms.method?.points ?? []).filter(
    (p) => !containsPlaceholder(p) && /نفسية|نفسي/.test(p),
  );
  const cmsPsychDiffs = (cms.differentiators?.items ?? []).filter(
    (d) =>
      !containsPlaceholder(d.title) &&
      !containsPlaceholder(d.body) &&
      (/نفسية|نفسي/.test(d.title) || /نفسية|نفسي/.test(d.body)),
  );
  const hasConfirmedPsychClaim =
    hasRemoteCms && (cmsPsychPoints.length > 0 || cmsPsychDiffs.length > 0);

  const shyAnswerRaw = hasConfirmedPsychClaim
    ? `نعم؛ في منهج Speaking First يتدرّج الطفل من الاستماع إلى التحدّث في بيئة مشجّعة، كما يشمل البرنامج: ${cmsPsychDiffs[0]?.body || cmsPsychPoints[0]}.`
    : "نعم؛ في منهج Speaking First يتدرّج الطفل من الاستماع إلى النطق في بيئة تفاعلية تراعي التدرّج وبناء الثقة، {{psychological_support_claim}}.";

  const noPriorEnglishAnswer =
    "لا يُشترط أي مستوى مسبق في الإنجليزية؛ يبدأ الطفل بالاستماع والفهم وبناء الجُمَل منذ الحصة الأولى قبل الانتقال إلى القراءة والكتابة.";

  const ageAnswer =
    "برامج كيدسبيك مخصَّصة للأعمار من 7 إلى 13 سنة، ويمكنك كتابة سن طفلك في استمارة التسجيل ليقترح فريقنا المسار الأنسب له.";

  const levelGroupSize = resolveGroupSizeFromLevels(levels);
  const fallbackGroupSize =
    !containsPlaceholder(cms.hero?.badges?.groupSize) && cms.hero?.badges?.groupSize?.trim()
      ? cms.hero.badges.groupSize.trim()
      : "حتى 12 طفلاً في الفوج";

  const groupSizeAnswer = levelGroupSize
    ? levelGroupSize.minMax === levelGroupSize.maxMax
      ? `يضم الفوج الواحد ${levelGroupSize.badgeLabel} لإتاحة فرصة مشاركة حقيقية لكل طفل.`
      : `تتراوح السعة القصوى في الأفواج المتاحة حالياً بين ${levelGroupSize.minMax} و${levelGroupSize.maxMax} طفلاً في الفوج حسب المستوى.`
    : `نُنظّم الأفواج بحيث يكون عدد الأطفال ${fallbackGroupSize} لإتاحة فرصة مشاركة حقيقية لكل طفل.`;

  const certificateAnswer =
    "نعم؛ يحصل الطفل بعد إتمام كل مستوى على شهادة إتمام المستوى من المركز توثّق تقدّمه.";

  const enrollmentAnswer =
    "اضغط على «سجّل طفلك الآن» واملأ استمارة التسجيل أسفل الصفحة ببيانات ولي الأمر والطفل، وسيتواصل معك فريق كيدسبيك لتأكيد التسجيل والمواعيد المناسبة.";

  const pricedLevels = (Array.isArray(levels) ? levels : []).filter((lv) =>
    hasValidLevelPrice(lv.price),
  );
  const feesAnswer =
    pricedLevels.length > 0
      ? "تُعرض رسوم كل مستوى مباشرةً في بطاقة المستوى ضمن قسم البرامج أعلاه، ويؤكّد فريقنا تفاصيل الاشتراك عند التواصل معكم."
      : "تُعرض رسوم كل مستوى في بطاقة البرنامج عند تفعيلها؛ سجّل وسنتواصل معكم بكافة التفاصيل.";

  const contactParts: string[] = [];
  if (school?.phone?.trim()) contactParts.push(`الهاتف: ${school.phone.trim()}`);
  if (school?.phone2?.trim()) contactParts.push(`هاتف إضافي: ${school.phone2.trim()}`);
  if (school?.email?.trim()) contactParts.push(`البريد الإلكتروني: ${school.email.trim()}`);
  if (school?.address?.trim()) contactParts.push(`العنوان: ${school.address.trim()}`);

  const contactAnswer =
    contactParts.length > 0
      ? `يمكنك إرسال طلبك عبر استمارة «سجّل طفلك الآن» أدناه، أو التواصل معنا مباشرة عبر ${contactParts.join(" · ")}.`
      : "يمكنك إرسال استفسارك مباشرة عبر استمارة «سجّل طفلك الآن» أسفل الصفحة وسيتواصل معك فريقنا.";

  const rawItems: LandingFaqItem[] = [
    {
      id: "shy-child",
      question: "طفلي خجول أو يتردّد في الكلام، هل يناسبه هذا المنهج؟",
      answer: shyAnswerRaw,
    },
    {
      id: "no-prior-english",
      question: "هل يحتاج طفلي إلى معرفة مسبقة بالإنجليزية قبل التسجيل؟",
      answer: noPriorEnglishAnswer,
    },
    {
      id: "age-suitability",
      question: "ما هي الأعمار المناسبة للالتحاق بكيدسبيك؟",
      answer: ageAnswer,
    },
    {
      id: "group-size",
      question: "كم عدد الأطفال في الفوج الواحد؟",
      answer: groupSizeAnswer,
    },
    {
      id: "certificate",
      question: "هل يحصل الطفل على شهادة بعد إنهاء المستوى؟",
      answer: certificateAnswer,
    },
    {
      id: "enrollment-process",
      question: "كيف تتم خطوات التسجيل بعد إرسال الاستمارة؟",
      answer: enrollmentAnswer,
    },
    {
      id: "fees-process",
      question: "كيف تُحدَّد الرسوم الدراسية؟",
      answer: feesAnswer,
    },
    {
      id: "contact-channels",
      question: "كيف أتواصل مع مركز كيدسبيك للاستفسار؟",
      answer: contactAnswer,
    },
  ];

  return rawItems
    .map(({ id, question, answer }) => ({
      id,
      question,
      answer: isProd ? sanitizeInlinePlaceholders(answer, true) : answer,
    }))
    .filter((item) => item.answer.length > 0);
}

