import test from "node:test";
import assert from "node:assert/strict";
import {
  SAFE_LANDING_DEFAULTS,
  deepMergeLandingSettings,
  parseLandingV3Response,
  containsPlaceholder,
  sanitizeInlinePlaceholders,
  resolveLandingSettingsForEnv,
  filterActivePublicLevels,
  hasValidLevelPrice,
  resolveGroupSizeFromLevels,
  resolveConsistentLandingData,
  toEmbedUrl,
  splitBidiTokens,
  splitHeadlineLines,
  splitTaglineLines,
  computeTaglineLitCount,
  hasFooterContactInfo,
  formatPhoneHref,
  formatWhatsAppUrl,
  validateRegistrationForm,
  buildFaqItems,
} from "./landing-utils";

test("parseLandingV3Response reads data?.data object and merges with safe defaults", () => {
  const payload = {
    key: "landing_v3",
    data: {
      hero: {
        title: "عنوان مخصص من الإدارة",
        primaryCta: "سجّل طفلك الآن",
      },
    },
  };

  const result = parseLandingV3Response(payload);
  assert.equal(result.hasRemoteData, true);
  assert.equal(result.settings.hero.title, "عنوان مخصص من الإدارة");
  assert.equal(result.settings.hero.primaryCta, "سجّل طفلك الآن");
  // Unprovided nested fields fall back to SAFE_LANDING_DEFAULTS
  assert.equal(result.settings.hero.badge, SAFE_LANDING_DEFAULTS.hero.badge);
  assert.equal(result.settings.sections.programs, true);
});

test("parseLandingV3Response handles null data without throwing", () => {
  const result = parseLandingV3Response({ key: "landing_v3", data: null });
  assert.equal(result.hasRemoteData, false);
  assert.deepEqual(result.settings, SAFE_LANDING_DEFAULTS);
});

test("parseLandingV3Response supports legacy valueJson fallback", () => {
  const payload = {
    valueJson: JSON.stringify({
      hero: { badge: "منهج مخصص" },
    }),
  };

  const result = parseLandingV3Response(payload);
  assert.equal(result.hasRemoteData, true);
  assert.equal(result.settings.hero.badge, "منهج مخصص");
});

test("deepMergeLandingSettings preserves nested defaults when partial override is passed", () => {
  const merged = deepMergeLandingSettings(SAFE_LANDING_DEFAULTS, {
    sections: { pains: false } as any,
  });
  assert.equal(merged.sections.pains, false);
  assert.equal(merged.sections.method, true);
});

test("containsPlaceholder and resolveLandingSettingsForEnv guard {{psychological_support_claim}} in prod and force stats/testimonials off", () => {
  assert.equal(containsPlaceholder("متابعة · {{psychological_support_claim}}"), true);
  assert.equal(containsPlaceholder("منهج التحدث أولاً"), false);

  const devCms = resolveLandingSettingsForEnv(SAFE_LANDING_DEFAULTS, false);
  assert.ok(JSON.stringify(devCms).includes("{{psychological_support_claim}}"));

  const prodCms = resolveLandingSettingsForEnv(
    deepMergeLandingSettings(SAFE_LANDING_DEFAULTS, {
      sections: { ...SAFE_LANDING_DEFAULTS.sections, stats: true, testimonials: true },
      testimonials: { title: "آراء", items: [{ name: "x", relation: "y", quote: "z", rating: 5 }] },
    }),
    true,
  );
  assert.equal(JSON.stringify(prodCms).includes("{{"), false);
  assert.equal(prodCms.sections.stats, false);
  assert.equal(prodCms.sections.testimonials, false);
  assert.equal(prodCms.testimonials.items.length, 0);
  assert.equal(prodCms.pains.items.length, 3);
  assert.equal(prodCms.method.points.length, 4);
  assert.equal(prodCms.differentiators.items.length, 3);
  assert.equal(
    sanitizeInlinePlaceholders("الأعمار من 7 إلى 13 سنة، {{psychological_support_claim}}.", true),
    "الأعمار من 7 إلى 13 سنة.",
  );
});

test("filterActivePublicLevels skips inactive and hidden levels", () => {
  const levels = [
    { id: 1, name: "Level 1", isActive: true },
    { id: 2, name: "Level 2", isActive: false },
    { id: 3, name: "Level 3", active: false },
    { id: 4, name: "Level 4", visible: false },
    { id: 5, name: "Level 5", hidden: true },
    { id: 6, name: "Level 6", status: "inactive" },
    { id: 7, name: "Level 7" },
  ];

  const filtered = filterActivePublicLevels(levels);
  assert.deepEqual(
    filtered.map((l) => l.id),
    [1, 7],
  );
});

test("hasValidLevelPrice rejects null, empty, zero, and NaN", () => {
  assert.equal(hasValidLevelPrice(null), false);
  assert.equal(hasValidLevelPrice(undefined), false);
  assert.equal(hasValidLevelPrice(""), false);
  assert.equal(hasValidLevelPrice(0), false);
  assert.equal(hasValidLevelPrice("0"), false);
  assert.equal(hasValidLevelPrice("abc"), false);
  assert.equal(hasValidLevelPrice(4500), true);
  assert.equal(hasValidLevelPrice("4500"), true);
});

