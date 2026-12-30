import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

const ok = {
  MONGODB_URI: "mongodb://127.0.0.1:27017/waxline",
  ALLOWED_ORIGINS: "http://localhost:5173",
};

describe("loadConfig", () => {
  it("reads a minimal environment with the default port", () => {
    expect(loadConfig(ok)).toEqual({
      mongoUri: "mongodb://127.0.0.1:27017/waxline",
      port: 8080,
      allowedOrigins: ["http://localhost:5173"],
      controlDbName: "waxline_control",
    });
  });

  it("takes another control database name and refuses one MongoDB would not accept", () => {
    expect(loadConfig({ ...ok, CONTROL_DB_NAME: " control_e2e " }).controlDbName).toBe(
      "control_e2e",
    );
    expect(loadConfig({ ...ok, CONTROL_DB_NAME: "" }).controlDbName).toBe("waxline_control");
    for (const CONTROL_DB_NAME of ["a.b", "a b", "a/b", "admin", "a".repeat(39)]) {
      expect(() => loadConfig({ ...ok, CONTROL_DB_NAME })).toThrow(/CONTROL_DB_NAME/);
    }
  });

  it("requires MONGODB_URI", () => {
    for (const MONGODB_URI of [undefined, "", "   "]) {
      expect(() => loadConfig({ ...ok, MONGODB_URI })).toThrow(/MONGODB_URI/);
    }
  });

  it("requires at least one allowed origin", () => {
    for (const ALLOWED_ORIGINS of [undefined, "", " ", ",", " , ,"]) {
      expect(() => loadConfig({ ...ok, ALLOWED_ORIGINS })).toThrow(/ALLOWED_ORIGINS/);
    }
  });

  it("trims entries and normalises them to bare origins", () => {
    const config = loadConfig({
      ...ok,
      ALLOWED_ORIGINS:
        " http://localhost:5173/ , https://App.Example/some/path?x=1,https://app.example:443 ",
    });
    expect(config.allowedOrigins).toEqual([
      "http://localhost:5173",
      "https://app.example",
      "https://app.example",
    ]);
  });

  it("ignores empty entries between valid ones", () => {
    const config = loadConfig({ ...ok, ALLOWED_ORIGINS: "http://a.example,, ,http://b.example," });
    expect(config.allowedOrigins).toEqual(["http://a.example", "http://b.example"]);
  });

  it("rejects invalid or non-http(s) origins", () => {
    for (const ALLOWED_ORIGINS of [
      "not a url",
      "localhost:5173",
      "ftp://x.example",
      "http://ok.example,nope",
    ]) {
      expect(() => loadConfig({ ...ok, ALLOWED_ORIGINS })).toThrow(/ALLOWED_ORIGINS/);
    }
  });

  it("accepts an integer port from 1 to 65535 and rejects anything else", () => {
    expect(loadConfig({ ...ok, PORT: "3000" }).port).toBe(3000);
    expect(loadConfig({ ...ok, PORT: "1" }).port).toBe(1);
    expect(loadConfig({ ...ok, PORT: "65535" }).port).toBe(65535);
    expect(loadConfig({ ...ok, PORT: "" }).port).toBe(8080);
    for (const PORT of ["0", "65536", "-1", "1.5", "abc", "80a"]) {
      expect(() => loadConfig({ ...ok, PORT })).toThrow(/PORT/);
    }
  });

  it("reads CLOUDINARY_URL and leaves photos off without it", () => {
    expect(loadConfig(ok).cloudinary).toBeUndefined();
    expect(loadConfig({ ...ok, CLOUDINARY_URL: "" }).cloudinary).toBeUndefined();
    expect(
      loadConfig({ ...ok, CLOUDINARY_URL: " cloudinary://fake-key:fake_secret-1@my-cloud " })
        .cloudinary,
    ).toEqual({
      cloud: "my-cloud",
      key: "fake-key",
      secret: "fake_secret-1",
      base: "https://api.cloudinary.com",
    });
  });

  it("refuses a malformed CLOUDINARY_URL without repeating it", () => {
    for (const CLOUDINARY_URL of [
      "https://fake-key:fake-secret@my-cloud",
      "cloudinary://fake-key@my-cloud",
      "cloudinary://fake-key:fake-secret@",
      "cloudinary://:fake-secret@my-cloud",
      "cloudinary://fake-key:fake-secret@my-cloud/extra",
      "cloudinary://fake-key:fake secret@my-cloud",
      "fake-key:fake-secret",
    ]) {
      let message = "";
      try {
        loadConfig({ ...ok, CLOUDINARY_URL });
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message, CLOUDINARY_URL).toMatch(/CLOUDINARY_URL/);
      expect(message).not.toMatch(/fake/);
    }
  });

  it("takes another CLOUDINARY_API_BASE only over https, or http on localhost", () => {
    const url = "cloudinary://fake-key:fake-secret@my-cloud";
    const base = (CLOUDINARY_API_BASE: string) =>
      loadConfig({ ...ok, CLOUDINARY_URL: url, CLOUDINARY_API_BASE }).cloudinary?.base;
    expect(base("http://127.0.0.1:9999/")).toBe("http://127.0.0.1:9999");
    expect(base("http://localhost:9999")).toBe("http://localhost:9999");
    expect(base("https://stand-in.example")).toBe("https://stand-in.example");
    for (const bad of [
      "http://stand-in.example",
      "ftp://localhost",
      "nope",
      "http://localhost.evil.example",
    ]) {
      expect(() => base(bad), bad).toThrow(/CLOUDINARY_API_BASE/);
    }
  });
});
