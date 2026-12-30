import { defineConfig, devices } from "@playwright/test";

// Runs against a local API (port 8080, test database), the Vite dev server (port 5173) and a stand-in for
// the photo service (port 9099). The API is started with CLOUDINARY_URL=cloudinary://fake-key:fake-secret@fake-cloud
// and CLOUDINARY_API_BASE=http://127.0.0.1:9099.
export default defineConfig({
  testDir: "e2e",
  testMatch: /.*\.spec\.ts/,
  globalSetup: "./e2e/global-setup.ts",
  // The API verifies at most 4 passwords at once and refuses the rest as busy; every test signs in.
  workers: 4,
  use: { baseURL: "http://localhost:5173", trace: "retain-on-failure" },
  projects: [{ name: "phone", use: { ...devices["Pixel 7"] } }],
  webServer: [
    {
      command: "npm run dev -- --port 5173 --strictPort",
      url: "http://localhost:5173",
      reuseExistingServer: true,
    },
    { command: "node e2e/photo-stand-in.mjs", port: 9099, reuseExistingServer: true },
  ],
});
