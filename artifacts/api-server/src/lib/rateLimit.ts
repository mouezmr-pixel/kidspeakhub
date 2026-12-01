import type { Request, Response, NextFunction } from "express";

export interface RateLimitOptions {
  windowMs: number;
  max: number;
  keyPrefix?: string;
  keyGenerator?: (req: Request) => string;
  message?: string;
  maxEntries?: number;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

export class KeyedRateLimiter {
  private readonly buckets = new Map<string, BucketEntry>();
  private readonly windowMs: number;
  private readonly max: number;
  private readonly maxEntries: number;
  private opsSincePrune = 0;

  constructor(options: { windowMs: number; max: number; maxEntries?: number }) {
    this.windowMs = options.windowMs;
    this.max = options.max;
    this.maxEntries = options.maxEntries ?? 5_000;
  }

  consume(key: string, now = Date.now()): { allowed: boolean; remaining: number; resetAt: number } {
    this.opsSincePrune++;
    if (this.opsSincePrune >= 100 || this.buckets.size >= this.maxEntries) {
      this.prune(now);
      this.opsSincePrune = 0;
    }

    const existing = this.buckets.get(key);
    if (!existing || now >= existing.resetAt) {
      const resetAt = now + this.windowMs;
      this.buckets.set(key, { count: 1, resetAt });
      return { allowed: true, remaining: Math.max(0, this.max - 1), resetAt };
    }

    if (existing.count >= this.max) {
      return { allowed: false, remaining: 0, resetAt: existing.resetAt };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, this.max - existing.count),
      resetAt: existing.resetAt,
    };
  }

  prune(now = Date.now()): number {
    let removed = 0;
    for (const [k, entry] of this.buckets.entries()) {
      if (now >= entry.resetAt) {
        this.buckets.delete(k);
        removed++;
      }
    }
    while (this.buckets.size > this.maxEntries) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) break;
      this.buckets.delete(oldestKey);
      removed++;
    }
    return removed;
  }

  size(): number {
    return this.buckets.size;
  }

  reset(): void {
    this.buckets.clear();
    this.opsSincePrune = 0;
  }
}

export function createRateLimitMiddleware(options: RateLimitOptions) {
  const limiter = new KeyedRateLimiter({
    windowMs: options.windowMs,
    max: options.max,
    maxEntries: options.maxEntries,
  });
  const prefix = options.keyPrefix ? `${options.keyPrefix}:` : "";
  const message = options.message ?? "Too many requests. Please try again later.";

  return (req: Request, res: Response, next: NextFunction): void => {
    const rawKey = options.keyGenerator ? options.keyGenerator(req) : (req.ip || "unknown");
    const result = limiter.consume(`${prefix}${rawKey}`);
    if (!result.allowed) {
      const retryAfterSec = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({ error: message });
      return;
    }
    next();
  };
}

export function normalizePhoneForRateLimit(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/[\s\-().]+/g, "");
  const digitsOnly = cleaned.replace(/\D/g, "");
  if (digitsOnly.length < 4) return null;
  return cleaned.startsWith("+") ? `+${digitsOnly}` : digitsOnly;
}

export function createPhoneRateLimitMiddleware(options: {
  windowMs: number;
  max: number;
  keyPrefix: string;
  message?: string;
  maxEntries?: number;
  extractPhone?: (req: Request) => unknown;
}) {
  const limiter = new KeyedRateLimiter({
    windowMs: options.windowMs,
    max: options.max,
    maxEntries: options.maxEntries,
  });
  const message = options.message ?? "Too many requests for this phone number. Please try again later.";

  return (req: Request, res: Response, next: NextFunction): void => {
    const rawPhone = options.extractPhone
      ? options.extractPhone(req)
      : (req.body?.parentPhone ?? req.body?.phone);
    const normalized = normalizePhoneForRateLimit(rawPhone);
    if (!normalized) {
      next();
      return;
    }
    const result = limiter.consume(`${options.keyPrefix}:${normalized}`);
    if (!result.allowed) {
      const retryAfterSec = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({ error: message });
      return;
    }
    next();
  };
}
