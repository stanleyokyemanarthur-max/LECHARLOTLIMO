import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getKey() {
  const raw = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;
  if (!raw) return null;
  // Accept 64-char hex or base64 of 32 bytes
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, "hex");
  }
  const buf = Buffer.from(raw, "base64");
  if (buf.length === 32) return buf;
  // Fallback: derive 32 bytes via sha256 of arbitrary secret
  return crypto.createHash("sha256").update(raw).digest();
}

export function isEncryptionConfigured() {
  return !!process.env.GOOGLE_TOKEN_ENCRYPTION_KEY;
}

export function encryptToken(plaintext) {
  if (plaintext == null || plaintext === "") return null;
  const key = getKey();
  if (!key) throw new Error("GOOGLE_TOKEN_ENCRYPTION_KEY is not configured");
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptToken(ciphertext) {
  if (ciphertext == null || ciphertext === "") return null;
  const key = getKey();
  if (!key) throw new Error("GOOGLE_TOKEN_ENCRYPTION_KEY is not configured");
  const parts = String(ciphertext).split(":");
  if (parts.length !== 3) throw new Error("Invalid encrypted token format");
  const iv = Buffer.from(parts[0], "base64");
  const tag = Buffer.from(parts[1], "base64");
  const data = Buffer.from(parts[2], "base64");
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return decrypted.toString("utf8");
}
