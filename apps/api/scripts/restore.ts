import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm, stat, unlink } from "node:fs/promises";
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Pool } from "pg";
import { z } from "zod";
import { decryptBackupFile } from "../src/backup-crypto.js";

const restoreEnvironment = z.object({
  DATABASE_URL: z.string().url(),
  RESTORE_TARGET_DATABASE_URL: z.string().url(),
  R2_ACCOUNT_ID: z.string().min(1),
  R2_BUCKET_NAME: z.string().min(1),
  BACKUP_R2_ACCOUNT_ID: z.string().min(1),
  BACKUP_R2_ACCESS_KEY_ID: z.string().min(1),
  BACKUP_R2_SECRET_ACCESS_KEY: z.string().min(1),
  BACKUP_R2_BUCKET_NAME: z.string().min(1),
  BACKUP_ENCRYPTION_KEY_ID: z.string().regex(/^[A-Za-z0-9._-]{1,64}$/),
  BACKUP_ENCRYPTION_KEY_BASE64: z.string().min(1),
  BACKUP_RUN_ID: z.string().regex(/^(latest|[0-9TZ-]+)$/).default("latest"),
  RESTORE_CONFIRM_TARGET_NAME: z.string().min(1),
  RESTORE_RESET_STAGING: z.literal("YES"),
  RESTORE_TARGET_R2_ACCOUNT_ID: z.string().min(1),
  RESTORE_TARGET_R2_ACCESS_KEY_ID: z.string().min(1),
  RESTORE_TARGET_R2_SECRET_ACCESS_KEY: z.string().min(1),
  RESTORE_TARGET_R2_BUCKET_NAME: z.string().min(1),
}).safeParse(process.env);

