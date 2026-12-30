import sharp from "sharp";

export const MAX_PHOTO_BYTES = 1_048_576;
const MAX_SIDE = 1600;
// The app sends at most 1600x1600; a decode of anything larger only costs memory, and several run at once.
const MAX_PIXELS = 10_000_000;
// JPEG, PNG or WebP by their first bytes. Anything else, SVG above all, never reaches the decoder.
const RASTER = /^(\xff\xd8\xff|\x89PNG|RIFF[\s\S]{4}WEBP)/;

// Re-encodes a photo without metadata, upright and at most 1600 px. null when it is not a photo
// the server can keep: not a raster image, unreadable, over 10 megapixels or over 1 MB.
export async function cleanPhoto(bytes: Buffer): Promise<Buffer | null> {
  if (!RASTER.test(bytes.subarray(0, 12).toString("latin1"))) return null;
  try {
    const jpeg = await sharp(bytes, { limitInputPixels: MAX_PIXELS })
      .rotate() // applies the orientation tag; the output carries no metadata
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    return jpeg.length <= MAX_PHOTO_BYTES ? jpeg : null;
  } catch {
    return null;
  }
}
