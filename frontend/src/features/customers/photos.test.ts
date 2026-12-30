import { afterEach, describe, expect, it, vi } from "vitest";
import { putPhoto } from "./photos";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("putPhoto", () => {
  it("sends the JPEG with PUT and gives the request 60 seconds, not the usual 15", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const fetchMock = vi.fn(async () => new Response("{}", { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const jpeg = new Blob(["x"], { type: "image/jpeg" });
    await putPhoto("c1", "v1", "p1", jpeg);
    expect(timeout).toHaveBeenCalledWith(60_000);
    expect(timeout).not.toHaveBeenCalledWith(15_000);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/customers/c1/vehicles/v1/photos/p1",
      expect.objectContaining({ method: "PUT", body: jpeg }),
    );
  });
});
