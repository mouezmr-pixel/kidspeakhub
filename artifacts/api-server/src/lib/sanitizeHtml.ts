import createDOMPurify from "dompurify";
import { JSDOM } from "jsdom";

const { window } = new JSDOM("");
const DOMPurify = createDOMPurify(window as unknown as Parameters<typeof createDOMPurify>[0]);

const ALLOWED_TAGS = [
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "br", "hr",
  "strong", "b", "em", "i", "u", "s", "sub", "sup",
  "ul", "ol", "li",
  "blockquote", "pre", "code",
  "a", "img",
  "div", "span",
  "table", "thead", "tbody", "tr", "th", "td",
];

const ALLOWED_ATTR = [
  "href", "target", "rel",
  "src", "alt", "title", "width", "height",
  "class", "dir",
];

const SAFE_URL_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

export function sanitizeSafeUrl(raw: unknown): string {
  if (typeof raw !== "string") return "#";
  const trimmed = raw.trim();
  if (!trimmed) return "#";

  // Allow relative paths and in-page anchors (block protocol-relative //)
  if ((trimmed.startsWith("/") && !trimmed.startsWith("//")) || trimmed.startsWith("#")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (SAFE_URL_PROTOCOLS.has(parsed.protocol.toLowerCase())) {
      return trimmed;
    }
    return "#";
  } catch {
    return "#";
  }
}

export function sanitizeHtmlServer(dirty: unknown): string {
  if (typeof dirty !== "string") return "";
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "input", "textarea", "select", "svg", "math"],
    FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover", "onfocus", "onblur", "style"],
  });
}

function sanitizeSectionObject(section: unknown): unknown {
  if (!section || typeof section !== "object") return section;
  const s = section as Record<string, unknown>;
  const data = s.data && typeof s.data === "object" ? { ...(s.data as Record<string, unknown>) } : s.data;

  if (data && typeof data === "object") {
    const d = data as Record<string, unknown>;
    if (s.type === "text") {
      if (typeof d.contentEn === "string") d.contentEn = sanitizeHtmlServer(d.contentEn);
      if (typeof d.contentAr === "string") d.contentAr = sanitizeHtmlServer(d.contentAr);
    }
    if (typeof d.ctaLink === "string") {
      d.ctaLink = sanitizeSafeUrl(d.ctaLink);
    }
    if (typeof d.buttonLink === "string") {
      d.buttonLink = sanitizeSafeUrl(d.buttonLink);
    }
  }

  return { ...s, data };
}

export function sanitizePageContentValue(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as { sections?: unknown[] };
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.sections)) {
        return JSON.stringify({
          ...parsed,
          sections: parsed.sections.map(sanitizeSectionObject),
        });
      }
    } catch {
      // Not valid JSON — fall through and sanitize as HTML
    }
  }

  return sanitizeHtmlServer(raw);
}

export function sanitizeCmsSettingPayload(key: string, body: unknown): unknown {
  if (key === "our_method" && body && typeof body === "object" && !Array.isArray(body)) {
    const obj = body as Record<string, unknown>;
    if (Array.isArray(obj.sections)) {
      return {
        ...obj,
        sections: obj.sections.map(sanitizeSectionObject),
      };
    }
  }
  return body;
}