if (!restoreEnvironment.success) {
  throw new Error(`Restore configuration is missing or invalid: ${restoreEnvironment.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
}

const config = restoreEnvironment.data;
const sourceDatabase = new URL(config.DATABASE_URL);
const targetDatabase = new URL(config.RESTORE_TARGET_DATABASE_URL);
const targetDatabaseName = decodeURIComponent(targetDatabase.pathname.slice(1));
function identifiesStagingTarget(value: string) {
  return /(^|[-_])(staging|test|restore)([-_]|$)/i.test(value);
}

if (!identifiesStagingTarget(targetDatabaseName)) {
  throw new Error("Restore target database name must clearly identify a staging, test, or restore database.");
}
if (!identifiesStagingTarget(config.RESTORE_TARGET_R2_BUCKET_NAME)) {
  throw new Error("Restore target R2 bucket name must clearly identify a staging, test, or restore bucket.");
}
if (config.RESTORE_CONFIRM_TARGET_NAME !== `${targetDatabaseName}:${config.RESTORE_TARGET_R2_BUCKET_NAME}`) {
  throw new Error("RESTORE_CONFIRM_TARGET_NAME must exactly match the staging database and bucket names.");
}
if (
  sourceDatabase.hostname === targetDatabase.hostname &&
  sourceDatabase.port === targetDatabase.port &&
  sourceDatabase.pathname === targetDatabase.pathname
) {
  throw new Error("Restore target must not be the production source database.");
}
if (
  config.R2_ACCOUNT_ID === config.RESTORE_TARGET_R2_ACCOUNT_ID &&
  config.R2_BUCKET_NAME === config.RESTORE_TARGET_R2_BUCKET_NAME
) {
  throw new Error("Restore target bucket must not be the production source bucket.");
}

const encryptionKey = Buffer.from(config.BACKUP_ENCRYPTION_KEY_BASE64, "base64");
if (encryptionKey.length !== 32) {
  throw new Error("BACKUP_ENCRYPTION_KEY_BASE64 must decode to exactly 32 bytes.");
}

const manifestSchema = z.object({
  formatVersion: z.literal(1),
  runId: z.string().regex(/^[0-9TZ-]+$/),
  completedAt: z.string().datetime(),
  database: z.object({
    key: z.string(),
    encrypted: z.literal(true),
    algorithm: z.literal("AES-256-GCM"),
    keyId: z.string().regex(/^[A-Za-z0-9._-]{1,64}$/),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    size: z.number().int().positive(),
  }),
  media: z.array(z.object({
    key: z.string().regex(/^gallery\/[0-9a-f-]{36}\.(jpg|png|webp)$/),
    backupKey: z.string(),
    size: z.number().int().nonnegative().max(15 * 1024 * 1024),
    contentType: z.string().min(1),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  })),
});

function createR2Client(accountId: string, accessKeyId: string, secretAccessKey: string) {
  return new S3Client({
    region: "auto",
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });
}

function pgEnvironment(databaseUrl: string) {
  const parsed = new URL(databaseUrl);
  if (!["postgres:", "postgresql:"].includes(parsed.protocol) || !parsed.hostname || !parsed.pathname.slice(1)) {
    throw new Error("Restore database URL must include a PostgreSQL host and database name.");
  }
  const environment = { ...process.env };
  environment.PGHOST = parsed.hostname;
  environment.PGPORT = parsed.port || "5432";
  environment.PGUSER = decodeURIComponent(parsed.username);
  environment.PGPASSWORD = decodeURIComponent(parsed.password);
  environment.PGDATABASE = decodeURIComponent(parsed.pathname.slice(1));
  environment.PGSSLMODE = parsed.searchParams.get("sslmode") ?? "require";
  return environment;
}

async function sha256File(path: string) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

function getErrorStatus(error: unknown) {
  if (typeof error !== "object" || error === null || !("$metadata" in error)) return 0;
  const metadata = error.$metadata;
  return typeof metadata === "object" && metadata !== null && "httpStatusCode" in metadata &&
    typeof metadata.httpStatusCode === "number"
    ? metadata.httpStatusCode
    : 0;
}

async function findLatestCompleteBackup(backupClient: S3Client) {
  const prefixes: string[] = [];
  let continuationToken: string | undefined;
  do {
    const page = await backupClient.send(new ListObjectsV2Command({
      Bucket: config.BACKUP_R2_BUCKET_NAME,
      Delimiter: "/",
      ContinuationToken: continuationToken,
    }));
    for (const prefix of page.CommonPrefixes ?? []) {
      if (prefix.Prefix) prefixes.push(prefix.Prefix.replace(/\/$/, ""));
    }
    continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
  } while (continuationToken);

  for (const runId of prefixes.sort().reverse()) {
    if (!/^[0-9TZ-]+$/.test(runId)) continue;
    try {
      const response = await backupClient.send(new GetObjectCommand({
        Bucket: config.BACKUP_R2_BUCKET_NAME,
        Key: `${runId}/manifest.json`,
      }));
      const text = await response.Body?.transformToString();
      if (!text) continue;
      let payload: unknown;
      try {
        payload = JSON.parse(text);
      } catch {
        continue;
      }
      const manifest = manifestSchema.safeParse(payload);
      if (manifest.success && manifest.data.runId === runId) return runId;
    } catch (error) {
      if (getErrorStatus(error) === 404) continue;
      throw error;
    }
  }
  throw new Error("No complete backup manifest was found in the backup bucket.");
}

const backupClient = createR2Client(
  config.BACKUP_R2_ACCOUNT_ID,
  config.BACKUP_R2_ACCESS_KEY_ID,
  config.BACKUP_R2_SECRET_ACCESS_KEY,
);
const targetStorageClient = createR2Client(
  config.RESTORE_TARGET_R2_ACCOUNT_ID,
  config.RESTORE_TARGET_R2_ACCESS_KEY_ID,
  config.RESTORE_TARGET_R2_SECRET_ACCESS_KEY,
);
let backupRunId = config.BACKUP_RUN_ID;
const runDirectory = await mkdtemp(join(tmpdir(), "tattoo-ceylon-restore-"));
const encryptedDumpPath = join(runDirectory, "database.tcb");
const decryptedDumpPath = join(runDirectory, "database.dump");

try {
  if (backupRunId === "latest") {
    backupRunId = await findLatestCompleteBackup(backupClient);
  }
  const manifestResponse = await backupClient.send(new GetObjectCommand({
    Bucket: config.BACKUP_R2_BUCKET_NAME,
    Key: `${backupRunId}/manifest.json`,
  }));
  const manifestText = await manifestResponse.Body?.transformToString();
  if (!manifestText) throw new Error("Backup manifest is empty.");
  const manifestResult = manifestSchema.safeParse(JSON.parse(manifestText));
  if (!manifestResult.success || manifestResult.data.runId !== backupRunId) {
    throw new Error("Backup manifest is invalid or does not match the requested run.");
  }
  const manifest = manifestResult.data;
  if (manifest.database.key !== `${backupRunId}/postgres.dump.tcb`) {
    throw new Error("Backup manifest contains an unexpected database object key.");
  }
  if (manifest.database.keyId !== config.BACKUP_ENCRYPTION_KEY_ID) {
    throw new Error("The selected encryption key ID does not match this backup.");
  }

  const encryptedResponse = await backupClient.send(new GetObjectCommand({
    Bucket: config.BACKUP_R2_BUCKET_NAME,
    Key: manifest.database.key,
  }));
  if (!encryptedResponse.Body) throw new Error("Encrypted database backup is missing.");
  await pipeline(
    encryptedResponse.Body as NodeJS.ReadableStream,
    createWriteStream(encryptedDumpPath, { flags: "wx", mode: 0o600 }),
  );
  if (await stat(encryptedDumpPath).then((value) => value.size) !== manifest.database.size) {
    throw new Error("Encrypted database backup size does not match its manifest.");
  }
  if (await sha256File(encryptedDumpPath) !== manifest.database.sha256) {
    throw new Error("Encrypted database backup checksum does not match its manifest.");
  }

  await decryptBackupFile(encryptedDumpPath, decryptedDumpPath, encryptionKey);

  const stagingDatabase = new Pool({ connectionString: config.RESTORE_TARGET_DATABASE_URL });
  try {
    await stagingDatabase.query("DROP SCHEMA IF EXISTS public CASCADE");
    await stagingDatabase.query("CREATE SCHEMA public");
  } finally {
    await stagingDatabase.end();
  }

  let cleanupContinuationToken: string | undefined;
  do {
    const existing = await targetStorageClient.send(new ListObjectsV2Command({
      Bucket: config.RESTORE_TARGET_R2_BUCKET_NAME,
      Prefix: "gallery/",
      ContinuationToken: cleanupContinuationToken,
    }));
    const existingKeys = (existing.Contents ?? [])
      .flatMap((object) => object.Key ? [{ Key: object.Key }] : []);
    if (existingKeys.length > 0) {
      const deleted = await targetStorageClient.send(new DeleteObjectsCommand({
        Bucket: config.RESTORE_TARGET_R2_BUCKET_NAME,
        Delete: { Objects: existingKeys, Quiet: true },
      }));
      if (deleted.Errors?.length) {
        throw new Error(`Could not clear ${deleted.Errors.length} existing staging images.`);
      }
    }
    cleanupContinuationToken = existing.IsTruncated ? existing.NextContinuationToken : undefined;
  } while (cleanupContinuationToken);

  const pgRestore = spawn("pg_restore", ["--format=custom", "--exit-on-error", "--single-transaction", "--no-owner", "--no-acl"], {
    env: pgEnvironment(config.RESTORE_TARGET_DATABASE_URL),
    stdio: ["pipe", "ignore", "pipe"],
    windowsHide: true,
  });
  let stderr = "";
  pgRestore.stderr.setEncoding("utf8");
  pgRestore.stderr.on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-16_384);
  });
  const restoreExit = new Promise<number | null>((resolvePromise) => {
    pgRestore.once("error", () => resolvePromise(null));
    pgRestore.once("close", resolvePromise);
  });
  await pipeline(createReadStream(decryptedDumpPath), pgRestore.stdin);
  const restoreCode = await restoreExit;
  if (restoreCode !== 0) throw new Error(`pg_restore failed (${restoreCode}): ${stderr.trim()}`);

  const restoredDatabase = new Pool({ connectionString: config.RESTORE_TARGET_DATABASE_URL });
  let restoredKeys: string[];
  try {
    const result = await restoredDatabase.query<{ object_key: string }>(
      "SELECT object_key FROM gallery",
    );
    restoredKeys = result.rows.map((row) => row.object_key);
  } finally {
    await restoredDatabase.end();
  }
  const backedUpKeys = new Set(manifest.media.map((item) => item.key));
  const missingMediaCount = restoredKeys.filter((key) => !backedUpKeys.has(key)).length;
  if (missingMediaCount > 0) {
    throw new Error(`Backup is inconsistent: ${missingMediaCount} database gallery records have no backed-up image.`);
  }

  let restoredObjects = 0;
  for (const media of manifest.media) {
    if (media.backupKey !== `${backupRunId}/media/${media.key}`) {
      throw new Error("Backup manifest contains an unexpected media object key.");
    }
    const response = await backupClient.send(new GetObjectCommand({
      Bucket: config.BACKUP_R2_BUCKET_NAME,
      Key: media.backupKey,
    }));
    const bytes = await response.Body?.transformToByteArray();
    if (!bytes) throw new Error(`Backup media object ${media.backupKey} is missing.`);
    const digest = createHash("sha256").update(bytes).digest("hex");
    if (bytes.byteLength !== media.size || digest !== media.sha256) {
      throw new Error(`Backup media object ${media.backupKey} failed integrity verification.`);
    }
    await targetStorageClient.send(new PutObjectCommand({
      Bucket: config.RESTORE_TARGET_R2_BUCKET_NAME,
      Key: media.key,
      Body: bytes,
      ContentLength: bytes.byteLength,
      ContentType: media.contentType,
    }));
    restoredObjects += 1;
  }

  console.info(JSON.stringify({
    event: "restore_completed",
    runId: backupRunId,
    restoredObjects,
    targetDatabaseHost: targetDatabase.hostname,
    targetBucket: config.RESTORE_TARGET_R2_BUCKET_NAME,
  }));
} catch (error) {
  console.error(JSON.stringify({
    event: "restore_failed",
    runId: backupRunId,
    error: error instanceof Error ? error.message : "Unknown restore error.",
  }));
  process.exitCode = 1;
} finally {
  await unlink(encryptedDumpPath).catch(() => undefined);
  await unlink(decryptedDumpPath).catch(() => undefined);
  await rm(runDirectory, { recursive: true, force: true });
  backupClient.destroy();
  targetStorageClient.destroy();
}
