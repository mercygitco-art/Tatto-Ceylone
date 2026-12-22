import cors from "cors";
import express from "express";
import helmet from "helmet";
import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import galleryRoutes, { closeGalleryStorageClient } from "./gallery-routes.js";
import { closeGalleryStore, getGalleryStore } from "./gallery-store.js";
import { createRateLimit, logRequest } from "./security-middleware.js";

const allowedOrigins = (process.env.WEB_ORIGIN ?? "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const r2BucketName = process.env.R2_BUCKET_NAME;
const readinessR2Client = process.env.R2_ACCOUNT_ID &&
  process.env.R2_ACCESS_KEY_ID &&
  process.env.R2_SECRET_ACCESS_KEY
  ? new S3Client({
      region: "auto",
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      },
    })
  : null;
let r2ReadinessCache: { available: boolean; checkedAt: number } | null = null;
let r2ReadinessInFlight: Promise<boolean> | null = null;

async function checkR2Readiness() {
  if (!readinessR2Client || !r2BucketName) return false;
  if (r2ReadinessCache && Date.now() - r2ReadinessCache.checkedAt < 60_000) {
    return r2ReadinessCache.available;
  }
  if (!r2ReadinessInFlight) {
    r2ReadinessInFlight = readinessR2Client.send(new HeadBucketCommand({ Bucket: r2BucketName }))
      .then(() => true)
      .catch((error: unknown) => {
        console.error("Readiness check could not access the R2 bucket.", error);
        return false;
      })
      .then((available) => {
        r2ReadinessCache = { available, checkedAt: Date.now() };
        return available;
      })
      .finally(() => {
        r2ReadinessInFlight = null;
      });
  }
  return r2ReadinessInFlight;
}

export const app = express();

export async function closeAppResources() {
  readinessR2Client?.destroy();
  closeGalleryStorageClient();
  await closeGalleryStore();
}
const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 5) {
  throw new Error("TRUST_PROXY_HOPS must be an integer between 0 and 5.");
}

app.disable("x-powered-by");
app.set("trust proxy", trustProxyHops);
app.use(logRequest);
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" },
}));
app.use((_request, response, next) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(new Error("Origin is not allowed."));
  },
  credentials: true,
  methods: ["GET", "POST", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Cf-Access-Jwt-Assertion"],
}));
app.use(express.json({ limit: "1mb" }));
app.use("/api", createRateLimit({ windowMs: 60_000, limit: 120, name: "public" }));
app.use("/api/admin", createRateLimit({ windowMs: 60_000, limit: 30, name: "admin" }));

app.get("/api/health/live", (_request, response) => {
  response.setHeader("Cache-Control", "no-store");
  response.json({ status: "ok", service: "tattoo-ceylon-api" });
});

async function readinessCheck(_request: express.Request, response: express.Response) {
  response.setHeader("Cache-Control", "no-store");
  const checks: Record<string, "ok" | "unavailable"> = {
    database: "unavailable",
    storage: "unavailable",
  };
  try {
    await getGalleryStore().list(1);
    checks.database = "ok";
  } catch (error) {
    console.error("Readiness check could not read gallery database.", error);
  }

  if (process.env.NODE_ENV === "development" && process.env.LOCAL_GALLERY_STORAGE === "true") {
    checks.storage = "ok";
  } else if (await checkR2Readiness()) {
    checks.storage = "ok";
  }

  const ready = Object.values(checks).every((status) => status === "ok");
  response.status(ready ? 200 : 503).json({
    status: ready ? "ok" : "unavailable",
    service: "tattoo-ceylon-api",
    checks,
  });
}

app.get("/api/health/ready", readinessCheck);
app.get("/api/health", readinessCheck);

app.use("/api", galleryRoutes);

app.use((_request, response) => {
  response.status(404).json({ error: "Not found" });
});

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  if (error instanceof Error && error.message === "Origin is not allowed.") {
    response.status(403).json({ error: "Origin is not allowed." });
    return;
  }
  console.error("API request failed.", error);
  response.status(500).json({ error: "The request could not be completed." });
});
