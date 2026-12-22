import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import test from "node:test";
import { decryptBackupFile, encryptBackupStream } from "../src/backup-crypto.js";

test("encrypted database backup round-trips with AES-GCM authentication", async () => {
  const directory = await mkdtemp(join(tmpdir(), "tattoo-backup-crypto-"));
  const encryptedPath = join(directory, "backup.tcb");
  const decryptedPath = join(directory, "restored.dump");
  const key = Buffer.alloc(32, 0x5a);
  const original = Buffer.from("sample database dump contents");
  try {
    await encryptBackupStream(Readable.from([original]), encryptedPath, key);
    await decryptBackupFile(encryptedPath, decryptedPath, key);
    assert.deepEqual(await readFile(decryptedPath), original);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("encrypted database backup rejects tampering", async () => {
  const directory = await mkdtemp(join(tmpdir(), "tattoo-backup-crypto-"));
  const encryptedPath = join(directory, "backup.tcb");
  const decryptedPath = join(directory, "restored.dump");
  const key = Buffer.alloc(32, 0xa5);
  try {
    await encryptBackupStream(Readable.from([Buffer.from("protected backup data")]), encryptedPath, key);
    const encrypted = await readFile(encryptedPath);
    encrypted[encrypted.length - 1] ^= 0xff;
    await writeFile(encryptedPath, encrypted);
    await assert.rejects(decryptBackupFile(encryptedPath, decryptedPath, key));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
