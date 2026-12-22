import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open } from "node:fs/promises";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const headerLength = 17;
const tagLength = 16;

export async function encryptBackupStream(source: Readable, outputPath: string, key: Buffer) {
  if (key.length !== 32) throw new Error("Backup encryption key must be 32 bytes.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const output = createWriteStream(outputPath, { flags: "wx", mode: 0o600 });
  await new Promise<void>((resolve, reject) => {
    output.once("open", () => resolve());
    output.once("error", reject);
  });
  output.write(Buffer.concat([Buffer.from("TCBK1"), iv]));

  const appendAuthTag = new Transform({
    transform(chunk, _encoding, callback) {
      callback(null, chunk);
    },
    flush(callback) {
      callback(null, cipher.getAuthTag());
    },
  });

  try {
    await pipeline(source, cipher, appendAuthTag, output);
  } catch (error) {
    output.destroy();
    throw error;
  }
}

export async function decryptBackupFile(inputPath: string, outputPath: string, key: Buffer) {
  if (key.length !== 32) throw new Error("Backup encryption key must be 32 bytes.");
  const file = await open(inputPath, "r");
  try {
    const fileStats = await file.stat();
    if (fileStats.size < headerLength + tagLength) {
      throw new Error("Encrypted database backup is truncated.");
    }

    const header = Buffer.alloc(headerLength);
    await file.read(header, 0, header.length, 0);
    if (header.subarray(0, 5).toString("ascii") !== "TCBK1") {
      throw new Error("Unsupported encrypted database backup format.");
    }

    const tag = Buffer.alloc(tagLength);
    await file.read(tag, 0, tag.length, fileStats.size - tagLength);
    const decipher = createDecipheriv("aes-256-gcm", key, header.subarray(5, headerLength));
    decipher.setAuthTag(tag);

    await pipeline(
      createReadStream(inputPath, { start: headerLength, end: fileStats.size - tagLength - 1 }),
      decipher,
      createWriteStream(outputPath, { flags: "wx", mode: 0o600 }),
    );
  } finally {
    await file.close();
  }
}
