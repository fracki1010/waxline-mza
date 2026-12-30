import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_PHOTO_BYTES, reducePhoto } from "./photos";

// jsdom decodes nothing and draws nothing, so the browser's pieces are stood in for.
let image: { width: number; height: number; fails?: boolean };
let drawn: { width: number; height: number }[];
let qualities: number[];
let sizeAt: (quality: number) => number;
const revoked: string[] = [];

beforeEach(() => {
  image = { width: 4000, height: 3000 };
  drawn = [];
  qualities = [];
  revoked.length = 0;
  sizeAt = () => 500_000;
  vi.stubGlobal(
    "Image",
    class {
      src = "";
      get naturalWidth() {
        return image.width;
      }
      get naturalHeight() {
        return image.height;
      }
      decode() {
        return image.fails ? Promise.reject(new Error("bad")) : Promise.resolve();
      }
    },
  );
  URL.createObjectURL = () => "blob:photo";
  URL.revokeObjectURL = (url) => void revoked.push(url);
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (
    this: HTMLCanvasElement,
  ) {
    return {
      fillRect: () => undefined,
      drawImage: () => void drawn.push({ width: this.width, height: this.height }),
    } as unknown as CanvasRenderingContext2D;
  } as never);
  HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
    qualities.push(quality as number);
    callback(new Blob([new Uint8Array(sizeAt(quality as number))], { type }));
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const file = () => new File(["x"], "auto.jpg", { type: "image/jpeg" });

describe("reducePhoto", () => {
  it("fits the longest side in 1600 pixels and writes a JPEG", async () => {
    const blob = await reducePhoto(file());
    expect(drawn).toEqual([{ width: 1600, height: 1200 }]);
    expect(blob.type).toBe("image/jpeg");
  });

  it("keeps a small photo at its size and a tall one by its height", async () => {
    image = { width: 800, height: 600 };
    await reducePhoto(file());
    image = { width: 1000, height: 3200 };
    await reducePhoto(file());
    expect(drawn).toEqual([
      { width: 800, height: 600 },
      { width: 500, height: 1600 },
    ]);
  });

  it("lowers the quality until it is at most 1,048,576 bytes", async () => {
    sizeAt = (quality) => Math.round(quality * 2_000_000);
    const blob = await reducePhoto(file());
    expect(blob.size).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    expect(qualities.length).toBeGreaterThan(1);
    expect(qualities).toEqual([...qualities].sort((a, b) => b - a));
  });

  it("gives up when even the lowest quality is too big", async () => {
    sizeAt = () => MAX_PHOTO_BYTES + 1;
    await expect(reducePhoto(file())).rejects.toThrow();
  });

  it("refuses a file the browser cannot read, and still lets go of the temporary address", async () => {
    image = { width: 0, height: 0, fails: true };
    await expect(reducePhoto(file())).rejects.toThrow();
    expect(revoked).toEqual(["blob:photo"]);
  });

  it("lets go of the temporary address after a good photo too", async () => {
    await reducePhoto(file());
    expect(revoked).toEqual(["blob:photo"]);
  });
});