test("toEmbedUrl converts youtube watch and youtu.be URLs", () => {
  assert.equal(
    toEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
  );
  assert.equal(
    toEmbedUrl("https://youtu.be/dQw4w9WgXcQ?t=12"),
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
  );
});

test("splitBidiTokens isolates {{placeholder}} tokens while preserving surrounding Arabic", () => {
  assert.deepEqual(splitBidiTokens("للأعمار {{age_range}} ضمن {{group_size}}"), [
    { text: "للأعمار ", isPlaceholder: false },
    { text: "{{age_range}}", isPlaceholder: true },
    { text: " ضمن ", isPlaceholder: false },
    { text: "{{group_size}}", isPlaceholder: true },
  ]);
  assert.deepEqual(splitBidiTokens("{{students_count}}"), [
    { text: "{{students_count}}", isPlaceholder: true },
  ]);
});

test("splitHeadlineLines preserves lines, cumulative word indices, and highlights core speaking word", () => {
  const lines = splitHeadlineLines("طفلك يتحدّث الإنجليزية بثقة\nكما تعلّم لغته الأم");
  assert.equal(lines.length, 2);
  assert.equal(lines[0][1].word, "يتحدّث");
  assert.equal(lines[0][1].highlight, true);
  assert.equal(lines[0][0].highlight, false);
  assert.equal(lines[0][0].globalIndex, 0);
  assert.equal(lines[1][0].globalIndex, 4);
});

test("splitTaglineLines tokenizes multi-line statement and marks highlighted words", () => {
  const lines = splitTaglineLines([
    "حين يصبحُ الصوتُ بدايةَ التعلّم،",
    "يتحوّل الخجلُ إلى كلماتٍ حيّةٍ وجُمَلٍ واثقة.",
  ]);
  assert.equal(lines.length, 2);
  const all = lines.flat();
  assert.equal(all.length, 12);
  assert.equal(all.some((w) => w.highlight && w.word.includes("الصوت")), true);
  assert.equal(all.some((w) => w.highlight && w.word.includes("واثقة")), true);
});

test("computeTaglineLitCount illuminates progressively on scroll and immediately under reduced motion", () => {
  assert.equal(computeTaglineLitCount(900, 300, 900, 12, false), 0);
  const mid = computeTaglineLitCount(520, 300, 900, 12, false);
  assert.ok(mid > 0 && mid < 12);
  assert.equal(computeTaglineLitCount(150, 300, 900, 12, false), 12);
  assert.equal(computeTaglineLitCount(900, 300, 900, 12, true), 12);
});

test("hasFooterContactInfo returns false when settings are empty or whitespace and true when real contact exists", () => {
  assert.equal(hasFooterContactInfo(null), false);
  assert.equal(hasFooterContactInfo(undefined), false);
  assert.equal(hasFooterContactInfo({ email: "   ", phone: "", address: null }), false);
  assert.equal(hasFooterContactInfo({ phone: "0555123456" }), true);
  assert.equal(hasFooterContactInfo({ instagram: "https://instagram.com/kidspeak" }), true);
});

test("formatPhoneHref cleans spacing and rejects empty/short values", () => {
  assert.equal(formatPhoneHref(""), null);
  assert.equal(formatPhoneHref("   "), null);
  assert.equal(formatPhoneHref("123"), null);
  assert.equal(formatPhoneHref("0555 12 34 56"), "tel:0555123456");
  assert.equal(formatPhoneHref("+213 555-12-34-56"), "tel:+213555123456");
});

test("formatWhatsAppUrl normalizes Algerian local numbers and preserves existing wa.me URLs", () => {
  assert.equal(formatWhatsAppUrl(null), null);
  assert.equal(formatWhatsAppUrl("   "), null);
  assert.equal(formatWhatsAppUrl("0555 12 34 56"), "https://wa.me/213555123456");
  assert.equal(formatWhatsAppUrl("+213 555 123 456"), "https://wa.me/213555123456");
  assert.equal(formatWhatsAppUrl("https://wa.me/213555123456"), "https://wa.me/213555123456");
});

test("validateRegistrationForm returns field-level Arabic errors and passes valid input", () => {
  const emptyErrors = validateRegistrationForm({
    parentName: "",
    parentPhone: "",
    parentEmail: "bad-email",
    childName: "",
    childAge: "",
    preferredLevel: "",
    notes: "",
  });
  assert.ok(emptyErrors.parentName);
  assert.ok(emptyErrors.parentPhone);
  assert.ok(emptyErrors.parentEmail);
  assert.ok(emptyErrors.childName);

  const validErrors = validateRegistrationForm({
    parentName: "أحمد بوعلي",
    parentPhone: "0555 12 34 56",
    parentEmail: "parent@example.com",
    childName: "أميرة",
    childAge: "8",
    preferredLevel: "",
    notes: "",
  });
  assert.deepEqual(validErrors, {});
});

