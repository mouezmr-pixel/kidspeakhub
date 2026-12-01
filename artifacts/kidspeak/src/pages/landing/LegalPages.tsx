/**
 * DRAFT — pending legal review before publishing.
 * Unconfirmed legal details (third-party processors, data-request contact,
 * enrollment terms, and governing law) are intentionally marked with
 * {{placeholders}} until reviewed and approved.
 */
import { Link } from "wouter";
import { PiArrowRight } from "react-icons/pi";
import {
  BODY_FONT,
  DISPLAY_FONT,
  FOCUS_RING,
  MOTION,
  SHADOWS,
  TEXT_STYLES,
} from "./landing-tokens";
import { BidiText } from "./components/BidiText";
import { Logo } from "./components/Logo";

export const LEGAL_HAS_PLACEHOLDERS = true;

function LegalLayout({
  title,
  badge,
  children,
}: {
  title: string;
  badge: string;
  children: React.ReactNode;
}) {
  return (
    <div
      dir="rtl"
      lang="ar"
      className={`min-h-[100dvh] bg-[#FFFBF2] text-[#002786] ${BODY_FONT} px-4 sm:px-6 py-10 sm:py-16`}
    >
      <div className="max-w-3xl mx-auto space-y-8">
        <header className="flex items-center justify-between gap-4 flex-wrap">
          <Link
            href="/"
            className={`inline-flex items-center min-h-[44px] min-w-[44px] rounded-xl ${FOCUS_RING}`}
            aria-label="العودة إلى الرئيسية"
          >
            <Logo variant="full-color" size="md" />
          </Link>

          <Link
            href="/"
            className={`inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-xl border-2 border-[#002786] bg-white hover:bg-[#FEF3C7] text-[#002786] ${SHADOWS.ctaSm} ${TEXT_STYLES["button-sm"]} ${MOTION.hover} ${FOCUS_RING}`}
          >
            <PiArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>العودة إلى الرئيسية</span>
          </Link>
        </header>

        <main
          className={`rounded-[2rem] border-2 border-[#002786] bg-white p-6 sm:p-10 ${SHADOWS.stickerOrangeLg} space-y-6`}
        >
          <span
            className={`inline-block px-3.5 py-1 rounded-full border-2 border-[#002786] bg-[#FEF3C7] text-[#002786] ${TEXT_STYLES["caption-3"]}`}
          >
            {badge}
          </span>
          <h1 className={`${DISPLAY_FONT} text-2xl sm:text-3xl font-bold text-[#002786]`}>
            {title}
          </h1>
          <div className="space-y-4 text-base leading-[1.75] text-[#334155]">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

export function PrivacyPolicyPage() {
  const showPlaceholders = !import.meta.env.PROD;
  return (
    <LegalLayout title="سياسة الخصوصية" badge="صفحة معلومات">
      <p>
        يَجمع نموذج التسجيل في الصفحة الرئيسية البيانات التي يُدخلها ولي الأمر طوعاً وهي: اسم الولي ورقم الهاتف واسم الطفل (حقول مطلوبة)، بالإضافة إلى البريد الإلكتروني وسن الطفل والمستوى المُفضَّل والملاحظات الإضافية (حقول اختيارية).
      </p>
      <p>
        تُرسَل هذه البيانات إلى خادم الموقع بغرض تسجيل طلب الاستفسار والتواصل مع ولي الأمر، وتُحفَظ للمدة اللازمة لإتمام التسجيل والمتابعة، وتُحذف عند الطلب
        {showPlaceholders ? (
          <>
            {" "}
            عبر <BidiText text="{{privacy_contact}}" />.
          </>
        ) : (
          "."
        )}
      </p>
      {showPlaceholders && (
        <p>
          الجهات أو المزوّدون الخارجيون المشاركون في الاستضافة أو المعالجة:{" "}
          <BidiText text="{{third_party_processors}}" />.
        </p>
      )}
    </LegalLayout>
  );
}

export function TermsPage() {
  const showPlaceholders = !import.meta.env.PROD;
  return (
    <LegalLayout title="الشروط والأحكام" badge="صفحة معلومات">
      <p>
        إرسال نموذج التسجيل عبر الصفحة الرئيسية يُنشئ طلب استفسار وتسجيل اهتمام فقط، ولا يُعدّ التزاماً تعاقدياً تلقائياً قبل التأكيد المباشر مع المركز.
      </p>
      {showPlaceholders && (
        <>
          <p>
            تخضع شروط الالتحاق والرسوم والمواعيد للاتفاق المباشر وفق:{" "}
            <BidiText text="{{enrollment_terms}}" />.
          </p>
          <p>
            القانون المعمول به والجهة المختصة:{" "}
            <BidiText text="{{governing_law}}" />.
          </p>
        </>
      )}
    </LegalLayout>
  );
}
