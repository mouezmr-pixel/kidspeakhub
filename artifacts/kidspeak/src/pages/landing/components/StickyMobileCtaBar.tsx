import { PiArrowLeft, PiPhone, PiWhatsappLogo } from "react-icons/pi";
import { FOCUS_RING, MOTION, SHADOWS, TEXT_STYLES } from "../landing-tokens";
import {
  formatPhoneHref,
  formatWhatsAppUrl,
  type PublicSchoolContactLike,
} from "../landing-utils";

interface StickyMobileCtaBarProps {
  visible: boolean;
  ctaText: string;
  school: PublicSchoolContactLike | null;
  onPrimaryCta: () => void;
}

export function StickyMobileCtaBar({
  visible,
  ctaText,
  school,
  onPrimaryCta,
}: StickyMobileCtaBarProps) {
  const phoneHref = formatPhoneHref(school?.phone || school?.phone2);
  const whatsappUrl = formatWhatsAppUrl(school?.whatsapp || school?.phone);

  return (
    <div
      aria-hidden={!visible}
      className={`md:hidden fixed bottom-0 inset-x-0 z-40 px-3 pt-2 pb-[max(0.625rem,env(safe-area-inset-bottom))] bg-[#FFFBF2]/96 border-t-2 border-[#002786]/15 shadow-[0_-6px_20px_-8px_rgba(0,39,134,0.18)] transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-opacity motion-reduce:transform-none ${
        visible
          ? "translate-y-0 opacity-100 pointer-events-auto"
          : "translate-y-full opacity-0 pointer-events-none"
      }`}
    >
      <div className="max-w-lg mx-auto flex items-center gap-2">
        <button
          type="button"
          tabIndex={visible ? 0 : -1}
          onClick={onPrimaryCta}
          className={`flex-1 min-h-[46px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-[#FFB500] hover:bg-[#FFC42E] active:bg-[#FFC42E] text-[#002786] border-2 border-[#002786] ${SHADOWS.ctaSm} active:translate-y-[2px] ${TEXT_STYLES["button-md"]} ${MOTION.hover} ${FOCUS_RING}`}
        >
          <span>{ctaText}</span>
          <PiArrowLeft className="w-5 h-5 shrink-0" aria-hidden="true" />
        </button>

        {phoneHref && (
          <a
            href={phoneHref}
            tabIndex={visible ? 0 : -1}
            aria-label="اتصل بنا هاتفياً"
            className={`w-12 h-[46px] min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-2xl border-2 border-[#002786] bg-white hover:bg-[#FEF3C7] active:scale-95 text-[#002786] shrink-0 ${MOTION.hover} ${FOCUS_RING}`}
          >
            <PiPhone className="w-5 h-5" aria-hidden="true" />
          </a>
        )}

        {whatsappUrl && (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            tabIndex={visible ? 0 : -1}
            aria-label="تواصل معنا عبر واتساب"
            className={`w-12 h-[46px] min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-2xl border-2 border-[#002786] bg-[#002786] hover:bg-[#001858] active:scale-95 text-[#FFB500] shrink-0 ${MOTION.hover} ${FOCUS_RING}`}
          >
            <PiWhatsappLogo className="w-5 h-5" aria-hidden="true" />
          </a>
        )}
      </div>
    </div>
  );
}
