import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "tattoo-ceylon-web",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-22",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      NEXT_PUBLIC_API_URL: bindings.text("https://api.tattoceylon.com"),
      NEXT_PUBLIC_SITE_URL: bindings.text(
        "https://tattoo-ceylon-web.hirunadakshitha645.workers.dev",
      ),
    },
  }),
});
