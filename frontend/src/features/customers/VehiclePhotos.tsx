import { useEffect, useId, useState } from "react";
import { messages } from "../../shared/messages";
import { isOffline } from "../../shared/offlineWrite";
import { MAX_PHOTOS, photoUrl } from "./photos";
import type { PendingPhoto } from "./usePhotoUploads";
import { vehicleName, type Vehicle } from "./customers";

const CROSS = (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
    <path d="M7 7l10 10M17 7L7 17" strokeLinecap="round" />
  </svg>
);

// A plain <img> on the API route: the session cookie goes with it, and nothing keeps a copy
// (the API answers no-store and the service worker never touches /api/).
export function PhotoImage({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  // A photo that failed for lack of signal is asked for again when the signal returns.
  useEffect(() => {
    if (!failed) return;
    const retry = () => setFailed(false);
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [failed]);
  if (failed) {
    return (
      <span className="photo-state" data-tone="missing">
        <span className="sr-only">{alt}. </span>
        {isOffline() ? messages.photoOfflineUnavailable : messages.photoUnavailable}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      data-loading={loaded ? undefined : ""}
      onLoad={() => setLoaded(true)}
      onError={() => setFailed(true)}
    />
  );
}

export const photoAltOf = (vehicle: Vehicle, position: number, total: number) =>
  messages.photoAlt(`${vehicleName(vehicle)} (${vehicle.plate})`, String(position), String(total));

// The photos of one vehicle on the customer's page. Each one opens enlarged.
export function PhotoGallery({
  customerId,
  vehicle,
  onOpen,
}: {
  customerId: string;
  vehicle: Vehicle;
  onOpen: (index: number) => void;
}) {
  const photos = vehicle.photos ?? [];
  if (photos.length === 0) return null;
  return (
    <ul className="photo-grid">
      {photos.map((photo, index) => (
        <li key={photo.id} className="photo-tile">
          <button type="button" className="photo-open" onClick={() => onOpen(index)}>
            <PhotoImage
              src={photoUrl(customerId, vehicle.id, photo.id)}
              alt={photoAltOf(vehicle, index + 1, photos.length)}
            />
          </button>
        </li>
      ))}
    </ul>
  );
}

export interface SavedPhoto {
  id: string;
  src: string;
  alt: string;
}

// "Fotos 2 de 6": what is already kept, what is on its way, and the control to add more.
export function PhotoField({
  saved = [],
  pending,
  preparing,
  busy,
  notes,
  status,
  onChoose,
  onRetry,
  onDrop,
  onDelete,
}: {
  saved?: SavedPhoto[];
  pending: PendingPhoto[];
  preparing: boolean;
  // Photos are being read or sent, or the vehicle is being saved: the picker stays shut.
  busy: boolean;
  notes: string[];
  status: string;
  onChoose: (files: File[]) => void;
  onRetry: (photo: PendingPhoto) => void;
  onDrop: (id: string) => void;
  onDelete?: (photoId: string) => void;
}) {
  const heading = useId();
  const count = saved.length + pending.length;
  return (
    <section aria-labelledby={heading} className="grid gap-3">
      <div className="flex items-baseline justify-between gap-3">
        <h3 id={heading} className="sheet-legend m-0">
          {messages.photosTitle}
        </h3>
        <span className="font-body-md text-body-md text-on-surface-variant tabular-nums">
          {messages.photosCount(String(count))}
        </span>
      </div>
      <ul className="photo-grid">
        {saved.map((photo, index) => (
          <li key={photo.id} className="photo-tile">
            <PhotoImage src={photo.src} alt={photo.alt} />
            {onDelete && (
              <button
                type="button"
                className="photo-remove"
                aria-label={messages.deletePhoto(String(index + 1))}
                onClick={() => onDelete(photo.id)}
              >
                <span aria-hidden="true">{CROSS}</span>
              </button>
            )}
          </li>
        ))}
        {pending.map((photo, index) => (
          <li key={photo.id} className="photo-tile">
            {photo.status !== "failed" && (
              <img
                src={photo.url}
                alt={messages.photoEnlargedTitle(String(saved.length + index + 1), String(count))}
              />
            )}
            {photo.status === "waiting" && (
              <span className="photo-state" data-tone="busy">
                {messages.photoWaiting}
              </span>
            )}
            {photo.status === "uploading" && (
              <span className="photo-state" data-tone="busy">
                {messages.photoUploading}
              </span>
            )}
            {photo.status === "done" && (
              <span className="photo-caption">{messages.photoUploaded}</span>
            )}
            {photo.status === "failed" && (
              <button
                type="button"
                className="photo-state"
                data-tone="failed"
                onClick={() => onRetry(photo)}
              >
                {messages.photoRetry}
              </button>
            )}
            {((photo.status === "ready" && !busy) || photo.status === "failed") && (
              <button
                type="button"
                className="photo-remove"
                aria-label={messages.removePendingPhoto(String(saved.length + index + 1))}
                onClick={() => onDrop(photo.id)}
              >
                <span aria-hidden="true">{CROSS}</span>
              </button>
            )}
          </li>
        ))}
        {count < MAX_PHOTOS && (
          <li>
            <label className="photo-add" data-busy={busy}>
              <input
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                aria-disabled={busy}
                onClick={(event) => busy && event.preventDefault()}
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? []);
                  event.target.value = ""; // choosing the same file again must fire again
                  if (!busy) onChoose(files);
                }}
              />
              <span aria-hidden="true">+</span> {messages.addPhotos}
            </label>
          </li>
        )}
      </ul>
      {count >= MAX_PHOTOS && (
        <p className="m-0 font-body-md text-body-md text-on-surface-variant">
          {messages.photoLimitReached}
        </p>
      )}
      <div role="status" className="grid gap-1 font-body-md text-body-md text-on-surface-variant">
        {preparing && <p className="m-0">{messages.photosPreparing}</p>}
        {!preparing && status !== "" && <p className="m-0">{status}</p>}
        {notes.map((note) => (
          <p key={note} className="m-0">
            {note}
          </p>
        ))}
      </div>
    </section>
  );
}
