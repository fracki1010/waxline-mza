import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { CustomerDetail } from "./CustomerDetail";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const detail = {
  customer: {
    id: "c1",
    name: "Carlos Pérez",
    phone: "2615550002",
    vehicles: [
      {
        id: "v1",
        plate: "AB123CD",
        name: "Fiat Cronos",
        model: "2022",
        description: "",
        vehicleTypeId: null,
        photos: [{ id: "p1" }, { id: "p2" }],
      },
      { id: "v2", plate: "AC456EF", model: "Hilux", vehicleTypeId: null },
    ],
  },
  stats: { salesCount: 0, spent: 0, lastVisit: null },
  sales: [],
  appointments: [],
};

let fetched: string[];
let client: ReturnType<typeof createQueryClient>;

beforeEach(() => {
  fetched = [];
  client = createQueryClient();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) => {
      fetched.push(path);
      return path === "/api/customers/c1" ? json(detail) : json({ vehicleTypes: [] });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openPage() {
  render(
    <QueryClientProvider client={client}>
      <CustomerDetail customerId="c1" onBack={() => {}} />
    </QueryClientProvider>,
  );
  return screen.findByRole("img", { name: "Foto 1 de 2 de Fiat Cronos (AB123CD)" });
}

describe("photos on the customer's page", () => {
  it("points a plain lazy <img> at the API route, with an alt that says which photo", async () => {
    const first = await openPage();
    expect(first).toHaveAttribute("src", "/api/customers/c1/vehicles/v1/photos/p1");
    expect(first).toHaveAttribute("loading", "lazy");
    expect(
      screen.getByRole("img", { name: "Foto 2 de 2 de Fiat Cronos (AB123CD)" }),
    ).toHaveAttribute("src", "/api/customers/c1/vehicles/v1/photos/p2");
    // A vehicle from before photos existed shows none.
    expect(screen.getAllByRole("img")).toHaveLength(2);
  });

  it("keeps photos out of the app's fetch and the query cache", async () => {
    await openPage();
    expect(fetched.filter((path) => path.includes("/photos/"))).toEqual([]);
    const keys = client
      .getQueryCache()
      .getAll()
      .map((q) => JSON.stringify(q.queryKey));
    expect(keys.some((key) => key.includes("photos"))).toBe(false);
    expect(
      JSON.stringify(
        client
          .getQueryCache()
          .getAll()
          .map((q) => q.state.data),
      ),
    ).not.toContain("base64");
  });

  it("says the photo is not available when it fails to load", async () => {
    const first = await openPage();
    fireEvent.error(first);
    const tile = screen.getByRole("button", { name: /Foto 1 de 2 de Fiat Cronos/ });
    expect(tile).toHaveTextContent("Foto no disponible");
  });

  it("tries the photo again when the connection returns", async () => {
    const first = await openPage();
    fireEvent.error(first);
    expect(screen.queryByRole("img", { name: /Foto 1 de 2/ })).toBeNull();
    fireEvent(window, new Event("online"));
    expect(
      await screen.findByRole("img", { name: "Foto 1 de 2 de Fiat Cronos (AB123CD)" }),
    ).toHaveAttribute("src", "/api/customers/c1/vehicles/v1/photos/p1");
  });

  it("says a connection is needed when it fails to load while offline", async () => {
    const first = await openPage();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    fireEvent.error(first);
    expect(screen.getByRole("button", { name: /Foto 1 de 2/ })).toHaveTextContent(
      "Sin conexión: la foto necesita conexión.",
    );
  });

  it("enlarges the photo in a dialog with a close button, and gives the focus back", async () => {
    await openPage();
    const thumb = screen.getByRole("button", { name: /Foto 2 de 2 de Fiat Cronos/ });
    thumb.focus();
    fireEvent.click(thumb);

    const dialog = await screen.findByRole("dialog", {
      name: "Foto 2 de 2 de Fiat Cronos (AB123CD)",
    });
    expect(within(dialog).getByRole("heading", { name: "Foto 2 de 2" })).toHaveFocus();
    const big = within(dialog).getByRole("img", { name: /Foto 2 de 2 de Fiat Cronos/ });
    expect(big).toHaveAttribute("src", "/api/customers/c1/vehicles/v1/photos/p2");

    fireEvent.click(within(dialog).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(thumb).toHaveFocus();
  });

  it("closes the enlarged photo with Escape", async () => {
    await openPage();
    fireEvent.click(screen.getByRole("button", { name: /Foto 1 de 2/ }));
    const dialog = await screen.findByRole("dialog", { name: /Foto 1 de 2/ });
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("pulses a photo tile until its image loads or fails", async () => {
    const first = await openPage();
    const second = screen.getByRole("img", { name: "Foto 2 de 2 de Fiat Cronos (AB123CD)" });
    expect(first).toHaveAttribute("data-loading");
    fireEvent.load(first);
    expect(first).not.toHaveAttribute("data-loading");
    fireEvent.error(second);
    expect(screen.queryByRole("img", { name: /Foto 2 de 2/ })).toBeNull();
    expect(document.querySelector("[data-loading]")).toBeNull();
  });
});
