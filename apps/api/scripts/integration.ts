import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { z } from "zod";

const integrationConfig = z.object({
  INTEGRATION_DATABASE_URL: z.string().url().refine((value) => {
    const url = new URL(value);
    return ["postgres:", "postgresql:"].includes(url.protocol) &&
      /(?:staging|test|integration|restore)/i.test(url.pathname);
  }),
  INTEGRATION_R2_ACCOUNT_ID: z.string().min(1),
  INTEGRATION_R2_ACCESS_KEY_ID: z.string().min(1),
  INTEGRATION_R2_SECRET_ACCESS_KEY: z.string().min(1),
  INTEGRATION_R2_BUCKET_NAME: z.string().regex(/(?:staging|test|integration|restore)/i),
  INTEGRATION_CONFIRM_WRITES: z.literal("YES"),
}).safeParse(process.env);

if (!integrationConfig.success) {
  throw new Error("Provide dedicated staging/test PostgreSQL and R2 settings, plus INTEGRATION_CONFIRM_WRITES=YES.");
}

const config = integrationConfig.data;
const database = new Pool({ connectionString: config.INTEGRATION_DATABASE_URL });
const storage = new S3Client({
  region: "auto",
  endpoint: `https://${config.INTEGRATION_R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: config.INTEGRATION_R2_ACCESS_KEY_ID,
    secretAccessKey: config.INTEGRATION_R2_SECRET_ACCESS_KEY,
  },
});
const objectKey = `ops-checks/${randomUUID()}.json`;
let objectCreated = false;

try {
  const databaseResult = await database.query<{ database_ok: number; gallery_table: string | null }>(
    "SELECT 1 AS database_ok, to_regclass('public.gallery')::text AS gallery_table",
  );
  if (databaseResult.rows[0]?.database_ok !== 1 || !databaseResult.rows[0].gallery_table) {
    throw new Error("Staging PostgreSQL is reachable but its gallery table is missing.");
  }
  console.info(JSON.stringify({ event: "integration_check_passed", check: "postgresql" }));

  await storage.send(new HeadBucketCommand({ Bucket: config.INTEGRATION_R2_BUCKET_NAME }));
  const payload = Buffer.from(JSON.stringify({ check: "r2", createdAt: new Date().toISOString() }));
  await storage.send(new PutObjectCommand({
    Bucket: config.INTEGRATION_R2_BUCKET_NAME,
    Key: objectKey,
    Body: payload,
    ContentLength: payload.byteLength,
    ContentType: "application/json",
  }));
  objectCreated = true;

  const storedObject = await storage.send(new GetObjectCommand({
    Bucket: config.INTEGRATION_R2_BUCKET_NAME,
    Key: objectKey,
  }));
  const retrievedPayload = await storedObject.Body?.transformToByteArray();
  if (!retrievedPayload || !Buffer.from(retrievedPayload).equals(payload)) {
    throw new Error("R2 integration object did not round-trip intact.");
  }
  console.info(JSON.stringify({ event: "integration_check_passed", check: "r2_put_get" }));

  await storage.send(new DeleteObjectCommand({
    Bucket: config.INTEGRATION_R2_BUCKET_NAME,
    Key: objectKey,
  }));
  objectCreated = false;
  console.info(JSON.stringify({ event: "integration_check_passed", check: "r2_delete" }));
} catch (error) {
  console.error(JSON.stringify({
    event: "integration_check_failed",
    error: error instanceof Error ? error.message : "Unknown integration failure.",
  }));
  process.exitCode = 1;
} finally {
  if (objectCreated) {
    try {
      await storage.send(new DeleteObjectCommand({
        Bucket: config.INTEGRATION_R2_BUCKET_NAME,
        Key: objectKey,
      }));
    } catch (cleanupError) {
      console.error("Could not remove the temporary staging R2 integration object.", cleanupError);
      process.exitCode = 1;
    }
  }
  await database.end();
  storage.destroy();
}
