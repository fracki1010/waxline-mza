import { createHash } from "node:crypto";

// Where photos are kept. Keys are made by the caller; nothing here knows companies or vehicles.
export interface PhotoStore {
  // Never overwrites a key that is there.
  put(key: string, jpeg: Buffer): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  // Succeeds when the photo is already gone.
  remove(key: string): Promise<void>;
}

export interface CloudinaryConfig {
  cloud: string;
  key: string;
  secret: string;
  base: string;
}

// Carries no detail: Cloudinary's answers and addresses can hold the key, the secret and public ids.
export class PhotoStoreError extends Error {
  constructor() {
    super("The photo store did not complete the request.");
    this.name = "PhotoStoreError";
  }
}

const TIMEOUT_MS = 10_000;
const LINK_SECONDS = 60;

export function createPhotoStore(config: CloudinaryConfig, now: () => Date): PhotoStore {
  const root = `${config.base}/v1_1/${config.cloud}/image`;
  const seconds = () => Math.floor(now().getTime() / 1000);
  // SHA-1 of the sorted `k=v` pairs joined with `&`, followed directly by the secret.
  const signed = (params: Record<string, string>) => ({
    ...params,
    api_key: config.key,
    signature: createHash("sha1")
      .update(
        Object.keys(params)
          .sort()
          .map((name) => `${name}=${params[name]}`)
          .join("&") + config.secret,
      )
      .digest("hex"),
  });
  const send = async <T>(
    url: string,
    init: RequestInit,
    read: (res: Response) => Promise<T>,
  ): Promise<T> => {
    try {
      const res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        redirect: "error",
      });
      return await read(res);
    } catch {
      throw new PhotoStoreError();
    }
  };
  const ensure = (res: Response) => {
    if (!res.ok) throw new Error();
  };

  return {
    put: (key, jpeg) => {
      const form = new FormData();
      form.set("file", new Blob([new Uint8Array(jpeg)], { type: "image/jpeg" }), "photo.jpg");
      const params = { public_id: key, type: "authenticated", overwrite: "false" };
      for (const [name, value] of Object.entries(
        signed({ ...params, timestamp: String(seconds()) }),
      )) {
        form.set(name, value);
      }
      return send(`${root}/upload`, { method: "POST", body: form }, async (res) => ensure(res));
    },

    get: (key) => {
      const timestamp = seconds();
      const query = new URLSearchParams(
        signed({
          public_id: key,
          format: "jpg",
          type: "authenticated",
          timestamp: String(timestamp),
          expires_at: String(timestamp + LINK_SECONDS),
        }),
      );
      return send(`${root}/download?${query}`, {}, async (res) => {
        if (res.status === 404) return null;
        ensure(res);
        return Buffer.from(await res.arrayBuffer());
      });
    },

    remove: (key) => {
      const body = new URLSearchParams(
        signed({
          public_id: key,
          type: "authenticated",
          invalidate: "true",
          timestamp: String(seconds()),
        }),
      );
      return send(`${root}/destroy`, { method: "POST", body }, async (res) => {
        ensure(res);
        const { result } = (await res.json()) as { result?: unknown };
        if (result !== "ok" && result !== "not found") throw new Error();
      });
    },
  };
}
