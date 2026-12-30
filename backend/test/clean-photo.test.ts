import { randomBytes } from "node:crypto";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { cleanPhoto } from "../src/services/clean-photo.js";

const MB = 1_048_576;
const blank = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#336699" } });

// A phone photo: rotated by its orientation tag and carrying where it was taken.
const phonePhoto = () =>
  blank(200, 100)
    .withExif({
      IFD0: { Make: "FAKE-PHONE" },
      IFD3: {
        GPSLatitudeRef: "S",
        GPSLatitude: "32/1 53/1 0/1",
        GPSLongitudeRef: "W",
        GPSLongitude: "68/1 50/1 0/1",
      },
    })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();

describe("cleanPhoto", () => {
  it("AC7: removes location and every other tag, and applies the orientation", async () => {
    const input = await phonePhoto();
    const before = await sharp(input).metadata();
    expect([before.exif, before.orientation]).toEqual([expect.anything(), 6]);
    expect(input.includes("FAKE-PHONE")).toBe(true);

    const out = await cleanPhoto(input);
    expect(out).not.toBeNull();
    const meta = await sharp(out!).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.exif).toBeUndefined();
    expect(meta.orientation).toBeUndefined();
    expect(meta.icc).toBeUndefined();
    expect(out!.includes("FAKE-PHONE")).toBe(false);
    expect(out!.includes("Exif")).toBe(false);
    // 200x100 turned a quarter.
    expect([meta.width, meta.height]).toEqual([100, 200]);
  });

  it("fits a large photo in 1600 px and never enlarges a small one", async () => {
    const big = await cleanPhoto(await blank(3000, 2000).jpeg().toBuffer());
    const bigMeta = await sharp(big!).metadata();
    expect([bigMeta.width, bigMeta.height]).toEqual([1600, 1067]);
    const small = await cleanPhoto(await blank(300, 200).jpeg().toBuffer());
    expect([(await sharp(small!).metadata()).width]).toEqual([300]);
  });

  it("AC9: refuses what is not an image, even when it is named or typed as one", async () => {
    expect(await cleanPhoto(Buffer.from("just some text, named photo.jpg"))).toBeNull();
    expect(await cleanPhoto(Buffer.alloc(0))).toBeNull();
    const truncated = (await blank(200, 100).jpeg().toBuffer()).subarray(0, 100);
    expect(await cleanPhoto(truncated)).toBeNull();
  });

  it("takes real raster images and refuses SVG", async () => {
    const png = await cleanPhoto(await blank(50, 50).png().toBuffer());
    expect((await sharp(png!).metadata()).format).toBe("jpeg");
    const webp = await cleanPhoto(await blank(50, 50).webp().toBuffer());
    expect((await sharp(webp!).metadata()).format).toBe("jpeg");
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50"/></svg>';
    expect(await cleanPhoto(Buffer.from(svg))).toBeNull();
    expect(await cleanPhoto(Buffer.from(`<?xml version="1.0"?>\n${svg}`))).toBeNull();
  });

  it("takes an image of 10 megapixels, refuses one pixel column more, and a photo that stays over 1 MB", async () => {
    expect(await cleanPhoto(await blank(4000, 2500).jpeg().toBuffer())).not.toBeNull();
    expect(await cleanPhoto(await blank(4001, 2500).jpeg().toBuffer())).toBeNull();
    expect(await cleanPhoto(await blank(6000, 4200).jpeg().toBuffer())).toBeNull();
    const noise = randomBytes(1600 * 1600 * 3);
    const heavy = await sharp(noise, { raw: { width: 1600, height: 1600, channels: 3 } })
      .jpeg({ quality: 100 })
      .toBuffer();
    expect(heavy.length).toBeGreaterThan(MB);
    expect(await cleanPhoto(heavy)).toBeNull();
  });
});
