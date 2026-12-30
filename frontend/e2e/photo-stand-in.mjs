// A stand-in for the three Cloudinary calls the API makes, so the end-to-end run never reaches the real
// service. It keeps photos in memory and does not check signatures: the backend tests cover those.
import { Buffer } from "node:buffer";
import { createServer } from "node:http";

const photos = new Map();

const body = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });

createServer((req, res) => {
  void (async () => {
    const url = new URL(req.url ?? "/", "http://stand-in");
    const op = url.pathname.split("/")[4];
    const raw = await body(req);
    if (req.method === "POST" && op === "upload") {
      const form = await new Response(raw, {
        headers: { "content-type": req.headers["content-type"] ?? "" },
      }).formData();
      const id = String(form.get("public_id"));
      const file = form.get("file");
      // Cloudinary keeps what is there when overwrite is false.
      if (typeof file !== "string" && !(form.get("overwrite") === "false" && photos.has(id))) {
        photos.set(id, Buffer.from(await file.arrayBuffer()));
      }
      res.writeHead(200).end(JSON.stringify({ public_id: id }));
    } else if (req.method === "GET" && op === "download") {
      const found = photos.get(url.searchParams.get("public_id") ?? "");
      if (found) res.writeHead(200, { "content-type": "image/jpeg" }).end(found);
      else res.writeHead(404).end("{}");
    } else if (req.method === "POST" && op === "destroy") {
      const id = new URLSearchParams(raw.toString()).get("public_id") ?? "";
      res.writeHead(200).end(JSON.stringify({ result: photos.delete(id) ? "ok" : "not found" }));
    } else {
      res.writeHead(400).end("{}");
    }
  })();
}).listen(9099, "127.0.0.1");
