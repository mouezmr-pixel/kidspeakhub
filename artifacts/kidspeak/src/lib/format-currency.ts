export function formatDZD(
  amount: number | string | null | undefined,
  lang: "ar" | "en" = "ar",
): string {
  const num = Number(amount ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  const rounded = Math.round(safe * 100) / 100;
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 0.005;
  const formatted = (isWhole ? Math.round(rounded) : rounded).toLocaleString("en-US", {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2,
  });
  return lang === "ar" ? `${formatted} د.ج` : `${formatted} DZD`;
}

export function formatLocalizedDate(
  dateInput: string | Date | null | undefined,
  isRTL: boolean,
  style: "short" | "medium" | "long" = "medium",
): string {
  if (!dateInput) return "—";
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (isNaN(d.getTime())) return String(dateInput);
  return new Intl.DateTimeFormat(isRTL ? "ar-DZ" : "en-US", {
    year: "numeric",
    month: style === "long" ? "long" : style === "short" ? "numeric" : "short",
    day: "numeric",
    numberingSystem: "latn",
  }).format(d);
}

const PAYMENT_METHOD_LABELS: Record<string, { ar: string; en: string }> = {
  cash: { ar: "نقداً", en: "Cash" },
  bank_transfer: { ar: "تحويل بنكي", en: "Bank Transfer" },
  cheque: { ar: "شيك", en: "Cheque" },
  online: { ar: "دفع إلكتروني", en: "Online" },
};

export function formatPaymentMethodLabel(
  method: string | null | undefined,
  isRTL: boolean,
): string {
  if (!method) return isRTL ? "نقداً" : "Cash";
  const key = method.toLowerCase().trim();
  const entry = PAYMENT_METHOD_LABELS[key];
  if (entry) return isRTL ? entry.ar : entry.en;
  return method;
}

/**
 * Translates stored payment notes such as "Payment method: cash" or "Refund: ..."
 * into the active UI language without mixing English labels inside Arabic cards.
 */
export function formatPaymentNote(
  note: string | null | undefined,
  isRTL: boolean,
): string {
  if (!note) return "";
  const pmMatch = note.match(/^Payment method:\s*(.+)$/i);
  if (pmMatch) {
    const methodLabel = formatPaymentMethodLabel(pmMatch[1], isRTL);
    return isRTL ? `طريقة الدفع: ${methodLabel}` : `Payment method: ${methodLabel}`;
  }
  if (note === "Initial payment") {
    return isRTL ? "دفعة مبدئية" : "Initial payment";
  }
  if (note === "Initial enrollment payment") {
    return isRTL ? "دفعة التسجيل المبدئية" : "Initial enrollment payment";
  }
  if (note === "Legacy initial payment") {
    return isRTL ? "دفعة مبدئية سابقة" : "Legacy initial payment";
  }
  return note;
}
