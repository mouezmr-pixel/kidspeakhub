import {
  useEffect,
  useRef,
  type Dispatch,
  type FocusEvent,
  type SetStateAction,
} from "react";
import {
  PiArrowLeft,
  PiChatCircleDots,
  PiCheckCircle,
  PiPhone,
  PiSparkle,
  PiWhatsappLogo,
} from "react-icons/pi";
import type { LandingSettings } from "@/types/landing-settings";
import {
  DISPLAY_FONT,
  FOCUS_RING,
  MOTION,
  SHADOWS,
  TEXT_STYLES,
} from "../landing-tokens";
import {
  formatPhoneHref,
  formatWhatsAppUrl,
  type PublicSchoolContactLike,
  type RegistrationFormErrors,
} from "../landing-utils";
import { BidiText } from "./BidiText";
import {
  DoodleSquiggle,
  DoodleStar,
  SectionHeading,
  StickerBadge,
} from "./CreativeElements";

export interface RegisterFormState {
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  childName: string;
  childAge: string;
  preferredLevel: string;
  notes: string;
}

interface LandingCtaBannerProps {
  ctaBanner: LandingSettings["ctaBanner"];
  onPrimaryCta: () => void;
}

export function LandingCtaBanner({
  ctaBanner,
  onPrimaryCta,
}: LandingCtaBannerProps) {
  return (
    <section
      aria-label="دعوة للتسجيل"
      className="relative bg-[#FFFBF2] px-4 sm:px-6 py-12 sm:py-16 overflow-x-clip"
    >
      <div
        className={`relative max-w-4xl mx-auto rounded-[2rem] border-2 border-[#002786] bg-[#002786] text-[#FFFBF2] p-6 sm:p-12 text-center ${SHADOWS.stickerOrangeLg} overflow-hidden`}
      >
        <DoodleStar className="hidden sm:block absolute top-4 start-6 w-8 h-8 text-[#FFB500]" />
        <DoodleStar className="hidden sm:block absolute bottom-4 end-6 w-7 h-7 text-[#FFFBF2]/35" />

        <div className="relative flex flex-col items-center gap-4">
          <StickerBadge
            tone="orange"
            tilt="left"
            icon={
              <PiSparkle
                className="w-4 h-4 text-[#002786] shrink-0"
                aria-hidden="true"
              />
            }
          >
            ابدأ من الحصة الأولى
          </StickerBadge>

          <h2 className={`${TEXT_STYLES["heading-2"]} text-white`}>
            <BidiText text={ctaBanner.title} />
          </h2>

          <p className={`${TEXT_STYLES["title-2"]} text-[#FFFBF2]/90 max-w-xl`}>
            <BidiText text={ctaBanner.subtitle} />
          </p>

          <DoodleSquiggle className="w-20 h-4 text-[#FFB500]/75" />

          <button
            type="button"
            onClick={onPrimaryCta}
            className={`mt-1 inline-flex items-center justify-center gap-2.5 min-h-[48px] px-7 py-3.5 rounded-2xl bg-[#FFB500] hover:bg-[#FFC42E] active:bg-[#FFC42E] text-[#002786] border-2 border-[#FFFBF2] ${SHADOWS.ctaSm} hover:-translate-y-0.5 active:translate-y-[2px] ${TEXT_STYLES["button-lg"]} ${MOTION.hover} ${FOCUS_RING} focus-visible:ring-[#FFB500] focus-visible:ring-offset-[#002786]`}
          >
            <span>{ctaBanner.buttonText}</span>
            <PiArrowLeft className="w-5 h-5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
  );
}

interface LandingRegisterSectionProps {
  register: LandingSettings["register"];
  levels: any[];
  form: RegisterFormState;
  setForm: Dispatch<SetStateAction<RegisterFormState>>;
  errors?: RegistrationFormErrors;
  onClearFieldError?: (field: keyof RegistrationFormErrors) => void;
  submitting: boolean;
  submittedSuccess?: boolean;
  submitError?: string | null;
  onResetSuccess?: () => void;
  school?: PublicSchoolContactLike | null;
  primaryCtaText?: string;
  onSubmit: () => void;
  onSectionVisibilityChange?: (visible: boolean) => void;
}

function scrollFocusedFieldIntoView(
  e: FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
) {
  if (typeof window === "undefined") return;
  const target = e.currentTarget;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  window.setTimeout(() => {
    target.scrollIntoView({
      block: "center",
      behavior: reduced ? "auto" : "smooth",
    });
  }, 220);
}

