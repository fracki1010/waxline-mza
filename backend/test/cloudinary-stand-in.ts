import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";

// A local stand-in for the three Cloudinary calls the photo store makes. It checks each request
// against the contract, written out again here on purpose: the store's own code is not the judge.
export const FAKE = { cloud: "fake-cloud", key: "fake-key-123", secret: "fake-secret-456" };

export interface StandIn {
  base: string;
  // Stored objects by public id.
  objects: Map<string, Buffer>;
  // Every request seen, with what was wrong with it ("" when nothing).
  seen: { op: string; problem: string; params: Record<string, string> }[];
  // "fail" answers 500 echoing the request; "redirect" answers 302; "hang" never answers.
  mode: "ok" | "fail" | "redirect" | "hang";
  close(): Promise<void>;
}

const body = (req: IncomingMessage) =>
  new Promise<Buffer>((resolve) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });

const sha1 = (text: string) => createHash("sha1").update(text).digest("hex");

export async function startStandIn(now: Date): Promise<StandIn> {
  const objects = new Map<string, Buffer>();
  const seen: StandIn["seen"] = [];
  const self = { objects, seen, mode: "ok" } as StandIn;
  const server: Server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", "http://stand-in");
      const raw = await body(req);
      if (self.mode === "hang") return;
      if (self.mode === "redirect") {
        res.writeHead(302, { location: "http://elsewhere.invalid/" }).end();
        return;
      }
      if (self.mode === "fail") {
        res.writeHead(500).end(`${req.method} ${req.url} ${raw.toString("latin1")} ${FAKE.secret}`);
        return;
      }
      const [, version, cloud, kind, op] = url.pathname.split("/");
      const params: Record<string, string> = {};
      let file: Buffer | null = null;
      if (req.method === "GET") {
        url.searchParams.forEach((v, k) => (params[k] = v));
      } else if (req.headers["content-type"]?.startsWith("multipart/form-data")) {
        const form = await new Response(raw, {
          headers: { "content-type": req.headers["content-type"] },
        }).formData();
        for (const [k, v] of form.entries()) {
          if (typeof v === "string") params[k] = v;
          else file = Buffer.from(await v.arrayBuffer());
        }
      } else {
        new URLSearchParams(raw.toString()).forEach((v, k) => (params[k] = v));
      }
      const { api_key, signature, ...signed } = params;
      const expected = sha1(
        Object.keys(signed)
          .sort()
          .map((k) => `${k}=${signed[k]}`)
          .join("&") + FAKE.secret,
      );
      const seconds = Math.floor(now.getTime() / 1000);
      const problems = [
        version === "v1_1" && cloud === FAKE.cloud && kind === "image" ? "" : "address",
        api_key === FAKE.key ? "" : "api_key",
        signature === expected ? "" : "signature",
        signed.type === "authenticated" ? "" : "type",
        signed.timestamp === String(seconds) ? "" : "timestamp",
        Object.keys(params).includes("file") || params.resource_type ? "extra" : "",
      ].filter(Boolean);
      seen.push({ op: `${req.method} ${op}`, problem: problems.join(","), params: signed });
      if (problems.length > 0) {
        res.writeHead(401).end("{}");
        return;
      }
      const id = signed.public_id ?? "";
      if (op === "upload" && req.method === "POST" && file !== null) {
        // Cloudinary keeps what is there when overwrite is false.
        if (!(signed.overwrite === "false" && objects.has(id))) objects.set(id, file);
        res.writeHead(200).end(JSON.stringify({ public_id: id }));
      } else if (op === "download" && req.method === "GET") {
        const found = objects.get(id);
        if (signed.format !== "jpg" || signed.expires_at !== String(seconds + 60))
          res.writeHead(400).end();
        else if (found === undefined) res.writeHead(404).end("{}");
        else res.writeHead(200, { "content-type": "image/jpeg" }).end(found);
      } else if (op === "destroy" && req.method === "POST" && signed.invalidate === "true") {
        const result = objects.delete(id) ? "ok" : "not found";
        res.writeHead(200).end(JSON.stringify({ result }));
      } else {
        res.writeHead(400).end("{}");
      }
    })();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("no address");
  self.base = `http://127.0.0.1:${address.port}`;
  self.close = () =>
    new Promise<void>((resolve) => {
      server.closeAllConnections();
      server.close(() => resolve());
    });
  return self;
}
