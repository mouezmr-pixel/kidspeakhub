import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Logo } from "@/pages/landing/components/Logo";

export default function NotFound() {
  return (
    <div
      dir="rtl"
      lang="ar"
      className="min-h-screen w-full flex items-center justify-center bg-[#FFFBF2] px-4 py-12"
    >
      <Card className="w-full max-w-md border-2 border-[#002786] bg-white rounded-3xl shadow-[5px_5px_0_#FFB500]">
        <CardContent className="pt-8 pb-8 px-6 text-center space-y-5">
          <div className="flex justify-center">
            <Logo variant="full-color" size="lg" />
          </div>

          <div className="space-y-2">
            <span
              dir="ltr"
              lang="en"
              className="inline-block px-3 py-1 rounded-full bg-[#FEF3C7] border border-[#002786] text-xs font-extrabold text-[#002786]"
            >
              404
            </span>
            <h1 className="text-2xl font-bold text-[#002786]">
              الصفحة غير موجودة
            </h1>
            <p className="text-sm text-[#475569]">
              عذراً، الرابط الذي طلبته غير متوفر أو تم نقله.
            </p>
          </div>

          <Link
            href="/"
            className="inline-flex items-center justify-center px-6 py-3 rounded-2xl bg-[#FFB500] hover:bg-[#FFC42E] text-[#002786] font-bold border-2 border-[#002786] shadow-[0_3px_0_#002786] transition-transform hover:-translate-y-0.5 active:translate-y-[2px]"
          >
            العودة إلى الرئيسية
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
