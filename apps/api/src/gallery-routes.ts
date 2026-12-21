import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { Router, type Request, type Response } from "express";
import multer from "multer";
import { requireAdmin } from "./access-auth.js";
import { getGalleryStore, type GalleryRecord } from "./gallery-store.js";

const maxFileSize = 15 * 1024 * 1024;
const allowedOrigins = (process.env.WEB_ORIGIN ?? "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const publicApiUrl = (process.env.PUBLIC_API_URL ?? "http://localhost:4000").replace(/\/+$/, "");
const r2AccountId = process.env.R2_ACCOUNT_ID;
const r2BucketName = process.env.R2_BUCKET_NAME;
const r2Client = r2AccountId && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY
  ? new S3Client({
      region: "auto",
      endpoint: `https://${r2AccountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      },
    })
  : null;
const hasR2Settings = Boolean(
  r2AccountId ||
  r2BucketName ||
  process.env.R2_ACCESS_KEY_ID ||
  process.env.R2_SECRET_ACCESS_KEY,
);
const useLocalGalleryStorage = process.env.NODE_ENV === "development" &&
  process.env.LOCAL_GALLERY_STORAGE === "true" &&
  !hasR2Settings;
const localGalleryDirectory = resolve(
  process.env.LOCAL_GALLERY_UPLOAD_DIR ?? resolve(process.cwd(), "data", "gallery-uploads"),
);

const router = Router();
const receiveImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxFileSize, files: 1 },
}).single("file");

function storageConfigured() {
  return useLocalGalleryStorage || Boolean(r2Client && r2BucketName);
}

function localImagePath(objectKey: string) {
  const match = /^gallery\/([0-9a-f-]{36})\.(jpg|png|webp)$/.exec(objectKey);
  return match ? join(localGalleryDirectory, "gallery", `${match[1]}.${match[2]}`) : null;
}

function imageUrl(objectKey: string) {
  return `${publicApiUrl}/api/gallery-image?key=${encodeURIComponent(objectKey)}`;
}

function cleanText(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function publicGalleryItem(row: GalleryRecord) {
  return {
    id: row.id,
    caption: row.caption,
    altText: row.alt_text,
    createdAt: row.created_at,
    imageUrl: imageUrl(row.object_key),
  };
}

function hasValidImageSignature(bytes: Buffer) {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { contentType: "image/png", extension: "png" };
  }
  if (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) {
    return { contentType: "image/webp", extension: "webp" };
  }
  return null;
}

function respondToUploadError(error: unknown, response: Response) {
  if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
    response.status(413).json({ error: "Images must be 15 MB or smaller." });
    return true;
  }
  return false;
}

function requireUploadOrigin(request: Request, response: Response, next: () => void) {
  const origin = request.header("origin");
  if (!origin || !allowedOrigins.includes(origin)) {
    response.status(403).json({ error: "Upload requests must come from the configured website." });
    return;
  }
  next();
}

router.get("/gallery", async (request, response, next) => {
  const requestedLimit = Number(request.query.limit) || 2000;
  const limit = Math.max(1, Math.min(2000, Math.floor(requestedLimit)));
  try {
    const items = await getGalleryStore().list(limit);
    response.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
    response.json({ items: items.map(publicGalleryItem) });
  } catch (error) {
    next(error);
  }
});

router.get("/gallery-image", async (request, response, next) => {
  const objectKey = request.query.key;
  if (typeof objectKey !== "string" || !objectKey) {
    response.status(404).json({ error: "Image not found." });
    return;
  }
  if (!storageConfigured()) {
    response.status(503).json({ error: "Gallery storage is not configured." });
    return;
  }

  try {
    const hasObject = await getGalleryStore().hasObject(objectKey);
    if (!hasObject) {
      response.status(404).json({ error: "Image not found." });
      return;
    }

    let bytes: Buffer;
    let contentType: string;
    let etag = "";
    if (useLocalGalleryStorage) {
      const path = localImagePath(objectKey);
      if (!path) {
        response.status(404).json({ error: "Image not found." });
        return;
      }
      try {
        bytes = await readFile(path);
      } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT") {
          response.status(404).json({ error: "Image not found." });
          return;
        }
        throw error;
      }
      contentType = objectKey.endsWith(".jpg")
        ? "image/jpeg"
        : objectKey.endsWith(".png")
        ? "image/png"
        : "image/webp";
    } else {
      if (!r2Client || !r2BucketName) {
        response.status(503).json({ error: "Gallery storage is not configured." });
        return;
      }
      const object = await r2Client.send(new GetObjectCommand({
        Bucket: r2BucketName,
        Key: objectKey,
      }));
      const objectBytes = await object.Body?.transformToByteArray();
      if (!objectBytes) {
        response.status(404).json({ error: "Image not found." });
        return;
      }
      bytes = Buffer.from(objectBytes);
      contentType = object.ContentType ?? "application/octet-stream";
      etag = object.ETag ?? "";
    }

    response.setHeader("Content-Type", contentType);
    response.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (etag) response.setHeader("ETag", etag);
    response.send(bytes);
  } catch (error) {
    next(error);
  }
});

router.use("/admin", requireAdmin);

router.get("/admin/session", (_request, response) => {
  response.json({ email: response.locals.adminEmail });
});

router.get("/admin/gallery", async (_request, response, next) => {
  try {
    const items = await getGalleryStore().list(100);
    response.json({ items: items.map(publicGalleryItem) });
  } catch (error) {
    next(error);
  }
});

router.post("/admin/upload", requireUploadOrigin, (request: Request, response: Response, next) => {
  receiveImage(request, response, (error) => {
    if (error && respondToUploadError(error, response)) return;
    if (error) {
      next(error);
      return;
    }
    void saveUploadedImage(request, response).catch(next);
  });
});

async function saveUploadedImage(request: Request, response: Response) {
  if (!storageConfigured()) {
    response.status(503).json({ error: "Gallery storage is not configured." });
    return;
  }
  if (!request.file || request.file.size === 0) {
    response.status(400).json({ error: "Choose an image to upload." });
    return;
  }

  const detectedImage = hasValidImageSignature(request.file.buffer);
  if (!detectedImage || detectedImage.contentType !== request.file.mimetype) {
    response.status(415).json({ error: "Use a valid JPEG, PNG, or WebP image." });
    return;
  }

  const id = randomUUID();
  const objectKey = `gallery/${id}.${detectedImage.extension}`;
  const caption = cleanText(request.body.caption, 120);
  const altText = cleanText(request.body.altText, 240) || caption || "Tattoo by Tattoo Ceylon";
  const localPath = useLocalGalleryStorage ? localImagePath(objectKey) : null;

  if (useLocalGalleryStorage) {
    if (!localPath) throw new Error("Could not resolve the local gallery image path.");
    await mkdir(join(localGalleryDirectory, "gallery"), { recursive: true });
    await writeFile(localPath, request.file.buffer, { flag: "wx" });
  } else {
    if (!r2Client || !r2BucketName) {
      response.status(503).json({ error: "Gallery storage is not configured." });
      return;
    }
    await r2Client.send(new PutObjectCommand({
      Bucket: r2BucketName,
      Key: objectKey,
      Body: request.file.buffer,
      ContentType: detectedImage.contentType,
      CacheControl: "public, max-age=31536000, immutable",
    }));
  }

  try {
    await getGalleryStore().insert({
      id,
      object_key: objectKey,
      caption,
      alt_text: altText,
    });
  } catch (error) {
    try {
      if (useLocalGalleryStorage) {
        if (localPath) await unlink(localPath);
      } else if (r2Client && r2BucketName) {
        await r2Client.send(new DeleteObjectCommand({ Bucket: r2BucketName, Key: objectKey }));
      }
    } catch (cleanupError) {
      console.error("Could not remove an image after its gallery record failed to save.", cleanupError);
    }
    throw error;
  }

  response.status(201).json({
    item: { id, caption, altText, imageUrl: imageUrl(objectKey) },
  });
}

export default router;
