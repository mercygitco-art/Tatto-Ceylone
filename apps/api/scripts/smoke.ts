import { z } from "zod";

const smokeConfig = z.object({
  API_BASE_URL: z.string().url(),
  WEB_BASE_URL: z.string().url(),
}).safeParse(process.env);

if (!smokeConfig.success) {
  throw new Error("Set API_BASE_URL and WEB_BASE_URL to the deployed service origins.");
}

const apiBaseUrl = smokeConfig.data.API_BASE_URL.replace(/\/+$/, "");
const webBaseUrl = smokeConfig.data.WEB_BASE_URL.replace(/\/+$/, "");

async function fetchWithTimeout(url: string, init?: RequestInit) {
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(10_000),
  });
}

async function runSmokeChecks() {
  const readyResponse = await fetchWithTimeout(`${apiBaseUrl}/api/health/ready`);
  const readyBody: unknown = await readyResponse.json();
  if (
    !readyResponse.ok ||
    typeof readyBody !== "object" ||
    readyBody === null ||
    !("checks" in readyBody) ||
    typeof readyBody.checks !== "object" ||
    readyBody.checks === null ||
    !("database" in readyBody.checks) ||
    !("storage" in readyBody.checks) ||
    readyBody.checks.database !== "ok" ||
    readyBody.checks.storage !== "ok"
  ) {
    throw new Error(`API readiness failed (HTTP ${readyResponse.status}).`);
  }
  console.info(JSON.stringify({ event: "smoke_check_passed", check: "api_readiness" }));

  const galleryResponse = await fetchWithTimeout(`${apiBaseUrl}/api/gallery?limit=1`);
  const galleryBody: unknown = await galleryResponse.json();
  if (
    !galleryResponse.ok ||
    typeof galleryBody !== "object" ||
    galleryBody === null ||
    !("items" in galleryBody) ||
    !Array.isArray(galleryBody.items)
  ) {
    throw new Error(`Public gallery check failed (HTTP ${galleryResponse.status}).`);
  }
  console.info(JSON.stringify({ event: "smoke_check_passed", check: "public_gallery" }));

  const adminResponse = await fetchWithTimeout(`${apiBaseUrl}/api/admin/session`, {
    redirect: "manual",
  });
  if (![401, 403, 302, 307].includes(adminResponse.status)) {
    throw new Error(`Unsigned admin API was not denied (HTTP ${adminResponse.status}).`);
  }
  console.info(JSON.stringify({ event: "smoke_check_passed", check: "unsigned_admin_denied" }));

  const homepage = await fetchWithTimeout(webBaseUrl);
  if (!homepage.ok) {
    throw new Error(`Frontend homepage check failed (HTTP ${homepage.status}).`);
  }
  console.info(JSON.stringify({ event: "smoke_check_passed", check: "frontend_homepage" }));

  const adminPage = await fetchWithTimeout(`${webBaseUrl}/admin`, { redirect: "manual" });
  if (![401, 403, 302, 307].includes(adminPage.status)) {
    throw new Error(`Admin page edge protection was not confirmed (HTTP ${adminPage.status}).`);
  }
  console.info(JSON.stringify({ event: "smoke_check_passed", check: "admin_page_edge_denied" }));
}

try {
  await runSmokeChecks();
} catch (error) {
  console.error(JSON.stringify({
    event: "smoke_check_failed",
    error: error instanceof Error ? error.message : "Unknown smoke-check failure.",
  }));
  process.exitCode = 1;
}
