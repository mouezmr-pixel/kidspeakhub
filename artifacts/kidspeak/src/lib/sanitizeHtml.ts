import createDOMPurify, { type WindowLike } from "dompurify";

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

const FORBID_TAGS = ["script", "style", "iframe", "object", "embed", "form", "input", "textarea", "select", "svg", "math"];
const FORBID_ATTR = ["onerror", "onload", "onclick", "onmouseover", "onfocus", "onblur", "style"];
const SAFE_URL_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

let cachedPurifier: ReturnType<typeof createDOMPurify> | null = null;

function getBrowserPurifier(): ReturnType<typeof createDOMPurify> | null {
  if (cachedPurifier) return cachedPurifier;
  if (typeof window === "undefined") return null;
  cachedPurifier = createDOMPurify(window as unknown as WindowLike);
  return cachedPurifier;
}

export function createHtmlSanitizer(win: WindowLike) {
  const purifier = createDOMPurify(win);
  return (dirty: unknown): string => sanitizeHtmlWithPurifier(dirty, purifier);
}

export function sanitizeHtmlWithPurifier(
  dirty: unknown,
  purifier: { sanitize: (source: string, cfg: Record<string, unknown>) => string } | null,
): string {
  if (typeof dirty !== "string" || !dirty) return "";
  if (!purifier) return "";
  return purifier.sanitize(dirty, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS,
    FORBID_ATTR,
  });
}

export function sanitizeHtml(dirty: unknown): string {
  return sanitizeHtmlWithPurifier(dirty, getBrowserPurifier());
}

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
