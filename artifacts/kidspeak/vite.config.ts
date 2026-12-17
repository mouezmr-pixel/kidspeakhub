import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import runtimeErrorOverlay from "@replit/vite-plugin-runtime-error-modal";

const rawPort = process.env.PORT ?? "3000";
const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const basePath = process.env.BASE_PATH ?? "/";
const outDir = path.resolve(import.meta.dirname, "dist/public");

function placeholderProductionGuard(): Plugin {
  return {
    name: "kidspeak-placeholder-production-guard",
    apply: "build",
    closeBundle() {
      const indexHtmlPath = path.join(outDir, "index.html");
      if (fs.existsSync(indexHtmlPath)) {
        const html = fs.readFileSync(indexHtmlPath, "utf8");
        if (/\{\{[^}]+\}\}/.test(html)) {
          throw new Error("Production build guard failed: unresolved {{placeholder}} found in dist/public/index.html");
        }
      }

      const assetsDir = path.join(outDir, "assets");
      if (fs.existsSync(assetsDir)) {
        const landingSectionPrefixes = [
          "LandingHero",
          "HeroVisual",
          "LandingPainsSection",
          "LandingTaglineSection",
          "LandingMethodSection",
          "LandingDifferentiatorsSection",
          "LandingExtraSections",
          "LandingFaqSection",
          "LandingRegisterSection",
          "LandingFooter",
          "StickyMobileCtaBar",
          "LegalPages",
          "campaign-landing",
        ];
        for (const file of fs.readdirSync(assetsDir)) {
          if (!file.endsWith(".js")) continue;
          if (!landingSectionPrefixes.some((p) => file.startsWith(p))) continue;
          const content = fs.readFileSync(path.join(assetsDir, file), "utf8");
          const match = content.match(/\{\{[a-zA-Z0-9_]+\}\}/);
          if (match) {
            throw new Error(
              `Production build guard failed: unguarded placeholder ${match[0]} found in built chunk ${file}`,
            );
          }
        }
      }

      const tsxBin = path.resolve(import.meta.dirname, "../../node_modules/.bin/tsx");
      const landingUtilsPath = path.resolve(import.meta.dirname, "src/pages/landing/landing-utils.ts");
      const checkScript = `
        import {
          SAFE_LANDING_DEFAULTS,
          resolveLandingSettingsForEnv,
          buildFaqItems,
        } from ${JSON.stringify(pathToFileURL(landingUtilsPath).href)};
        const prodCms = resolveLandingSettingsForEnv(SAFE_LANDING_DEFAULTS, true);
        const prodFaq = buildFaqItems({ cms: SAFE_LANDING_DEFAULTS, levels: [], school: null, hasRemoteCms: false, isProd: true });
        const serialized = JSON.stringify({ prodCms, prodFaq });
        const match = serialized.match(/\\{\\{[a-zA-Z0-9_]+\\}\\}/);
        if (match) {
          console.error("Leaked placeholder in production landing resolver:", match[0]);
          process.exit(1);
        }
      `;
      const isBun = "bun" in process.versions;
      const bunBin = path.basename(process.execPath).toLowerCase().startsWith("bunx")
        ? path.join(path.dirname(process.execPath), process.platform === "win32" ? "bun.exe" : "bun")
        : process.execPath;
      execFileSync(
        isBun ? bunBin : tsxBin,
        isBun ? ["-e", checkScript] : ["--input-type=module", "-e", checkScript],
        {
          cwd: path.resolve(import.meta.dirname, "../.."),
          stdio: "pipe",
        },
      );
    },
  };
}

function seoEnvCanonicalPlugin(): Plugin {
  return {
    name: "kidspeak-seo-env-canonical",
    transformIndexHtml(html) {
      const rawSiteUrl = (
        process.env.VITE_SITE_URL ||
        process.env.PUBLIC_SITE_URL ||
        ""
      )
        .trim()
        .replace(/\/+$/, "");

      if (!/^https?:\/\/[^/\s]+/i.test(rawSiteUrl)) {
        return html;
      }

      const ogAbsUrl = `${rawSiteUrl}/brand/og-image.png`;
      return html
        .replace(
          'content="/brand/og-image.png"',
          `content="${ogAbsUrl}"`,
        )
        .replace(
          'name="twitter:image" content="/brand/og-image.png"',
          `name="twitter:image" content="${ogAbsUrl}"`,
        )
        .replace(
          "  </head>",
          `    <link rel="canonical" href="${rawSiteUrl}/" />\n    <meta property="og:url" content="${rawSiteUrl}/" />\n  </head>`,
        );
    },
  };
}

export default defineConfig(async ({ command }) => {
  if (command === "build") {
    process.env.NODE_ENV = "production";
  }

  return {
    base: basePath,
    plugins: [
      react(),
      tailwindcss(),
      runtimeErrorOverlay(),
      seoEnvCanonicalPlugin(),
      placeholderProductionGuard(),
      ...(process.env.NODE_ENV !== "production" &&
      process.env.REPL_ID !== undefined
        ? [
            await import("@replit/vite-plugin-cartographer").then((m) =>
              m.cartographer({
                root: path.resolve(import.meta.dirname, ".."),
              }),
            ),
            await import("@replit/vite-plugin-dev-banner").then((m) =>
              m.devBanner(),
            ),
          ]
        : []),
    ],
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "src"),
        "@assets": path.resolve(import.meta.dirname, "..", "..", "attached_assets"),
      },
      dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime"],
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "@tanstack/react-query",
        "@radix-ui/react-tabs",
        "@radix-ui/react-dialog",
      ],
    },
    root: path.resolve(import.meta.dirname),
    build: {
      outDir,
      emptyOutDir: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes("node_modules")) return;
            const normalized = id.replace(/\\/g, "/");
            if (
              normalized.includes("/node_modules/react/") ||
              normalized.includes("/node_modules/react-dom/") ||
              normalized.includes("/node_modules/scheduler/")
            ) {
              return "vendor-react";
            }
            if (
              normalized.includes("/node_modules/recharts/") ||
              normalized.includes("/node_modules/victory-vendor/") ||
              normalized.includes("/node_modules/d3-")
            ) {
              return "vendor-charts";
            }
            if (
              normalized.includes("/node_modules/@tiptap/") ||
              normalized.includes("/node_modules/prosemirror-")
            ) {
              return "vendor-editor";
            }
            if (normalized.includes("/node_modules/@radix-ui/")) {
              return "vendor-radix";
            }
            if (normalized.includes("/node_modules/@tanstack/")) {
              return "vendor-query";
            }
            if (normalized.includes("/node_modules/lucide-react/")) {
              return "vendor-icons";
            }
          },
        },
        onwarn(warning, warn) {
          if (
            warning.code === "MODULE_LEVEL_DIRECTIVE" ||
            warning.code === "SOURCEMAP_ERROR"
          ) {
            return;
          }
          warn(warning);
        },
      },
    },
    server: {
      port,
      host: "0.0.0.0",
      allowedHosts: true,
      proxy: {
        "/api": {
          target: "http://localhost:8080",
          changeOrigin: true,
        },
      },
      fs: {
        strict: true,
        deny: ["**/.*"],
      },
    },
    preview: {
      port,
      host: "0.0.0.0",
      allowedHosts: true,
    },
  };
});
