# قائمة التحقق النهائية للنشر التجاري — Kidspeak Hub

دليل عملي ومختصر لتجهيز بيئة الإنتاج، ترحيل قاعدة البيانات، تأسيس المدير الأول، والتحقق من الجاهزية فور النشر.

---

## 1. المتغيرات البيئية والأسرار المطلوبة على الخادم

قم بضبط المتغيرات التالية في بيئة التشغيل الإنتاجية (انظر [`.env.example`](./.env.example)):

| المتغير | الحالة | الوصف / مثال |
|---|---|---|
| `NODE_ENV` | **إلزامي** | `production` |
| `PORT` | اختياري (افتراضي `3000`) | المنفذ الذي يستمع عليه الخادم (تحدده منصة الاستضافة غالباً) |
| `DATABASE_URL` | **إلزامي** | سلسلة اتصال PostgreSQL مثل `postgresql://user:pass@host:5432/kidspeak` |
| `DATABASE_PROVIDER` | **إلزامي** | `postgresql` |
| `SESSION_SECRET` | **إلزامي** | سلسلة عشوائية قوية لا تقل عن 32 حرفاً (`openssl rand -hex 32`) |
| `PRODUCTION_URL` | **موصى به بشدة** | الرابط الرسمي للمنصة مثل `https://app.kidspeak.dz` (لضبط CORS) |
| `CORS_ALLOWED_ORIGINS` | اختياري | نطاقات إضافية مسموحة مفصولة بفاصلة عند الحاجة |
| `VITE_SITE_URL` | موصى به وقت البناء | الرابط الرسمي لبناء الروابط القانونية (`canonical` و `og:image`) |
| `DEFAULT_BRANCH_ID` | اختياري | معرف الفرع الافتراضي في النشر أحادي الفرع |
| `LOG_LEVEL` | اختياري | `info` |
| `PUBLIC_OBJECT_SEARCH_PATHS` / `PRIVATE_OBJECT_DIR` | اختياري | مسارات التخزين السحابي عند تفعيله |
| `AI_INTEGRATIONS_ANTHROPIC_API_KEY` / `ANTHROPIC_API_KEY` | اختياري | لتفعيل المساعد الذكي للموظفين |
| `AI_INTEGRATIONS_OPENAI_API_KEY` / `AI_INTEGRATIONS_OPENAI_BASE_URL` | اختياري | لتفعيل مولد صفحات HTML بالذكاء الاصطناعي |
| `AISTUDIO_PREVIEW` / `ALLOW_MOCK_DB` / `ALLOW_AISTUDIO_PREVIEW_CORS` | **يجب أن تكون `false`** | مخصصة للمعاينة فقط ويجب تعطيلها في الإنتاج الفعلي |

> **تنبيه أمان:** يرفض الخادم الإقلاع تلقائياً في وضع `production` إذا كان `DATABASE_URL` مفقوداً أو كان `SESSION_SECRET` أقل من 32 حرفاً أو ذا قيمة افتراضية ضعيفة.

---

## 2. تجهيز قاعدة البيانات (`db:push`)

قبل تشغيل الخادم للمرة الأولى (أو بعد أي تحديث للمخطط)، نفّذ مزامنة الجداول مع PostgreSQL من جذر المشروع:

```bash
DATABASE_PROVIDER=postgresql DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DB_NAME" \
  bun run --cwd lib/db push:prod
```

*(أو عبر npm: `npm run push:prod --workspace=@workspace/db`)*.

---

## 3. إنشاء حساب المدير الأول (Primary Admin)

استخدم السكربت المخصص [`scripts/src/create-admin.ts`](./scripts/src/create-admin.ts) (يشترط كلمة مرور قوية من 10 أحرف على الأقل):

```bash
DATABASE_PROVIDER=postgresql DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/DB_NAME" \
ADMIN_EMAIL="director@kidspeak.dz" \
ADMIN_PASSWORD="ReplaceWithStrongPassword#2026" \
ADMIN_NAME="مدير الأكاديمية" \
  bun run --cwd scripts create-admin
```

*(يمكن أيضاً تمرير القيم كمعاملات سطر أوامر: `--email=... --password=... --name=...`)*.

---

## 4. بناء وتشغيل الإنتاج

من جذر المستودع:

```bash
# 1) بناء الواجهة الأمامية والخادم
NODE_ENV=production bun run --cwd artifacts/kidspeak build
bun run --cwd artifacts/api-server build

# (أو بالأمر الموحّد: npm run build)

# 2) تشغيل خادم الإنتاج
NODE_ENV=production node --enable-source-maps ./artifacts/api-server/dist/index.mjs

# (أو: npm start)
```

---

## 5. فحص الجاهزية بعد النشر مباشرة

1. **فحص الحياة السريع (Liveness):**
   ```bash
   curl -fsS https://your-domain.com/api/health
   ```
   المتوقع: `200 OK` مع JSON يحتوي `status: "ok"` و `uptime` و `timestamp`.

2. **فحص الجاهزية العميق وقاعدة البيانات (Readiness):**
   ```bash
   curl -fsS https://your-domain.com/api/health/ready
   ```
   المتوقع: `200 OK` مع `status: "ready"` و `database: "ok"` و `latencyMs`.
   *(في حال تعطل الاتصال بقاعدة البيانات يعيد `503 Service Unavailable` دون كشف أي تفاصيل سرية)*.

3. **فحص الترويسات الأمنية والجلسات:**
   ```bash
   curl -I https://your-domain.com/api/health
   ```
   تأكد من:
   - غياب ترويسة `X-Powered-By`.
   - وجود `X-Content-Type-Options: nosniff` و `X-Frame-Options: DENY` و `Strict-Transport-Security`.
   - تسجيل الدخول عبر `/login` بنجاح وتلقي كوكي `session_token` بسمتي `HttpOnly` و `Secure`.
