import { type Request, type CookieOptions } from "express";

function isAiStudioPreviewEnv(): boolean {
  return process.env.AISTUDIO_PREVIEW === "true";
}

function isHttpsRequest(req?: Request): boolean {
  if (process.env.NODE_ENV === "production") return true;
  if (!req) return false;
  return req.secure || req.get("x-forwarded-proto") === "https";
}

/**
 * Cookie attributes for `session_token`:
 * - Standard / production: `sameSite: "lax"`, `secure: NODE_ENV === "production"`
 * - AI Studio iframe preview (explicit `AISTUDIO_PREVIEW=true` over HTTPS): `sameSite: "none"`, `secure: true`
 * Identical options MUST be passed to both `res.cookie` and `res.clearCookie`.
 */
export function getSessionCookieOptions(req?: Request): CookieOptions {
  const aiStudioPreview = isAiStudioPreviewEnv() && isHttpsRequest(req);
  if (aiStudioPreview) {
    return {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      path: "/",
    };
  }

  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  };
}
