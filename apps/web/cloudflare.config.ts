import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "tatto-ceylone",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-22",
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      NEXT_PUBLIC_API_URL: bindings.text(
        "https://tattoo-ceylonapi-production.up.railway.app",
      ),
      NEXT_PUBLIC_SITE_URL: bindings.text(
        "https://tatto-ceylone.hirunadakshitha645.workers.dev",
      ),
    },
  }),
});
