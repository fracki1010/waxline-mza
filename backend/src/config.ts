import { isValidDbName } from "./models/company.js";

export interface Config {
  mongoUri: string;
  port: number;
  allowedOrigins: string[];
  controlDbName: string;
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

  return { mongoUri: mongoUri!, port, allowedOrigins, controlDbName: controlDbNameOf(env) };
}
