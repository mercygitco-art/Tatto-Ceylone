import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, before } from "node:test";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import sharp from "sharp";

const testDirectory = await mkdtemp(join(tmpdir(), "tattoo-ceylon-api-"));
process.env.NODE_ENV = "development";
process.env.WEB_ORIGIN = "http://127.0.0.1";
process.env.PUBLIC_API_URL = "http://127.0.0.1";
process.env.LOCAL_ADMIN_AUTH = "true";
process.env.LOCAL_GALLERY_STORAGE = "true";
process.env.LOCAL_DATABASE_PATH = join(testDirectory, "gallery.sqlite");
process.env.LOCAL_GALLERY_UPLOAD_DIR = join(testDirectory, "uploads");

const { app } = await import("../src/app.js");
const { closeGalleryStore } = await import("../src/gallery-store.js");
const { validateProductionConfig } = await import("../src/validate-config.js");

let server: Server;
let baseUrl: string;

before(async () => {
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
  await closeGalleryStore();
  await rm(testDirectory, { recursive: true, force: true });
});

test("health endpoint verifies gallery database readiness", async () => {
  const response = await fetch(`${baseUrl}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "tattoo-ceylon-api",
    checks: { database: "ok", storage: "ok" },
  });
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.equal(response.headers.get("x-frame-options"), "SAMEORIGIN");
});

test("liveness endpoint does not depend on database readiness", async () => {
  const response = await fetch(`${baseUrl}/api/health/live`);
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

test("gallery rejects malformed limit query values", async () => {
  const response = await fetch(`${baseUrl}/api/gallery?limit=1.5`);
  assert.equal(response.status, 400);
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

test("admin session rejects structurally invalid Access JWT sections", async () => {
  try {
    process.env.LOCAL_ADMIN_AUTH = "false";
    process.env.ACCESS_TEAM_DOMAIN = "example.cloudflareaccess.com";
    process.env.ACCESS_AUD = "test-audience";
    process.env.ADMIN_EMAIL = "admin@example.com";

    const response = await fetch(`${baseUrl}/api/admin/session`, {
      headers: { "Cf-Access-Jwt-Assertion": "bnVsbA.bnVsbA.AA" },
    });
    assert.equal(response.status, 401);
  } finally {
    process.env.LOCAL_ADMIN_AUTH = "true";
  }
});

test("API rejects requests from unconfigured browser origins", async () => {
  const response = await fetch(`${baseUrl}/api/gallery`, {
    headers: { Origin: "https://unexpected.example" },
  });
  assert.equal(response.status, 403);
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
  assert.equal((await response.json() as { error: string }).error, "The uploaded file is not a valid supported image.");
});

test("admin upload rejects a forged signature that cannot be decoded", async () => {
  const form = new FormData();
  form.append("file", new Blob([Buffer.from([0xff, 0xd8, 0xff, 0x00])], { type: "image/jpeg" }), "fake.jpg");

  const response = await fetch(`${baseUrl}/api/admin/upload`, {
    method: "POST",
    headers: { Origin: "http://127.0.0.1" },
    body: form,
  });
  assert.equal(response.status, 415);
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

test("admin upload rejects images exceeding the dimension limit", async () => {
  const image = await sharp({
    create: {
      width: 12_001,
      height: 1,
      channels: 3,
      background: { r: 0, g: 0, b: 0 },
    },
  }).png().toBuffer();
  const form = new FormData();
  form.append("file", new Blob([image], { type: "image/png" }), "wide.png");

  const response = await fetch(`${baseUrl}/api/admin/upload`, {
    method: "POST",
    headers: { Origin: "http://127.0.0.1" },
    body: form,
  });
  assert.equal(response.status, 413);
});

test("valid local upload is retrievable and deletable", async () => {
  const validPng = await sharp({
    create: {
      width: 2,
      height: 2,
      channels: 3,
      background: { r: 20, g: 80, b: 140 },
    },
  }).png().toBuffer();
  const form = new FormData();
  form.append("file", new Blob([validPng], { type: "image/png" }), "tattoo.png");
  form.append("caption", "Test tattoo");
  form.append("altText", "Test tattoo linework");

  const uploadResponse = await fetch(`${baseUrl}/api/admin/upload`, {
    method: "POST",
    headers: { Origin: "http://127.0.0.1" },
    body: form,
  });
  assert.equal(uploadResponse.status, 201);
  const uploadBody = await uploadResponse.json() as {
    item: { id: string; imageUrl: string };
  };

  const key = new URL(uploadBody.item.imageUrl).searchParams.get("key");
  assert.ok(key);
  const imageResponse = await fetch(`${baseUrl}/api/gallery-image?key=${encodeURIComponent(key)}`);
  assert.equal(imageResponse.status, 200);
  assert.equal(imageResponse.headers.get("content-type"), "image/png");

  const deleteResponse = await fetch(`${baseUrl}/api/admin/gallery/${uploadBody.item.id}`, {
    method: "DELETE",
    headers: { Origin: "http://127.0.0.1" },
  });
  assert.equal(deleteResponse.status, 204);

  const afterDelete = await fetch(`${baseUrl}/api/gallery-image?key=${encodeURIComponent(key)}`);
  assert.equal(afterDelete.status, 404);
});

test("admin upload rejects oversized caption instead of truncating it", async () => {
  const validPng = await sharp({
    create: {
      width: 1,
      height: 1,
      channels: 3,
      background: { r: 0, g: 0, b: 0 },
    },
  }).png().toBuffer();
  const form = new FormData();
  form.append("file", new Blob([validPng], { type: "image/png" }), "small.png");
  form.append("caption", "x".repeat(121));

  const response = await fetch(`${baseUrl}/api/admin/upload`, {
    method: "POST",
    headers: { Origin: "http://127.0.0.1" },
    body: form,
  });
  assert.equal(response.status, 400);
});

test("admin upload rate limit caps repeated attempts from one client", async () => {
  const statuses: number[] = [];
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const response = await fetch(`${baseUrl}/api/admin/upload`, {
      method: "POST",
      headers: { Origin: "http://127.0.0.1" },
    });
    statuses.push(response.status);
  }
  assert.ok(statuses.includes(429));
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

test("production config rejects insecure origins and enabled local bypasses", () => {
  const result = validateProductionConfig({
    NODE_ENV: "production",
    WEB_ORIGIN: "http://tattoo.example",
    PUBLIC_API_URL: "https://api.tattoo.example",
    DATABASE_URL: "postgresql://gallery:secret@db.example/gallery?sslmode=require",
    R2_ACCOUNT_ID: "a".repeat(32),
    R2_ACCESS_KEY_ID: "test-key",
    R2_SECRET_ACCESS_KEY: "test-secret",
    R2_BUCKET_NAME: "tattoo-gallery",
    ACCESS_TEAM_DOMAIN: "studio.cloudflareaccess.com",
    ACCESS_AUD: "test-audience",
    ADMIN_EMAIL: "admin@example.com",
    LOCAL_ADMIN_AUTH: "true",
  } as NodeJS.ProcessEnv);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.missing.includes("WEB_ORIGIN"));
    assert.ok(result.missing.includes("LOCAL_ADMIN_AUTH"));
  }
});

test("production config accepts complete secure settings", () => {
  const result = validateProductionConfig({
    NODE_ENV: "production",
    WEB_ORIGIN: "https://tattoo.example",
    PUBLIC_API_URL: "https://api.tattoo.example",
    DATABASE_URL: "postgresql://gallery:secret@db.example/gallery?sslmode=require",
    R2_ACCOUNT_ID: "a".repeat(32),
    R2_ACCESS_KEY_ID: "test-key",
    R2_SECRET_ACCESS_KEY: "test-secret",
    R2_BUCKET_NAME: "tattoo-gallery",
    ACCESS_TEAM_DOMAIN: "studio.cloudflareaccess.com",
    ACCESS_AUD: "test-audience",
    ADMIN_EMAIL: "admin@example.com",
    TRUST_PROXY_HOPS: "1",
  } as NodeJS.ProcessEnv);
  assert.deepEqual(result, { ok: true });
});
