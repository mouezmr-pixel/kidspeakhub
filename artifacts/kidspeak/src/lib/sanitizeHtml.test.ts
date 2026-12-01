import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import type { WindowLike } from "dompurify";
import { createHtmlSanitizer, sanitizeSafeUrl } from "./sanitizeHtml";

test("client DOMPurify sanitizer strips script, onerror, and javascript: payloads", () => {
  const { window } = new JSDOM("");
  const sanitize = createHtmlSanitizer(window as unknown as WindowLike);

  const dirty = [
    `<h3>Method</h3>`,
    `<script>window.__pwned = true;</script>`,
    `<img src="invalid.png" onerror="alert('xss')" alt="photo">`,
    `<a href="javascript:alert('xss')">bad link</a>`,
    `<a href="/enroll">good link</a>`,
  ].join("");

  const clean = sanitize(dirty);

  assert.match(clean, /<h3>Method<\/h3>/);
  assert.match(clean, /<img[^>]+alt="photo"/);
  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /onerror/i);
  assert.doesNotMatch(clean, /javascript:/i);
  assert.match(clean, /href="\/enroll"/);
});

test("client sanitizeSafeUrl rejects javascript: and allows safe relative/http links", () => {
  assert.equal(sanitizeSafeUrl("javascript:alert(1)"), "#");
  assert.equal(sanitizeSafeUrl("data:text/html,xss"), "#");
  assert.equal(sanitizeSafeUrl("//attacker.tld"), "#");
  assert.equal(sanitizeSafeUrl("/"), "/");
  assert.equal(sanitizeSafeUrl("https://kidspeak.dz"), "https://kidspeak.dz");
});