export function LandingRegisterSection({
  register,
  levels,
  form,
  setForm,
  errors = {},
  onClearFieldError,
  submitting,
  submittedSuccess = false,
  submitError = null,
  onResetSuccess,
  school,
  primaryCtaText = "سجّل طفلك الآن",
  onSubmit,
  onSectionVisibilityChange,
}: LandingRegisterSectionProps) {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        onSectionVisibilityChange?.(entry.isIntersecting);
      },
      { threshold: 0.05 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [onSectionVisibilityChange]);

  const phoneHref = formatPhoneHref(school?.phone || school?.phone2);
  const whatsappUrl = formatWhatsAppUrl(school?.whatsapp || school?.phone);
  const hasDirectContact = Boolean(phoneHref || whatsappUrl);

  return (
    <section
      ref={sectionRef}
      id="register"
      aria-labelledby="register-heading"
      className="relative scroll-mt-24 sm:scroll-mt-28 bg-[#FFF6E5] border-t-2 border-[#002786]/10 px-4 sm:px-6 pt-14 pb-12 sm:pt-24 sm:pb-16 overflow-x-clip"
    >
      {/* Subtle warm radial glow */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_25%,rgba(255,181,0,0.16),transparent_48%),radial-gradient(ellipse_at_80%_75%,rgba(0,39,134,0.06),transparent_48%)] pointer-events-none"
      />

      <div className="relative max-w-2xl mx-auto">
        <DoodleStar className="hidden sm:block absolute -top-2 end-2 w-8 h-8 text-[#B85000]" />

        <SectionHeading
          titleId="register-heading"
          badge="التسجيل"
          badgeIcon={
            <PiChatCircleDots
              className="w-4 h-4 text-[#B85000] shrink-0"
              aria-hidden="true"
            />
          }
          title={register.title}
          subtitle={<BidiText text={register.subtitle} />}
        />

        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
          className={`rounded-[2rem] border-2 border-[#002786] bg-white p-5 sm:p-8 ${SHADOWS.stickerOrangeLg} space-y-4`}
        >
          {submittedSuccess && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-2xl border-2 border-[#002786] bg-[#FEF3C7] p-4 flex items-start gap-3"
            >
              <PiCheckCircle
                className="w-6 h-6 text-[#B85000] shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="flex-1 space-y-1">
                <p className={`${DISPLAY_FONT} text-base font-bold text-[#002786]`}>
                  تم استلام طلب التسجيل بنجاح
                </p>
                <p className="text-sm text-[#334155] leading-relaxed">
                  شكراً لتواصلك مع كيدسبيك. سيتصل بك فريقنا قريباً لتأكيد التفاصيل المناسبة لطفلك.
                </p>
              </div>
              {onResetSuccess && (
                <button
                  type="button"
                  onClick={onResetSuccess}
                  className={`min-h-[44px] px-3 py-1.5 rounded-xl text-xs font-bold text-[#002786] underline underline-offset-4 ${FOCUS_RING}`}
                >
                  طلب جديد
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <WarmField
              id="reg-parent-name"
              label="اسم الولي *"
              value={form.parentName}
              error={errors.parentName}
              autoComplete="name"
              enterKeyHint="next"
              onChange={(v) => {
                onClearFieldError?.("parentName");
                setForm((f) => ({ ...f, parentName: v }));
              }}
              placeholder="مثال: أحمد بوعلي"
            />
            <WarmField
              id="reg-parent-phone"
              label="رقم الهاتف *"
              value={form.parentPhone}
              error={errors.parentPhone}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              enterKeyHint="next"
              dir="ltr"
              onChange={(v) => {
                onClearFieldError?.("parentPhone");
                setForm((f) => ({ ...f, parentPhone: v }));
              }}
              placeholder="0555 123 456"
            />
          </div>

          <WarmField
            id="reg-parent-email"
            label="البريد الإلكتروني"
            value={form.parentEmail}
            error={errors.parentEmail}
            type="email"
            inputMode="email"
            autoComplete="email"
            enterKeyHint="next"
            dir="ltr"
            onChange={(v) => {
              onClearFieldError?.("parentEmail");
              setForm((f) => ({ ...f, parentEmail: v }));
            }}
            placeholder="example@email.com"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <WarmField
              id="reg-child-name"
              label="اسم الطفل *"
              value={form.childName}
              error={errors.childName}
              autoComplete="off"
              enterKeyHint="next"
              onChange={(v) => {
                onClearFieldError?.("childName");
                setForm((f) => ({ ...f, childName: v }));
              }}
              placeholder="مثال: أميرة"
            />
            <WarmField
              id="reg-child-age"
              label="سن الطفل"
              value={form.childAge}
              inputMode="numeric"
              autoComplete="off"
              enterKeyHint="next"
              onChange={(v) => setForm((f) => ({ ...f, childAge: v }))}
              placeholder="مثال: 9 سنوات"
            />
          </div>

          {levels.length > 0 && (
            <div>
              <label
                htmlFor="reg-preferred-level"
                className="block text-sm font-bold mb-1.5 text-[#002786]"
              >
                المستوى المُفضَّل
              </label>
              <select
                id="reg-preferred-level"
                value={form.preferredLevel}
                onFocus={scrollFocusedFieldIntoView}
                onChange={(e) =>
                  setForm((f) => ({ ...f, preferredLevel: e.target.value }))
                }
                className={`w-full min-h-[48px] px-4 py-3 rounded-xl text-base bg-[#FFFBF2] border-2 border-[#002786]/25 focus:border-[#002786] text-[#002786] outline-none ${MOTION.hover} ${FOCUS_RING}`}
              >
                <option value="">اختر مستوى…</option>
                {levels.map((lv: any) => (
                  <option key={lv.id} value={lv.nameAr || lv.name}>
                    {lv.nameAr || lv.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label
              htmlFor="reg-notes"
              className="block text-sm font-bold mb-1.5 text-[#002786]"
            >
              ملاحظات إضافية
            </label>
            <textarea
              id="reg-notes"
              value={form.notes}
              onFocus={scrollFocusedFieldIntoView}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              rows={3}
              enterKeyHint="done"
              placeholder="أيُّ معلومات تريد مشاركتها"
              className={`w-full min-h-[96px] px-4 py-3 rounded-xl text-base bg-[#FFFBF2] border-2 border-[#002786]/25 focus:border-[#002786] text-[#002786] placeholder:text-[#475569] outline-none resize-none ${MOTION.hover} ${FOCUS_RING}`}
            />
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-xl border-2 border-[#B91C1C] bg-[#FEF2F2] px-4 py-3 text-sm font-semibold text-[#991B1B]"
            >
              {submitError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className={`w-full min-h-[52px] px-5 py-3.5 rounded-2xl bg-[#FFB500] hover:bg-[#FFC42E] active:bg-[#FFC42E] text-[#002786] border-2 border-[#002786] ${SHADOWS.cta} hover:-translate-y-0.5 active:translate-y-[3px] disabled:opacity-60 ${DISPLAY_FONT} text-lg font-bold ${MOTION.hover} ${FOCUS_RING}`}
          >
            {submitting ? "جاري الإرسال…" : primaryCtaText}
          </button>

          <p className="text-center text-xs sm:text-sm text-[#475569] leading-relaxed">
            بإرسال هذه الاستمارة نجمع البيانات المُدخَلة (اسم الولي، رقم الهاتف، واسم الطفل، مع الحقول الاختيارية إن أُضيفت) وتُستخدَم فقط للتواصل معكم بخصوص التسجيل.
          </p>

          {hasDirectContact && (
            <div className="pt-3 border-t-2 border-[#002786]/10 space-y-2.5">
              <p className="text-center text-sm font-semibold text-[#334155]">
                أو تواصل معنا مباشرة:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {phoneHref && (
                  <a
                    href={phoneHref}
                    className={`min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border-2 border-[#002786] bg-[#FFFBF2] hover:bg-[#FEF3C7] active:scale-[0.98] text-[#002786] ${TEXT_STYLES["button-md"]} ${MOTION.hover} ${FOCUS_RING}`}
                  >
                    <PiPhone className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>اتصال هاتفي مباشر</span>
                  </a>
                )}
                {whatsappUrl && (
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={`min-h-[48px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-2xl border-2 border-[#002786] bg-[#002786] hover:bg-[#001858] active:scale-[0.98] text-[#FFB500] ${TEXT_STYLES["button-md"]} ${MOTION.hover} ${FOCUS_RING}`}
                  >
                    <PiWhatsappLogo className="w-5 h-5 shrink-0" aria-hidden="true" />
                    <span>تواصل عبر واتساب</span>
                  </a>
                )}
              </div>
            </div>
          )}
        </form>
      </div>
    </section>
  );
}

function WarmField({
  id,
  label,
  value,
  error,
  onChange,
  placeholder,
  type = "text",
  inputMode,
  autoComplete,
  enterKeyHint,
  dir,
}: {
  id: string;
  label: string;
  value: string;
  error?: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  inputMode?: "text" | "tel" | "email" | "numeric";
  autoComplete?: string;
  enterKeyHint?: "next" | "done" | "send";
  dir?: "rtl" | "ltr";
}) {
  const errorId = `${id}-error`;
  return (
    <div>
      <label
        htmlFor={id}
        className="block text-sm font-bold mb-1.5 text-[#002786]"
      >
        {label}
      </label>
      <input
        id={id}
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        enterKeyHint={enterKeyHint}
        dir={dir}
        value={value}
        aria-invalid={error ? "true" : undefined}
        aria-describedby={error ? errorId : undefined}
        onFocus={scrollFocusedFieldIntoView}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full min-h-[48px] px-4 py-3 rounded-xl text-base bg-[#FFFBF2] border-2 ${
          error ? "border-[#B91C1C]" : "border-[#002786]/25 focus:border-[#002786]"
        } text-[#002786] placeholder:text-[#475569] outline-none ${MOTION.hover} ${FOCUS_RING} ${
          dir === "ltr" ? "text-right placeholder:text-right" : ""
        }`}
      />
      {error && (
        <p
          id={errorId}
          role="alert"
          className="mt-1.5 text-sm font-semibold text-[#B91C1C]"
        >
          {error}
        </p>
      )}
    </div>
  );
}
