import express, { type Express, type Request, type Response, type NextFunction } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  if (process.env.AISTUDIO_PREVIEW !== "true") {
    res.setHeader("X-Frame-Options", "DENY");
  }
  if (process.env.NODE_ENV === "production") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
}

app.use(securityHeadersMiddleware);

function getRequestHost(req: Request): string {
  const forwardedHost = req.get("x-forwarded-host");
  if (forwardedHost) {
    return forwardedHost.split(",")[0].trim().toLowerCase();
  }
  return (req.get("host") ?? "").trim().toLowerCase();
}

function getAllowedCorsOrigins(): string[] {
  const raw = [
    process.env.CORS_ALLOWED_ORIGINS ?? "",
    process.env.PRODUCTION_URL ?? "",
    process.env.APP_URL ?? "",
    process.env.FRONTEND_URL ?? "",
  ]
    .join(",")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  return [...new Set(raw)];
}

function isSameHostOrigin(origin: string, requestHost: string): boolean {
  if (!requestHost) return false;
  try {
    const parsed = new URL(origin);
    return parsed.host.toLowerCase() === requestHost;
  } catch {
    return false;
  }
}

function isAllowedOrigin(origin: string, requestHost?: string): boolean {
  const normalized = origin.trim().replace(/\/+$/, "");
  const allowedList = getAllowedCorsOrigins();
  if (allowedList.includes(normalized)) {
    return true;
  }

  if (requestHost && isSameHostOrigin(normalized, requestHost)) {
    return true;
  }

  if (
    process.env.NODE_ENV !== "production" &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(normalized)
  ) {
    return true;
  }

  if (
    process.env.ALLOW_AISTUDIO_PREVIEW_CORS === "true" &&
    (/^https:\/\/[^/]+\.run\.app$/i.test(normalized) || normalized === "https://aistudio.google.com")
  ) {
    return true;
  }

  return false;
}

function extractRefererOrigin(referer: string | undefined): string | null {
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function csrfOriginCheck(req: Request, res: Response, next: NextFunction): void {
  if (!MUTATING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const requestHost = getRequestHost(req);
  const originHeader = req.get("origin");
  const candidateOrigin = originHeader || extractRefererOrigin(req.get("referer"));

  if (!candidateOrigin) {
    res.status(403).json({ error: "CSRF protection: missing Origin or Referer header" });
    return;
  }

  if (!isAllowedOrigin(candidateOrigin, requestHost)) {
    res.status(403).json({ error: "CSRF protection: origin not allowed" });
    return;
  }

  next();
}

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(
  cors((req, callback) => {
    const origin = req.get("origin");
    if (!origin) {
      callback(null, { origin: true, credentials: true });
      return;
    }
    const requestHost = getRequestHost(req);
    if (isAllowedOrigin(origin, requestHost)) {
      callback(null, { origin: true, credentials: true });
      return;
    }
    callback(new Error("Not allowed by CORS"));
  }),
);
app.use(cookieParser(process.env.SESSION_SECRET?.trim() || undefined));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", csrfOriginCheck, router);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  logger.error({ err }, "Unhandled error");
  if (err.message === "Not allowed by CORS") {
    res.status(403).json({ error: "Origin not allowed" });
    return;
  }
  const message =
    process.env.NODE_ENV === "production"
      ? "Internal server error"
      : err.message || "Internal server error";
  res.status(500).json({ error: message });
});

export default app;
