import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch, NetworkError } from "../../shared/api";
import { ApiRefusal, refusalMessage, refusalOf } from "../../shared/apiRefusal";
import { messages } from "../../shared/messages";
import { OFFLINE_BLOCKED, requireOnline } from "../../shared/offlineWrite";
import { KEY } from "./customers";

export const MAX_PHOTOS = 6;
export const MAX_PHOTO_BYTES = 1_048_576;
const MAX_SIDE = 1600;
// One megabyte on a weak signal does not fit in the 15 seconds every other request gets.
const UPLOAD_TIMEOUT_MS = 60_000;

const photosPath = (customerId: string, vehicleId: string) =>
  `/api/customers/${encodeURIComponent(customerId)}/vehicles/${encodeURIComponent(vehicleId)}/photos`;

// An address the page puts in an <img>. Photos never go through the query cache or the device storage.
export const photoUrl = (customerId: string, vehicleId: string, photoId: string) =>
  `${photosPath(customerId, vehicleId)}/${encodeURIComponent(photoId)}`;

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

// The phone's own decoder applies the orientation, and drawing again drops the location and the
// other hidden data. Quality goes down in tenths until the photo fits in one megabyte.
export async function reducePhoto(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    if (width === 0 || height === 0) throw new Error("empty image");
    const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("no canvas");
    // A transparent PNG would turn black as a JPEG.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (let tenths = 9; tenths >= 1; tenths--) {
      const blob = await toBlob(canvas, tenths / 10);
      if (blob === null) throw new Error("no JPEG");
      if (blob.size <= MAX_PHOTO_BYTES) return blob;
    }
    throw new Error("still too big");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function putPhoto(customerId: string, vehicleId: string, id: string, jpeg: Blob) {
  requireOnline();
  const res = await apiFetch(
    photoUrl(customerId, vehicleId, id),
    { method: "PUT", body: jpeg, headers: { "Content-Type": "image/jpeg" } },
    { timeoutMs: UPLOAD_TIMEOUT_MS },
  );
  if (!res.ok) throw await refusalOf(res);
}

export function useDeletePhoto(customerId: string, vehicleId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (photoId: string) => {
      requireOnline();
      const res = await apiFetch(photoUrl(customerId, vehicleId, photoId), { method: "DELETE" });
      if (!res.ok) throw await refusalOf(res);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KEY] }),
  });
}

const CODE_TEXT: Record<string, string> = {
  PHOTO_LIMIT: messages.photoLimitError,
  INVALID_PHOTO: messages.invalidPhotoError,
  PAYLOAD_TOO_LARGE: messages.photoTooLargeError,
  PHOTOS_UNAVAILABLE: messages.photosUnavailableError,
  NOT_FOUND: messages.notFoundError,
};

// The gateway's 502, 503 and 504 reach here as NetworkError, so they read as "no connection".
export function vehicleErrorMessage(error: unknown, needsConnection: string): string {
  if (
    error instanceof NetworkError ||
    (error instanceof ApiRefusal && error.code === OFFLINE_BLOCKED)
  ) {
    return needsConnection;
  }
  return error instanceof ApiRefusal && Object.hasOwn(CODE_TEXT, error.code)
    ? CODE_TEXT[error.code]!
    : refusalMessage(error);
}
