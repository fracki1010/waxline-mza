import { isValidDbName } from "./models/company.js";
import type { CloudinaryConfig } from "./services/photo-store.js";

export interface Config {
  mongoUri: string;
  port: number;
  allowedOrigins: string[];
  controlDbName: string;
  // Absent when CLOUDINARY_URL is not set: photos are then unavailable and the rest works.
  cloudinary?: CloudinaryConfig;
}

const fail = (name: string, why: string): never => {
  throw new TypeError(`${name} ${why}`);
};

export function controlDbNameOf(env: Record<string, string | undefined>): string {
  const controlDbName = env.CONTROL_DB_NAME?.trim() || "waxline_control";
  if (!isValidDbName(controlDbName)) {
    fail(
      "CONTROL_DB_NAME",
      "must be 1 to 38 letters, digits, hyphens or underscores, and not a MongoDB system database",
    );
  }
  return controlDbName;
}

// The messages never repeat the value: it holds the secret.
function cloudinaryOf(env: Record<string, string | undefined>): CloudinaryConfig | undefined {
  const url = env.CLOUDINARY_URL?.trim();
  if (!url) return undefined;
  const match = /^cloudinary:\/\/([\w-]+):([\w-]+)@([\w-]+)$/.exec(url);
  if (match === null) return fail("CLOUDINARY_URL", "must look like cloudinary://key:secret@cloud");
  // The base is only for the local stand-in used by tests; it defaults to Cloudinary itself.
  const rawBase = env.CLOUDINARY_API_BASE?.trim() || "https://api.cloudinary.com";
  let base: URL | undefined;
  try {
    base = new URL(rawBase);
  } catch {
    // reported below
  }
  const local = base?.protocol === "http:" && ["localhost", "127.0.0.1"].includes(base.hostname);
  if (base === undefined || (base.protocol !== "https:" && !local)) {
    return fail("CLOUDINARY_API_BASE", "must be an https URL, or http on localhost");
  }
  return { key: match[1]!, secret: match[2]!, cloud: match[3]!, base: base.origin };
}

export function loadConfig(env: Record<string, string | undefined>): Config {
  const mongoUri = env.MONGODB_URI?.trim();
  if (!mongoUri) fail("MONGODB_URI", "is required");

  const allowedOrigins = (env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      try {
        const url = new URL(entry);
        if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error();
        return url.origin;
      } catch {
        return fail("ALLOWED_ORIGINS", "must hold http(s) URLs");
      }
    });
  if (allowedOrigins.length === 0) fail("ALLOWED_ORIGINS", "is required");

  const rawPort = env.PORT?.trim() ?? "";
  const port = rawPort === "" ? 8080 : Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    fail("PORT", "must be an integer from 1 to 65535");
  }

  const cloudinary = cloudinaryOf(env);
  return {
    mongoUri: mongoUri!,
    port,
    allowedOrigins,
    controlDbName: controlDbNameOf(env),
    ...(cloudinary ? { cloudinary } : {}),
  };
}
