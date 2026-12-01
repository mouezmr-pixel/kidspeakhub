import {
  PiBookOpen,
  PiClock,
  PiGraduationCap,
  PiStack,
  PiStar,
  PiUser,
} from "react-icons/pi";
import type { LandingSettings } from "@/types/landing-settings";
import {
  DISPLAY_FONT,
  FOCUS_RING,
  MOTION,
  SHADOWS,
  TEXT_STYLES,
} from "../landing-tokens";
import { formatSchedule, hasValidLevelPrice } from "../landing-utils";

const LEVEL_ICONS = [PiBookOpen, PiStack, PiGraduationCap, PiStar];
const LEVEL_COLORS = ["#002786", "#B85000", "#1E40AF", "#9A3412"];

function PublicGroupCard({ group, accent }: { group: any; accent: string }) {
  const hasMax = typeof group.maxStudents === "number" && group.maxStudents > 0;
  const hasEnrolled = typeof group.enrolledCount === "number" && group.enrolledCount >= 0;
  const computedRemaining =
    hasMax && hasEnrolled ? Math.max(0, group.maxStudents - group.enrolledCount) : null;
  const remaining =
    typeof group.spotsRemaining === "number" && group.spotsRemaining >= 0
      ? group.spotsRemaining
      : computedRemaining;
  const scheduleText = formatSchedule(group);

  return (
    <div className="rounded-xl px-3.5 py-3 space-y-2 bg-[#FFFBF2] border border-[#002786]/15">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold text-[#002786]">{group.name}</span>
        {hasMax && hasEnrolled ? (
          <span
            className="text-xs font-bold px-2.5 py-0.5 rounded-full whitespace-nowrap bg-[#FEF3C7] text-[#002786] border border-[#002786]/20"
            style={{ borderColor: `${accent}40` }}
          >
            {group.enrolledCount}/{group.maxStudents}
            {remaining !== null ? ` • متبقي ${remaining}` : ""}
          </span>
        ) : hasMax ? (
          <span
            className="text-xs font-bold px-2.5 py-0.5 rounded-full whitespace-nowrap bg-[#FEF3C7] text-[#002786] border border-[#002786]/20"
            style={{ borderColor: `${accent}40` }}
          >
            حتى {group.maxStudents} طفلاً
            {remaining !== null ? ` • متبقي ${remaining}` : ""}
          </span>
        ) : remaining !== null ? (
          <span
            className="text-xs font-bold px-2.5 py-0.5 rounded-full whitespace-nowrap bg-[#FEF3C7] text-[#002786] border border-[#002786]/20"
            style={{ borderColor: `${accent}40` }}
          >
            متبقي {remaining}
          </span>
        ) : null}
      </div>
      {scheduleText && (
        <div className="flex items-center gap-1.5 text-sm text-[#475569]">
          <PiClock className="w-4 h-4 shrink-0 text-[#B85000]" aria-hidden="true" />
          <span>{scheduleText}</span>
        </div>
      )}
      {group.teacherName && (
        <div className="flex items-center gap-2">
          {group.teacherPhoto ? (
            <img
              src={group.teacherPhoto}
              alt={group.teacherName}
              width={28}
              height={28}
              loading="lazy"
              decoding="async"
              className="w-7 h-7 rounded-full object-cover shrink-0 border border-[#002786]/20"
            />
          ) : (
            <div className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 bg-[#FEF3C7] text-[#002786]">
              <PiUser className="w-4 h-4" aria-hidden="true" />
            </div>
          )}
          <span className="text-sm text-[#334155]">
            الأستاذ:{" "}
            <span className="font-semibold text-[#002786]">{group.teacherName}</span>
          </span>
        </div>
      )}
    </div>
  );
}

interface LandingExtraSectionsProps {
  cms: LandingSettings;
  levels: any[];
  primaryCtaText: string;
  onScrollToRegister: () => void;
}

export function LandingExtraSections({
  cms,
  levels,
  primaryCtaText,
  onScrollToRegister,
}: LandingExtraSectionsProps) {
  return (
    <>
      {/* PROGRAMS */}
      {cms.sections.programs && (
        <section
          id="programs"
          aria-labelledby="programs-heading"
          className="scroll-mt-24 sm:scroll-mt-28 bg-[#FFF6E5] border-y-2 border-[#002786]/10 px-4 sm:px-6 py-14 sm:py-20 overflow-x-clip"
        >
          <div className="max-w-5xl mx-auto">
            <div className="text-center mb-8 sm:mb-12 space-y-3">
              <span className="inline-flex items-center px-3.5 py-1.5 rounded-full border-2 border-[#002786] bg-white text-sm font-bold text-[#002786]">
                البرامج
              </span>
              <h2 id="programs-heading" className={`${TEXT_STYLES["heading-2"]} text-[#002786]`}>
                برامجنا التعليمية
              </h2>
              <p className={`${TEXT_STYLES["title-2"]} text-[#334155]`}>
                مستويات مصمَّمة للأعمار 7 إلى 13 سنة
              </p>
            </div>

            {levels.length === 0 ? (
              <div className="text-center text-base font-medium text-[#475569]">
                البرامج قيد التحديث — سجّل وسنتواصل معكم
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6">
                {levels.map((lv: any, i: number) => {
                  const Icon = LEVEL_ICONS[i % LEVEL_ICONS.length];
                  const color = LEVEL_COLORS[i % LEVEL_COLORS.length];
                  const availableGroups: any[] = lv.groups ?? [];
                  const desc = lv.landingDescription || lv.descriptionAr || lv.description;
                  const showPrice = hasValidLevelPrice(lv.price);

                  return (
                    <article
                      key={lv.id}
                      className={`rounded-3xl p-5 sm:p-6 flex flex-col gap-4 bg-white border-2 border-[#002786] ${SHADOWS.stickerNavy}`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="w-11 h-11 rounded-2xl border-2 border-[#002786] bg-[#FEF3C7] flex items-center justify-center shrink-0">
                          <Icon className="w-6 h-6" style={{ color }} aria-hidden="true" />
                        </div>
                        {showPrice && (
                          <div className="text-sm font-bold px-3 py-1 rounded-full bg-[#FEF3C7] text-[#002786] border border-[#002786]/25">
                            {Number(lv.price).toLocaleString("fr-DZ")} د.ج / حصة
                          </div>
                        )}
                      </div>

                      <h3 className={`${DISPLAY_FONT} text-xl font-bold text-[#002786]`}>
                        {lv.nameAr || lv.name}
                      </h3>

                      {desc && (
                        <p className="text-base leading-[1.7] text-[#334155]">
                          {desc}
                        </p>
                      )}

                      {(lv.durationWeeks || lv.sessionsPerWeek) && (
                        <div className="flex flex-wrap gap-4">
                          {lv.durationWeeks && (
                            <div className="flex items-center gap-1.5 text-sm font-medium text-[#475569]">
                              <PiClock className="w-4 h-4 text-[#B85000]" aria-hidden="true" />
                              <span>{lv.durationWeeks} أسبوع</span>
                            </div>
                          )}
                          {lv.sessionsPerWeek && (
                            <div className="flex items-center gap-1.5 text-sm font-medium text-[#475569]">
                              <PiBookOpen className="w-4 h-4 text-[#002786]" aria-hidden="true" />
                              <span>{lv.sessionsPerWeek} حصة/أسبوع</span>
                            </div>
                          )}
                        </div>
                      )}

                      {availableGroups.length > 0 ? (
                        <div className="space-y-2">
                          <p className="text-sm font-bold text-[#002786]">
                            الأفواج المتاحة ({availableGroups.length})
                          </p>
                          {availableGroups.map((g: any) => (
                            <PublicGroupCard key={g.id} group={g} accent={color} />
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-[#475569]">
                          لا توجد أفواج مفتوحة حالياً — سَجِّل وسنتواصل معكم
                        </p>
                      )}

                      <button
                        type="button"
                        onClick={onScrollToRegister}
                        className={`mt-auto w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#FFB500] hover:bg-[#FFC42E] active:bg-[#FFC42E] text-[#002786] border-2 border-[#002786] ${SHADOWS.ctaSm} active:translate-y-[2px] ${TEXT_STYLES["button-md"]} ${MOTION.hover} ${FOCUS_RING}`}
                      >
                        {primaryCtaText}
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* GALLERY */}
      {cms.sections.gallery && cms.gallery.images.length > 0 && (
        <section aria-labelledby="gallery-heading" className="px-4 sm:px-6 py-14 sm:py-20 bg-[#FFF6E5]">
          <div className="max-w-6xl mx-auto">
            <div className="text-center mb-8 sm:mb-10">
              <h2 id="gallery-heading" className={`${TEXT_STYLES["heading-2"]} text-[#002786]`}>
                {cms.gallery.title}
              </h2>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
              {cms.gallery.images.map((src, i) => (
                <div
                  key={i}
                  className="rounded-2xl overflow-hidden border-2 border-[#002786] aspect-square bg-white"
                >
                  <img
                    src={src}
                    alt={`نشاط تعليمي في كيدسبيك ${i + 1}`}
                    width={600}
                    height={600}
                    sizes="(max-width: 767px) 50vw, 33vw"
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
