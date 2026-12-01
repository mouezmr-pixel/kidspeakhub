import { Router, type Request, type Response } from "express";
import { requireAuth, type AuthUser } from "../middlewares/auth";
import { anthropic } from "@workspace/integrations-anthropic-ai";
import { KeyedRateLimiter } from "../lib/rateLimit";
import { logger } from "../lib/logger";

const router = Router();

const STAFF_AI_CHAT_ROLES = new Set<string>([
  "admin",
  "teacher",
  "psychologist",
  "accountant",
  "branch_manager",
  "receptionist",
  "marketer",
  "designer",
  "photographer",
]);

const MAX_MESSAGE_CHARS = 4_000;

const aiChatHourlyLimiter = new KeyedRateLimiter({
  windowMs: 60 * 60_000,
  max: 20,
});

const aiChatDailyLimiter = new KeyedRateLimiter({
  windowMs: 24 * 60 * 60_000,
  max: 100,
});

const SYSTEM_PROMPT = `أنت مساعد ذكي لإدارة مدرسة KidSpeak لتعليم اللغة الإنجليزية في الجزائر. تساعد الإداريين والأساتذة والموظفين في إدارة التلاميذ والمدفوعات والجداول والتقارير. تجيب دائماً بالعربية بشكل موجز ومفيد. إذا سُئلت عن بيانات حقيقية لا تعرفها، اقترح أين يمكن إيجادها في المنصة. لا تستخدم تنسيق markdown في إجاباتك.`;

// POST /ai/chat — stateless chat (history sent by client)
router.post("/ai/chat", requireAuth, async (req: Request, res: Response): Promise<void> => {
  const user = (req as Request & { user: AuthUser }).user;
  if (!user || user.role === "parent" || !STAFF_AI_CHAT_ROLES.has(user.role)) {
    res.status(403).json({ error: "غير مصرح لك بالوصول إلى المساعد الذكي" });
    return;
  }

  const rawMessages = (req.body as { messages?: unknown })?.messages;
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    res.status(400).json({ error: "messages array is required" });
    return;
  }

  const last10Raw = rawMessages.slice(-10);
  const validatedMessages: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const item of last10Raw) {
    if (!item || typeof item !== "object") {
      res.status(400).json({ error: "Invalid message item" });
      return;
    }
    const { role, content } = item as { role?: unknown; content?: unknown };
    if (role !== "user" && role !== "assistant") {
      res.status(400).json({ error: "Invalid message role" });
      return;
    }
    if (typeof content !== "string" || content.trim().length === 0) {
      res.status(400).json({ error: "Message content must be a non-empty string" });
      return;
    }
    if (content.length > MAX_MESSAGE_CHARS) {
      res.status(400).json({ error: `Message exceeds maximum length of ${MAX_MESSAGE_CHARS} characters` });
      return;
    }
    validatedMessages.push({ role, content: content.trim() });
  }

  const userKey = `user:${user.id}`;
  const hourly = aiChatHourlyLimiter.consume(userKey);
  if (!hourly.allowed) {
    const retryAfter = Math.max(1, Math.ceil((hourly.resetAt - Date.now()) / 1000));
    res.setHeader("Retry-After", String(retryAfter));
    res.status(429).json({ error: "Hourly AI chat rate limit reached. Please try again later." });
    return;
  }

  const daily = aiChatDailyLimiter.consume(userKey);
  if (!daily.allowed) {
    const retryAfter = Math.max(1, Math.ceil((daily.resetAt - Date.now()) / 1000));
    res.setHeader("Retry-After", String(retryAfter));
    res.status(429).json({ error: "Daily AI chat quota reached. Please try again tomorrow." });
    return;
  }

  if (!anthropic) {
    res.status(503).json({ error: "AI integration not configured" });
    return;
  }

  try {
    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 8192,
      system: SYSTEM_PROMPT,
      messages: validatedMessages,
    });

    const content = response.content[0];
    const text = content && content.type === "text" ? content.text : "";
    res.json({ reply: text });
  } catch (err) {
    logger.error({ err, userId: user.id }, "AI chat request failed");
    res.status(500).json({ error: "AI assistant is temporarily unavailable. Please try again later." });
  }
});

export default router;
