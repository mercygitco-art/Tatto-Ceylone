import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before } from "node:test";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

const testDirectory = await mkdtemp(join(tmpdir(), "tattoo-ceylon-api-"));
process.env.NODE_ENV = "development";
process.env.WEB_ORIGIN = "http://127.0.0.1";
process.env.PUBLIC_API_URL = "http://127.0.0.1";
process.env.LOCAL_ADMIN_AUTH = "true";
process.env.LOCAL_GALLERY_STORAGE = "true";
process.env.LOCAL_DATABASE_PATH = join(testDirectory, "gallery.sqlite");
process.env.LOCAL_GALLERY_UPLOAD_DIR = join(testDirectory, "uploads");

const { app } = await import("../src/app.js");
const { validateProductionConfig } = await import("../src/validate-config.js");

let server: Server;
let baseUrl: string;

before(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

test("health endpoint verifies gallery database readiness", async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "tattoo-ceylon-api",
  });
});

test("public gallery returns an empty item list without uploaded photos", async () => {
  const response = await fetch(`${baseUrl}/api/gallery`);
  assert.equal(response.status, 200);
  const body = await response.json() as { items: unknown[] };
  assert.deepEqual(body.items, []);
});

test("admin session requires a Cloudflare Access token outside local bypass", async () => {
  try {
    process.env.LOCAL_ADMIN_AUTH = "false";
    process.env.ACCESS_TEAM_DOMAIN = "example.cloudflareaccess.com";
    process.env.ACCESS_AUD = "test-audience";
    process.env.ADMIN_EMAIL = "admin@example.com";

    const response = await fetch(`${baseUrl}/api/admin/session`);
    assert.equal(response.status, 401);
    assert.match((await response.json() as { error: string }).error, /Sign in/);
  } finally {
    process.env.LOCAL_ADMIN_AUTH = "true";
  }
});

test("local loopback admin rejects an upload with no file", async () => {
  const response = await fetch(`${baseUrl}/api/admin/upload`, {
    method: "POST",
    headers: { Origin: "http://127.0.0.1" },
  });
  assert.equal(response.status, 400);
  assert.equal((await response.json() as { error: string }).error, "Choose an image to upload.");
});

test("admin upload rejects a file with a mismatched image signature", async () => {
  const form = new FormData();
  form.append("file", new Blob(["not an image"], { type: "image/jpeg" }), "fake.jpg");
  form.append("altText", "Test tattoo");

  const response = await fetch(`${baseUrl}/api/admin/upload`, {
    method: "POST",
    headers: { Origin: "http://127.0.0.1" },
    body: form,
  });
  assert.equal(response.status, 415);
  assert.equal((await response.json() as { error: string }).error, "Use a valid JPEG, PNG, or WebP image.");
});

test("admin upload rejects files over 15 MB", async () => {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(15 * 1024 * 1024 + 1)], { type: "image/png" }), "large.png");

  const response = await fetch(`${baseUrl}/api/admin/upload`, {
    method: "POST",
    headers: { Origin: "http://127.0.0.1" },
    body: form,
  });
  assert.equal(response.status, 413);
  assert.equal((await response.json() as { error: string }).error, "Images must be 15 MB or smaller.");
});

test("production config rejects incomplete external service settings", () => {
  const result = validateProductionConfig({
    NODE_ENV: "production",
  } as NodeJS.ProcessEnv);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.missing.includes("DATABASE_URL"));
    assert.ok(result.missing.includes("R2_BUCKET_NAME"));
    assert.ok(result.missing.includes("ACCESS_TEAM_DOMAIN"));
  }
});
