// Shared shape of /public/cms/settings/landing_v3 payload.
// Admin edits these from "إدارة المحتوى → صفحة الهبوط" (Phase 2).
// Frontend reads them in pages/landing/index.tsx.

export type StatMode = "manual" | "hidden";

export interface StatConfig {
  mode: StatMode;
  value: number;          // shown when mode = "manual"
  suffix?: string;         // optional, e.g. "+"
}

export interface LandingSettings {
  // ── Hero ──────────────────────────────────────────────────────────────────
  hero: {
    badge: string;          // small label above headline (e.g. "منهج التحدث أولاً")
    title: string;          // main headline
    subtitle: string;       // supporting paragraph
    primaryCta: string;     // text on big CTA button (default "سجّل طفلك الآن")
    secondaryCta: string;   // text on secondary button (default "تعرّف على البرامج")
    videoUrl: string | null; // YouTube/Vimeo embed URL — if null, video block hidden
    badges: {
      ageRange: string;     // confirmed default: "7–13 سنة"
      groupSize: string;    // confirmed default: "حتى 12 طفلاً في الفوج"
      certificate: string;  // confirmed default: "شهادة بعد كل مستوى"
    };
  };

  // ── Section visibility flags ─────────────────────────────────────────────
  sections: {
    pains: boolean;          // "هل تواجه هذه المشاكل؟"
    method: boolean;         // "كيف نحلّها — منهج Speaking First"
    differentiators: boolean; // "ما الذي يميّزنا"
    stats: boolean;          // الإحصائيات
    programs: boolean;       // البرامج + الأفواج المفتوحة
    testimonials: boolean;
    gallery: boolean;        // معرض الصور
    ctaBanner: boolean;
    register: boolean;       // النموذج النهائي
  };

  // ── Pains (parent concerns) ──────────────────────────────────────────────
  pains: {
    title: string;
    items: { title: string; body: string }[];
  };

  // ── Method (Speaking First) ──────────────────────────────────────────────
  method: {
    title: string;
    body: string;             // paragraph explaining the approach
    points: string[];         // 3-5 bullet points
  };

  // ── Differentiators ──────────────────────────────────────────────────────
  differentiators: {
    title: string;
    items: { title: string; body: string; icon: string }[]; // icon name from lucide
  };

  // ── Stats (manual or hidden — no auto for now per Phase 1 decision) ──────
  stats: {
    title: string;
    students: StatConfig & { label: string };
    teachers: StatConfig & { label: string };
    programs: StatConfig & { label: string };
    satisfaction: StatConfig & { label: string };
  };

  // ── Testimonials (sample / fake names) ───────────────────────────────────
  testimonials: {
    title: string;
    items: { name: string; relation: string; quote: string; rating: number }[];
  };

  // ── Gallery (image URLs — empty array hides the section) ────────────────
  gallery: {
    title: string;
    images: string[];
  };

  // ── CTA banner ──────────────────────────────────────────────────────────
  ctaBanner: {
    title: string;
    subtitle: string;
    buttonText: string;
  };

  // ── Register form ───────────────────────────────────────────────────────
  register: {
    title: string;
    subtitle: string;
  };

  // ── Footer ──────────────────────────────────────────────────────────────
  footer: {
    tagline: string;
  };
}

