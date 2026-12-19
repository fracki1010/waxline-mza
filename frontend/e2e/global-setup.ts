import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// seed.mjs dates its upcoming appointment to "tomorrow" when it runs, and the projection test
// needs that appointment to still be in the future. Reseeding before every run keeps it fresh.
export default function globalSetup() {
  execFileSync(process.execPath, [fileURLToPath(new URL("./seed.mjs", import.meta.url))], {
    stdio: "inherit",
  });
}
