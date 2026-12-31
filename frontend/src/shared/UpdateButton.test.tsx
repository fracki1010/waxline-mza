import { QueryClientProvider, useMutation } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UPDATE_CHECK_MS } from "./appUpdate";
import { goTo } from "./navigate";
import { createQueryClient } from "./queryClient";
import { UpdateButton } from "./UpdateButton";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const page = (...files: string[]) =>
  files.map((f) => `<script type="module" src="/assets/${f}"></script>`).join("");
const answer = vi.fn<() => Promise<Response>>();
const serve = (html: string, status = 200) =>
  answer.mockImplementation(async () => new Response(html, { status }));

function Saving() {
  const { mutate } = useMutation({ mutationFn: () => new Promise(() => {}) });
  return <button onClick={() => mutate()}>save</button>;
}
const show = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <UpdateButton />
      <Saving />
    </QueryClientProvider>,
  );
const settle = () => act(async () => {});
const offered = () => screen.queryByRole("button", { name: "Actualizar" });

beforeEach(() => {
  document.head.innerHTML = page("index-old.js");
  vi.stubGlobal("fetch", answer);
});
afterEach(() => {
  document.head.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("UpdateButton", () => {
  it("stays away while the server has the same version", async () => {
    serve(page("index-old.js"));
    show();
    await settle();
    expect(answer).toHaveBeenCalledWith("/", { cache: "no-store" });
    expect(offered()).toBeNull();
  });

  it.each([
    ["the server fails", () => serve(page("index-new.js"), 503)],
    ["another page answers", () => serve("<p>Wi-Fi</p>")],
    ["there is no connection", () => answer.mockRejectedValue(new TypeError("offline"))],
  ])("stays away when %s", async (_, arrange) => {
    arrange();
    show();
    await settle();
    expect(offered()).toBeNull();
  });

  it("offers the new version and opens the app again", async () => {
    serve(page("index-new.js"));
    show();
    await waitFor(() => expect(offered()).toBeVisible());
    expect(screen.getByRole("status")).toHaveTextContent("Hay una versión nueva.");
    expect(goTo).not.toHaveBeenCalled();
    fireEvent.click(offered()!);
    expect(goTo).toHaveBeenCalledWith("/");
  });

  it("waits while something is being saved", async () => {
    serve(page("index-new.js"));
    show();
    await waitFor(() => expect(offered()).toBeVisible());
    fireEvent.click(screen.getByText("save"));
    await waitFor(() => expect(offered()).toHaveAttribute("aria-disabled", "true"));
    fireEvent.click(offered()!);
    expect(goTo).not.toHaveBeenCalled();
  });

  it("asks again on coming back to the app and on the timer", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    serve(page("index-old.js"));
    show();
    await settle();
    expect(answer).toHaveBeenCalledTimes(1);
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    await settle();
    expect(answer).toHaveBeenCalledTimes(2);
    serve(page("index-new.js"));
    await act(() => vi.advanceTimersByTimeAsync(UPDATE_CHECK_MS));
    expect(offered()).toBeVisible();
  });
});
