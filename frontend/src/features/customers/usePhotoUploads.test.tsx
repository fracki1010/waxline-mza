import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { usePhotoUploads, type PendingPhoto } from "./usePhotoUploads";

let finish = () => {};
vi.mock("./photos", () => ({
  putPhoto: () => new Promise<void>((resolve) => (finish = resolve)),
  reducePhoto: vi.fn(),
  vehicleErrorMessage: vi.fn(),
}));

// The update button waits for running mutations: leaving the drawer must not hide an upload from it.
it("an upload counts as saving until it ends, even after its drawer is closed", async () => {
  const client = createQueryClient();
  const photo: PendingPhoto = { id: "p1", blob: new Blob(), url: "", status: "ready" };
  let photos!: ReturnType<typeof usePhotoUploads>;
  function Drawer() {
    photos = usePhotoUploads("c1", "");
    return null;
  }
  const { unmount } = render(
    <QueryClientProvider client={client}>
      <Drawer />
    </QueryClientProvider>,
  );
  act(() => void photos.sendAll("v1", [photo]));
  await waitFor(() => expect(client.isMutating()).toBe(1));
  unmount();
  expect(client.isMutating()).toBe(1);
  finish();
  await waitFor(() => expect(client.isMutating()).toBe(0));
});
