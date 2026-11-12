import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { fail } from "./ticketing";

function encryptionKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) fail(503, "Secure organizer applications are not configured.");
  return createHmac("sha256", secret).update("viticket:organizer-kyc:encryption:v1").digest();
}

export function encryptKyc(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64url")).join(".");
}

export function decryptKyc<T>(value: string): T {
  const [ivRaw, tagRaw, ciphertextRaw] = value.split(".");
  if (!ivRaw || !tagRaw || !ciphertextRaw) fail(500, "Organizer application data cannot be read.");
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivRaw, "base64url"));
    decipher.setAuthTag(Buffer.from(tagRaw, "base64url"));
    const plaintext = Buffer.concat([decipher.update(Buffer.from(ciphertextRaw, "base64url")), decipher.final()]);
    return JSON.parse(plaintext.toString("utf8")) as T;
  } catch {
    fail(500, "Organizer application data cannot be read.");
  }
}