test("buildFaqItems renders 8 factual items, uses levels maxStudents/prices, and gates psychological follow-up on remote CMS", () => {
  const devItems = buildFaqItems({
    cms: SAFE_LANDING_DEFAULTS,
    levels: [],
    school: null,
    hasRemoteCms: false,
    isProd: false,
  });
  assert.equal(devItems.length, 8);
  assert.ok(devItems.find((i) => i.id === "shy-child")?.answer.includes("{{psychological_support_claim}}"));

  const prodDefaultItems = buildFaqItems({
    cms: SAFE_LANDING_DEFAULTS,
    levels: [],
    school: null,
    hasRemoteCms: false,
    isProd: true,
  });
  assert.equal(prodDefaultItems.length, 8);
  assert.equal(
    prodDefaultItems.some((item) => item.answer.includes("{{") || containsPlaceholder(item.answer)),
    false,
  );
  assert.ok(prodDefaultItems.find((i) => i.id === "age-suitability")?.answer.includes("7 إلى 13"));
  assert.ok(prodDefaultItems.find((i) => i.id === "group-size")?.answer.includes("12"));
  assert.ok(prodDefaultItems.find((i) => i.id === "certificate")?.answer.includes("شهادة إتمام المستوى من المركز"));
  assert.ok(prodDefaultItems.find((i) => i.id === "fees-process")?.answer.includes("سجّل وسنتواصل معكم"));
  assert.equal(prodDefaultItems.find((i) => i.id === "shy-child")?.answer.includes("نفسية"), false);

  const prodWithCmsAndLevels = buildFaqItems({
    cms: deepMergeLandingSettings(SAFE_LANDING_DEFAULTS, {
      method: {
        ...SAFE_LANDING_DEFAULTS.method,
        points: ["متابعة نفسية أسبوعية داخل المركز"],
      },
    }),
    levels: [
      {
        id: 1,
        name: "Starter",
        price: 3500,
        groups: [{ id: 10, maxStudents: 12 }],
      },
    ],
    school: { phone: "0555123456", email: "info@kidspeak.test" },
    hasRemoteCms: true,
    isProd: true,
  });
  assert.equal(prodWithCmsAndLevels.length, 8);
  assert.equal(prodWithCmsAndLevels.some((i) => i.answer.includes("{{")), false);
  assert.ok(prodWithCmsAndLevels.find((i) => i.id === "shy-child")?.answer.includes("متابعة نفسية"));
  assert.ok(prodWithCmsAndLevels.find((i) => i.id === "group-size")?.answer.includes("12"));
  assert.ok(prodWithCmsAndLevels.find((i) => i.id === "fees-process")?.answer.includes("بطاقة المستوى"));
  assert.ok(prodWithCmsAndLevels.find((i) => i.id === "contact-channels")?.answer.includes("0555123456"));
});

test("resolveConsistentLandingData supports CMS hero.badges overrides and syncs live maxStudents across every section", () => {
  const cmsWithCustomBadges = parseLandingV3Response({
    data: {
      hero: {
        badges: {
          ageRange: "8–12 سنة",
          groupSize: "حتى 10 طفلاً في الفوج",
          certificate: "شهادة خاصة من المركز",
        },
      },
    },
  }).settings;

  const withoutLevels = resolveConsistentLandingData(cmsWithCustomBadges, []);
  assert.equal(withoutLevels.heroBadges.ageRange, "8–12 سنة");
  assert.equal(withoutLevels.heroBadges.groupSize, "حتى 10 طفلاً في الفوج");
  assert.equal(withoutLevels.heroVisualGroupSize, "حتى 10 طفلاً");
  assert.equal(withoutLevels.heroBadges.certificate, "شهادة خاصة من المركز");

  // When levels returns maxStudents = 9, every section reflects 9 and never 12 or 10
  const withLiveLevels = resolveConsistentLandingData(SAFE_LANDING_DEFAULTS, [
    { id: 1, name: "Level 1", groups: [{ id: 11, maxStudents: 9 }] },
  ]);
  assert.equal(withLiveLevels.heroBadges.groupSize, "حتى 9 طفلاً في الفوج");
  assert.equal(withLiveLevels.heroVisualGroupSize, "حتى 9 طفلاً");
  assert.ok(withLiveLevels.cms.hero.subtitle.includes("حتى 9 طفلاً"));
  assert.equal(withLiveLevels.cms.hero.subtitle.includes("12"), false);
  assert.equal(
    withLiveLevels.cms.method.points.some((p) => p.includes("12")),
    false,
  );
  assert.ok(
    withLiveLevels.cms.method.points.some((p) => p.includes("حتى 9 طفلاً في الفوج")),
  );
  assert.equal(
    withLiveLevels.cms.differentiators.items.some(
      (item) => item.title.includes("12") || item.body.includes("12"),
    ),
    false,
  );

  // Mixed maxStudents across groups produces consistent range everywhere
  const mixedSummary = resolveGroupSizeFromLevels([
    { id: 1, groups: [{ maxStudents: 8 }, { maxStudents: 10 }] },
  ]);
  assert.equal(mixedSummary?.badgeLabel, "8–10 طفلاً في الفوج");
  assert.equal(mixedSummary?.shortLabel, "8–10 طفلاً");
});


