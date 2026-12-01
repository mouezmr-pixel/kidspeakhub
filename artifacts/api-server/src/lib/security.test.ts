import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeHtmlServer,
  sanitizeSafeUrl,
  sanitizePageContentValue,
  sanitizeCmsSettingPayload,
} from "./sanitizeHtml";
import { KeyedRateLimiter } from "./rateLimit";
import { PUBLIC_CMS_SETTINGS_ALLOWLIST, isPublicCmsSettingKeyAllowed } from "../routes/cms";

test("sanitizeHtmlServer strips <script>, event handlers (onerror), and javascript: links", () => {
  const dirty = [
    `<p>Hello</p>`,
    `<script>alert('xss')</script>`,
    `<img src="x" onerror="alert(1)">`,
    `<a href="javascript:alert(2)" onclick="alert(3)">Click</a>`,
    `<svg onload="alert(4)"></svg>`,
    `<a href="https://kidspeak.dz/enroll">Enroll</a>`,
  ].join("");

  const clean = sanitizeHtmlServer(dirty);

  assert.match(clean, /<p>Hello<\/p>/);
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /onerror/i);
  assert.doesNotMatch(clean, /onclick/i);
  assert.doesNotMatch(clean, /onload/i);
  assert.doesNotMatch(clean, /javascript:/i);
  assert.doesNotMatch(clean, /<svg/i);
  assert.match(clean, /href="https:\/\/kidspeak\.dz\/enroll"/);
});

test("sanitizeSafeUrl blocks javascript:, vbscript:, data:, and protocol-relative // URLs", () => {
  assert.equal(sanitizeSafeUrl("javascript:alert(1)"), "#");
  assert.equal(sanitizeSafeUrl("  JaVaScRiPt:alert(1) "), "#");
  assert.equal(sanitizeSafeUrl("data:text/html,<script>alert(1)</script>"), "#");
  assert.equal(sanitizeSafeUrl("vbscript:msgbox(1)"), "#");
  assert.equal(sanitizeSafeUrl("//evil.example/phish"), "#");

  assert.equal(sanitizeSafeUrl("/our-method"), "/our-method");
  assert.equal(sanitizeSafeUrl("#register"), "#register");
  assert.equal(sanitizeSafeUrl("https://kidspeak.dz"), "https://kidspeak.dz");
  assert.equal(sanitizeSafeUrl("tel:+213555000000"), "tel:+213555000000");
});

test("sanitizePageContentValue sanitizes both raw HTML and JSON sections payloads", () => {
  const rawDirty = `<h2>About</h2><script>steal()</script><img src="a.jpg" onerror="alert(1)">`;
  const rawClean = sanitizePageContentValue(rawDirty);
  assert.match(rawClean, /<h2>About<\/h2>/);
  assert.doesNotMatch(rawClean, /<script|onerror/i);

  const jsonDirty = JSON.stringify({
    sections: [
      {
        id: "1",
        type: "hero",
        data: {
          titleEn: "Welcome",
          ctaLink: "javascript:alert(1)",
        },
      },
      {
        id: "2",
        type: "text",
        data: {
          contentEn: `<p>Body</p><img src=x onerror=alert(1)><a href="javascript:void(0)">bad</a>`,
          contentAr: `<p>نص</p><script>alert(1)</script>`,
        },
      },
      {
        id: "3",
        type: "cta",
        data: {
          buttonLink: "https://kidspeak.dz/contact",
        },
      },
    ],
  });

  const parsedClean = JSON.parse(sanitizePageContentValue(jsonDirty));
  assert.equal(parsedClean.sections[0].data.ctaLink, "#");
  assert.doesNotMatch(parsedClean.sections[1].data.contentEn, /onerror|javascript:/i);
  assert.doesNotMatch(parsedClean.sections[1].data.contentAr, /<script/i);
  assert.match(parsedClean.sections[1].data.contentAr, /<p>نص<\/p>/);
  assert.equal(parsedClean.sections[2].data.buttonLink, "https://kidspeak.dz/contact");
});

test("sanitizeCmsSettingPayload sanitizes our_method HTML without altering plain-text landing_v3", () => {
  const plainLanding = { hero: { headline: "Kids & Teens English" } };
  assert.deepEqual(sanitizeCmsSettingPayload("landing_v3", plainLanding), plainLanding);

  const methodDirty = {
    sections: [
      {
        id: "s1",
        type: "text",
        data: {
          contentEn: `<p>Step 1</p><script>evil()</script>`,
          ctaLink: "javascript:alert(1)",
        },
      },
    ],
  };
  const methodClean = sanitizeCmsSettingPayload("our_method", methodDirty) as typeof methodDirty;
  assert.doesNotMatch(methodClean.sections[0].data.contentEn, /<script/i);
  assert.equal(methodClean.sections[0].data.ctaLink, "#");
});

test("KeyedRateLimiter enforces window cap, resets after window, and prunes expired entries", () => {
  const limiter = new KeyedRateLimiter({ windowMs: 1_000, max: 2, maxEntries: 3 });
  assert.equal(limiter.consume("ip:1", 100).allowed, true);
  assert.equal(limiter.consume("ip:1", 200).allowed, true);
  assert.equal(limiter.consume("ip:1", 300).allowed, false);

  // Window expires at 1100
  assert.equal(limiter.consume("ip:1", 1100).allowed, true);

  // Prune expired buckets
  limiter.consume("ip:2", 1100);
  limiter.consume("ip:3", 1100);
  const removed = limiter.prune(2500);
  assert.equal(removed, 3);
  assert.equal(limiter.size(), 0);
});

test("CMS public allowlist excludes internal __storage_upload keys and unknown keys", () => {
  assert.equal(PUBLIC_CMS_SETTINGS_ALLOWLIST.has("landing_v3"), true);
  assert.equal(PUBLIC_CMS_SETTINGS_ALLOWLIST.has("programs_display_v1"), true);
  assert.equal(isPublicCmsSettingKeyAllowed("landing_v3"), true);
  assert.equal(isPublicCmsSettingKeyAllowed("landing_v2"), true);
  assert.equal(isPublicCmsSettingKeyAllowed("programs_display_v1"), true);
  assert.equal(isPublicCmsSettingKeyAllowed("hero"), true);
  assert.equal(isPublicCmsSettingKeyAllowed("our_method"), true);

  assert.equal(isPublicCmsSettingKeyAllowed("__storage_upload:/objects/uploads/abc"), false);
  assert.equal(isPublicCmsSettingKeyAllowed("__internal"), false);
  assert.equal(isPublicCmsSettingKeyAllowed("secret_config"), false);
});
