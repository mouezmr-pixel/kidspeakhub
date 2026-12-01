import { describe, expect, it } from "vitest";
import { getCachedTranslations, loadTranslations } from "./translations";
import { en } from "./translations.en";
import { ar } from "./translations.ar";

function collectLeafKeyPaths(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...collectLeafKeyPaths(v as Record<string, unknown>, path));
    } else {
      keys.push(path);
    }
  }
  return keys.sort();
}

describe("translations dynamic split", () => {
  it("keeps English loaded synchronously while loading Arabic on demand and caching it", async () => {
    const syncEn = getCachedTranslations("en");
    expect(syncEn.nav.dashboard).toBe("Dashboard");

    const loadedAr = await loadTranslations("ar");
    expect(loadedAr.nav.dashboard).toBe("لوحة التحكم");

    const cachedAr = getCachedTranslations("ar");
    expect(cachedAr.nav.dashboard).toBe("لوحة التحكم");
  });

  it("maintains full key parity between English and Arabic translation dictionaries", () => {
    const enKeys = collectLeafKeyPaths(en as unknown as Record<string, unknown>);
    const arKeys = collectLeafKeyPaths(ar as unknown as Record<string, unknown>);
    expect(arKeys).toEqual(enKeys);
  });
});
