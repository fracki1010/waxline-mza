import { MongoClient } from "mongodb";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { ensureControlIndexes } from "./indexes.js";
import { createPhotoStore } from "./services/photo-store.js";

const config = loadConfig(process.env);
const client = await MongoClient.connect(config.mongoUri);
const control = client.db(config.controlDbName);
await ensureControlIndexes(control);

// No `trust proxy` setting: nothing here reads req.ip or req.secure, and the hop count is unknown.
const now = () => new Date();
const photos = config.cloudinary ? createPhotoStore(config.cloudinary, now) : undefined;
const app = createApp({ control, now, allowedOrigins: config.allowedOrigins, photos });
const server = app.listen(config.port, () => console.log(`API listening on ${config.port}`));

const shutdown = () => {
  server.close(() => {
    void client.close().finally(() => process.exit(0));
  });
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
