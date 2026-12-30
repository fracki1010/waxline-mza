import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createPhotoStore, PhotoStoreError, type PhotoStore } from "../src/services/photo-store.js";
import { FAKE, startStandIn, type StandIn } from "./cloudinary-stand-in.js";

const NOW = new Date("2026-03-02T12:00:00Z");
const KEY = "waxline/company-1/vehicle-1/3f0c9a52-7b1e-4c1a-9d57-0a1b2c3d4e5f";
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

let standIn: StandIn;
let store: PhotoStore;
const make = (base: string) =>
  createPhotoStore({ cloud: FAKE.cloud, key: FAKE.key, secret: FAKE.secret, base }, () => NOW);

beforeAll(async () => {
  standIn = await startStandIn(NOW);
  store = make(standIn.base);
});
afterAll(async () => {
  await standIn.close();
});
afterEach(() => {
  standIn.mode = "ok";
  standIn.objects.clear();
  standIn.seen.length = 0;
  vi.restoreAllMocks();
});

describe("photo store", () => {
  it("puts, gets and removes a photo with signed requests of the right shape", async () => {
    await store.put(KEY, JPEG);
    expect(standIn.objects.get(KEY)).toEqual(JPEG);
    expect(await store.get(KEY)).toEqual(JPEG);
    await store.remove(KEY);
    expect(standIn.objects.size).toBe(0);
    expect(standIn.seen.map((s) => [s.op, s.problem])).toEqual([
      ["POST upload", ""],
      ["GET download", ""],
      ["POST destroy", ""],
    ]);
    expect(standIn.seen[0]?.params).toMatchObject({ overwrite: "false", type: "authenticated" });
  });

  it("does not overwrite a photo that is already there", async () => {
    await store.put(KEY, JPEG);
    await store.put(KEY, Buffer.from("something else"));
    expect(standIn.objects.get(KEY)).toEqual(JPEG);
  });

  it("answers null for a photo that is not there and succeeds removing one already gone", async () => {
    expect(await store.get(KEY)).toBeNull();
    await expect(store.remove(KEY)).resolves.toBeUndefined();
    expect(standIn.seen.map((s) => s.problem)).toEqual(["", ""]);
  });

  it("throws a PhotoStoreError that carries no detail when Cloudinary refuses or fails", async () => {
    standIn.mode = "fail";
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const run of [() => store.put(KEY, JPEG), () => store.get(KEY), () => store.remove(KEY)]) {
      const error = await run().then(
        () => null,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(PhotoStoreError);
      const shown = `${String(error)} ${(error as Error).stack} ${JSON.stringify(error)}`;
      for (const secret of [FAKE.key, FAKE.secret, KEY, standIn.base, "127.0.0.1"]) {
        expect(shown).not.toContain(secret);
      }
    }
    expect(log).not.toHaveBeenCalled();
  });

  it("refuses a bad signature, so a wrong secret is an error and not a silent success", async () => {
    const wrong = createPhotoStore(
      { cloud: FAKE.cloud, key: FAKE.key, secret: "another-fake-secret", base: standIn.base },
      () => NOW,
    );
    await expect(wrong.put(KEY, JPEG)).rejects.toBeInstanceOf(PhotoStoreError);
    expect(standIn.seen[0]?.problem).toBe("signature");
  });

  it("does not follow a redirect", async () => {
    standIn.mode = "redirect";
    await expect(store.get(KEY)).rejects.toBeInstanceOf(PhotoStoreError);
  });

  it("gives up when nothing answers, after the 10 s the contract names", async () => {
    standIn.mode = "hang";
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.timeout(50));
    await expect(store.get(KEY)).rejects.toBeInstanceOf(PhotoStoreError);
    expect(timeout).toHaveBeenCalledWith(10_000);
  });

  it("fails when nothing is listening", async () => {
    const dead = await startStandIn(NOW);
    const base = dead.base;
    await dead.close();
    await expect(make(base).get(KEY)).rejects.toBeInstanceOf(PhotoStoreError);
  });
});
