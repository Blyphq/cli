import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";

export const s3ConnectionInput = z.object({
  uri: z.string().trim().min(1),
  region: z.string().trim().min(1).optional(),
  endpoint: z.string().trim().url().optional(),
  forcePathStyle: z.boolean().optional(),
  credentials: z.object({
    accessKeyId: z.string().trim().min(1),
    secretAccessKey: z.string().trim().min(1),
    sessionToken: z.string().trim().min(1).optional(),
  }).optional(),
});

// The CLI starts this server process. A restarted server cannot open its previous cookies.
const key = randomBytes(32);
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const MAX_COOKIE_BYTES = 4096;

export function s3SessionCookie(url: URL) {
  // Browser cookies are shared across ports on one host.
  const name = `blyp_studio_s3_${url.port || (url.protocol === "https:" ? "443" : "80")}`;
  const attributes = `Path=/api/trpc; HttpOnly; SameSite=Strict${url.protocol === "https:" ? "; Secure" : ""}`;
  const clear = `${name}=; ${attributes}; Max-Age=0`;

  return {
    clear,
    read(req: Request) {
      return req.headers.get("cookie")?.split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(`${name}=`))
        ?.slice(name.length + 1);
    },
    seal(connection: z.infer<typeof s3ConnectionInput>) {
      const nonce = randomBytes(NONCE_BYTES);
      const cipher = createCipheriv("aes-256-gcm", key, nonce);
      cipher.setAAD(Buffer.from(name));
      const ciphertext = Buffer.concat([cipher.update(JSON.stringify(connection), "utf8"), cipher.final()]);
      const value = Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]).toString("base64url");
      const cookie = `${name}=${value}; ${attributes}`;
      if (Buffer.byteLength(cookie) > MAX_COOKIE_BYTES) {
        throw new Error("This configuration is too large for a cookie. Uncheck the cookie option and try again.");
      }
      return cookie;
    },
    open(value: string) {
      if (value.length > MAX_COOKIE_BYTES) return null;
      const sealed = Buffer.from(value, "base64url");
      if (sealed.length <= NONCE_BYTES + TAG_BYTES) return null;
      try {
        const decipher = createDecipheriv("aes-256-gcm", key, sealed.subarray(0, NONCE_BYTES));
        decipher.setAAD(Buffer.from(name));
        decipher.setAuthTag(sealed.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES));
        const plaintext = Buffer.concat([
          decipher.update(sealed.subarray(NONCE_BYTES + TAG_BYTES)),
          decipher.final(),
        ]);
        return s3ConnectionInput.parse(JSON.parse(plaintext.toString("utf8")));
      } catch {
        return null;
      }
    },
  };
}
