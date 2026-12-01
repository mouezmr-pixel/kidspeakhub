import type { ReactNode } from "react";
import { LanguageProvider } from "@/contexts/language-context";
import { Toaster } from "@/components/ui/toaster";

export default function PublicLanguageShell({
  children,
  withToaster = false,
}: {
  children: ReactNode;
  withToaster?: boolean;
}) {
  return (
    <LanguageProvider fetchSettings={false}>
      {children}
      {withToaster && <Toaster />}
    </LanguageProvider>
  );
}
