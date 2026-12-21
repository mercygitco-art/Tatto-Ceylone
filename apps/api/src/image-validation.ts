import sharp, { type Metadata, type Sharp } from "sharp";
import { z } from "zod";

const maxPixels = 40_000_000;
const maxDimension = 12_000;
const maxOutputBytes = 15 * 1024 * 1024;

const supportedFormats = {
  "image/jpeg": { format: "jpeg", extension: "jpg" },
  "image/png": { format: "png", extension: "png" },
  "image/webp": { format: "webp", extension: "webp" },
} as const;
const supportedMimeTypeSchema = z.enum(["image/jpeg", "image/png", "image/webp"]);

export class ImageValidationError extends Error {
  constructor(message: string, readonly status: 413 | 415) {
    super(message);
    this.name = "ImageValidationError";
  }
}

export async function normalizeUploadedImage(bytes: Buffer, declaredType: string) {
  const parsedType = supportedMimeTypeSchema.safeParse(declaredType);
  if (!parsedType.success) {
    throw new ImageValidationError("Use a valid JPEG, PNG, or WebP image.", 415);
  }
  const output = supportedFormats[parsedType.data];

  let pipeline: Sharp;
  let metadata: Metadata;
  try {
    pipeline = sharp(bytes, {
      failOn: "error",
      limitInputPixels: maxPixels,
      sequentialRead: true,
    });
    metadata = await pipeline.metadata();
  } catch {
    throw new ImageValidationError("The uploaded file is not a valid supported image.", 415);
  }

  if (
    metadata.format !== output.format ||
    !metadata.width ||
    !metadata.height ||
    (metadata.pages ?? 1) !== 1
  ) {
    throw new ImageValidationError("Use a valid, non-animated JPEG, PNG, or WebP image.", 415);
  }

  if (
    metadata.width > maxDimension ||
    metadata.height > maxDimension ||
    metadata.width * metadata.height > maxPixels
  ) {
    throw new ImageValidationError("Images must be at most 12,000 pixels per side and 40 megapixels.", 413);
  }

  let normalized: Buffer;
  try {
    const transformer = sharp(bytes, {
      failOn: "error",
      limitInputPixels: maxPixels,
      sequentialRead: true,
    }).rotate();

    if (output.format === "jpeg") {
      normalized = await transformer.jpeg({ quality: 85, mozjpeg: true }).toBuffer();
    } else if (output.format === "png") {
      normalized = await transformer.png({ compressionLevel: 9 }).toBuffer();
    } else {
      normalized = await transformer.webp({ quality: 85 }).toBuffer();
    }
  } catch {
    throw new ImageValidationError("The uploaded image could not be safely decoded.", 415);
  }

  if (normalized.length > maxOutputBytes) {
    throw new ImageValidationError("The processed image must be 15 MB or smaller.", 413);
  }

  return {
    bytes: normalized,
    contentType: declaredType,
    extension: output.extension,
  };
}
