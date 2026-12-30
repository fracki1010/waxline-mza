import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { messages } from "../../shared/messages";
import { newClientId } from "../../shared/outbox";
import { KEY } from "./customers";
import { vehicleErrorMessage, putPhoto, reducePhoto } from "./photos";

export interface PendingPhoto {
  // Made once, when the photo is chosen: a retry sends the same id, so the server never keeps it twice.
  id: string;
  blob: Blob;
  url: string;
  status: "ready" | "waiting" | "uploading" | "done" | "failed";
}

// The photos a person chose on this screen: reduced, kept in memory, and sent one at a time.
// A photo that is kept stays in the list as "done" when keepDone is set; otherwise the saved copy replaces it.
export function usePhotoUploads(customerId: string, needsConnection: string, keepDone = false) {
  const queryClient = useQueryClient();
  const [items, setItems] = useState<PendingPhoto[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const urls = useRef(new Map<string, string>());
  useEffect(() => {
    const open = urls.current;
    return () => open.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const mark = (ids: string[], status: PendingPhoto["status"]) =>
    setItems((list) => list.map((p) => (ids.includes(p.id) ? { ...p, status } : p)));

  // Takes the first photos that fit; a file that cannot be read is named and the rest go on.
  async function choose(files: File[], room: number): Promise<PendingPhoto[]> {
    const taken = files.slice(0, Math.max(0, room));
    const problems =
      files.length > taken.length
        ? [messages.photosLeftOut(String(files.length - taken.length))]
        : [];
    const made: PendingPhoto[] = [];
    setPreparing(true);
    for (const file of taken) {
      try {
        const blob = await reducePhoto(file);
        const url = URL.createObjectURL(blob);
        const id = newClientId();
        urls.current.set(id, url);
        made.push({ id, blob, url, status: "ready" });
      } catch {
        problems.push(messages.photoUnreadable(file.name));
      }
    }
    setPreparing(false);
    setNotes(problems);
    setItems((list) => [...list, ...made]);
    return made;
  }

  function drop(id: string) {
    const url = urls.current.get(id);
    if (url !== undefined) URL.revokeObjectURL(url);
    urls.current.delete(id);
    setItems((list) => list.filter((p) => p.id !== id));
  }

  async function send(vehicleId: string, photo: PendingPhoto): Promise<boolean> {
    mark([photo.id], "uploading");
    setFailure(null);
    try {
      await putPhoto(customerId, vehicleId, photo.id, photo.blob);
      await queryClient.invalidateQueries({ queryKey: [KEY] });
      if (keepDone) mark([photo.id], "done");
      else drop(photo.id);
      return true;
    } catch (error) {
      mark([photo.id], "failed");
      setFailure(vehicleErrorMessage(error, needsConnection));
      return false;
    }
  }

  // Every photo that is not sent yet, in order. One that fails does not stop the others.
  async function sendAll(vehicleId: string, photos: PendingPhoto[] = items): Promise<boolean> {
    mark(
      photos.map((p) => p.id),
      "waiting",
    );
    let all = true;
    for (const photo of photos) all = (await send(vehicleId, photo)) && all;
    return all;
  }

  const busy = preparing || items.some((p) => p.status === "waiting" || p.status === "uploading");
  return { items, notes, preparing, busy, failure, choose, drop, send, sendAll };
}