// Defaults shipped with the build. These are written in Algerian-Arabic-friendly
// MSA and avoid attacking competitors directly (per the brand decision in
// Phase 1). The admin can override every field from the CMS UI in Phase 2.
export const DEFAULT_LANDING_SETTINGS: LandingSettings = {
  hero: {
    badge: "منهج التحدث أولاً — للأعمار 7–13 سنة",
    title: "طفلك يتحدّث الإنجليزية بثقة\nكما تعلّم لغته الأم",
    subtitle:
      "كيدسبيك مركز متخصّص للأطفال من 7 إلى 13 سنة، في أفواج حتى 12 طفلاً في الفوج. لا نبدأ بالحروف ولا بقواعد لغوية مُعقَّدة — نبدأ بالاستماع والكلام مباشرةً.",
    primaryCta: "سجّل طفلك الآن",
    secondaryCta: "تعرَّف على البرامج",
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
        body: "يحفظ المفردات في المدرسة، يُجيب في الامتحان، لكن أمام موقف حقيقي يصمت. السبب أن التعليم التقليدي يبدأ من الكتابة لا من النطق.",
      },
      {
        title: "جرَّبتَ من قبل ولم تحصل على نتيجة",
        body: "سَجَّلتَه في دروس خصوصية أو في مركز، ومرَّت أشهر دون أن تشعر بفرق حقيقي. تعلَم أن المشكلة ليست في طفلك بل في الطريقة.",
      },
      {
        title: "تخشى أن تفوت سنوات الاكتساب اللغوي",
        body: "بين 7 و 13 سنة الدماغ يكتسب اللغات بسرعة أكبر. كلما تأخَّر طفلك، صَعُب عليه التحدّث بطلاقة لاحقاً.",
      },
    ],
  },

  method: {
    title: "كيف يعمل منهج Speaking First؟",
    body: "بدلاً من أن نُعَلِّم طفلك حروفاً ثم كلماتٍ ثم قواعد منفصلة، نُعَلِّمه أن يَبني جُملاً كاملة منذ الحصة الأولى. هكذا يَتعلَّم الإنسان لغته الأم: يَسمع، يَفهم، يَتكلَّم، ثم — وفقط بعد ذلك — يقرأ ويكتب.",
    points: [
      "كل أستاذ في كيدسبيك مُدَرَّبٌ على منهجنا الخاص ويَتابعه فريقُنا التربوي أسبوعياً",
      "الحصص تفاعلية يشارك فيها الطفل بالتحدّث الفعلي أكثر من الاستماع السلبي",
      "في نهاية كل مستوى يحصل الطفل على شهادة إتمام المستوى من المركز",
      "أفواج صغيرة حتى 12 طفلاً في الفوج لإتاحة وقت كافٍ لمشاركة كل طفل",
    ],
  },

  differentiators: {
    title: "ما الذي يَجعل كيدسبيك مختلفاً",
    items: [
      {
        title: "أساتذة على منهج موحَّد",
        body: "كل أستاذ يَمُرّ بتدريب على منهجنا قبل أن يَدخل القسم، ويتلقَّى متابعة مستمرّة من فريقنا التربوي.",
        icon: "Users",
      },
      {
        title: "التحدّث من الحصة الأولى",
        body: "نركّز على الاستماع وبناء الجُمَل المنطوقة تدريجياً لتجاوز الخجل وبناء الجرأة على الكلام.",
        icon: "Heart",
      },
      {
        title: "شهادة إتمام المستوى من المركز",
        body: "في نهاية كل مستوى يحصل طفلك على شهادة إتمام المستوى من المركز توثّق تقدّمه في المهارات اللغوية.",
        icon: "FileText",
      },
      {
        title: "حتى 12 طفلاً في الفوج",
        body: "نَحتفِظ بعدد محدود حتى 12 طفلاً في الفوج، حتى يحظى كلّ طفل بوقت كافٍ للمشاركة والتحدُّث في كل حصة.",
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
    subtitle: "سجّل طفلك الآن وسيتواصل معك فريقنا لتأكيد التفاصيل واختيار الفوج المناسب",
    buttonText: "سجّل طفلك الآن",
  },

  register: {
    title: "سجّل طفلك الآن",
    subtitle: "أرسل لنا طلبك وسيتواصل معك فريقنا لتأكيد التسجيل والمواعيد المناسبة",
  },

  footer: {
    tagline: "مركز كيدسبيك لتعليم اللغات — منهج التحدث أولاً",
  },
};
