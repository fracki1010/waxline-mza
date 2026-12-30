import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { CustomerDetail } from "./CustomerDetail";

let hold: Promise<void> | null = null;
vi.mock("./photos", async (original) => ({
  ...(await original<typeof import("./photos")>()),
  reducePhoto: vi.fn(async (file: File) => {
    await hold;
    return new Blob([file.name], { type: "image/jpeg" });
  }),
}));

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface Call {
  path: string;
  method: string;
  body: unknown;
}

type V = {
  id: string;
  plate: string;
  name?: string | null;
  model: string;
  description?: string;
  vehicleTypeId: string | null;
  photos?: { id: string }[];
};

let vehicles: V[];
let calls: Call[];
let putStatus: number;
const of = (method: string) => calls.filter((c) => c.method === method);

beforeEach(() => {
  hold = null;
  calls = [];
  putStatus = 201;
  vehicles = [
    {
      id: "v1",
      plate: "AB123CD",
      name: "Fiat Cronos",
      model: "2022",
      description: "Rayón en la puerta.",
      vehicleTypeId: "t1",
      photos: [{ id: "p1" }, { id: "p2" }],
    },
    // Cached before names, descriptions and photos existed.
    { id: "v2", plate: "AC456EF", model: "Hilux", vehicleTypeId: "t2" },
  ];
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = () => undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ path, method, body: init?.body });
      if (method === "GET" && path === "/api/customers/c1") {
        return json({
          customer: { id: "c1", name: "Carlos Pérez", phone: "2615550002", vehicles },
          stats: { salesCount: 0, spent: 0, lastVisit: null },
          sales: [],
          appointments: [],
        });
      }
      if (method === "GET" && path === "/api/vehicle-types") {
        return json({
          vehicleTypes: [
            { id: "t1", name: "auto", weight: "1.000", active: true },
            { id: "t2", name: "camioneta", weight: "2.000", active: true },
          ],
        });
      }
      const [, vehicleId, photoId] =
        /^\/api\/customers\/c1\/vehicles\/(\w+)(?:\/photos\/([\w-]+))?$/.exec(path) ?? [];
      const vehicle = vehicles.find((v) => v.id === vehicleId);
      if (!vehicle) return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
      if (method === "PATCH") {
        Object.assign(vehicle, JSON.parse(init!.body as string));
        return json(vehicle);
      }
      if (method === "PUT" && photoId) {
        if (putStatus >= 400)
          return json({ error: { code: "PHOTOS_UNAVAILABLE", message: "x" } }, putStatus);
        vehicle.photos = [...(vehicle.photos ?? []), { id: photoId }];
        return json(vehicle, 201);
      }
      if (method === "DELETE" && photoId) {
        vehicle.photos = (vehicle.photos ?? []).filter((p) => p.id !== photoId);
        return json(vehicle);
      }
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openEditor(plate: string) {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <CustomerDetail customerId="c1" onBack={() => {}} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: `Editar vehículo ${plate}` }));
  return screen.findByRole("form", { name: "Editar vehículo" });
}

const jpeg = (name: string) => new File(["x"], name, { type: "image/jpeg" });
const save = (form: HTMLElement) =>
  fireEvent.click(within(form).getByRole("button", { name: "Guardar cambios" }));

describe("the edit vehicle drawer", () => {
  it("shows plate and type without letting them change, and the texts filled in", async () => {
    const form = await openEditor("AB123CD");
    expect(within(form).getByText("Patente y tipo (no se cambian)")).toBeVisible();
    expect(await within(form).findByText("AB123CD · auto")).toBeVisible();
    expect(within(form).queryByLabelText("Patente")).toBeNull();
    expect(within(form).queryByRole("radio")).toBeNull();
    expect(within(form).getByLabelText("Auto")).toHaveValue("Fiat Cronos");
    expect(within(form).getByLabelText("Modelo (opcional)")).toHaveValue("2022");
    expect(within(form).getByLabelText("Descripción (opcional)")).toHaveValue(
      "Rayón en la puerta.",
    );
  });

  it("asks for the name of an old vehicle before saving the texts", async () => {
    const form = await openEditor("AC456EF");
    expect(within(form).getByLabelText("Auto")).toHaveValue("");
    save(form);
    expect(within(form).getByLabelText("Auto")).toBeInvalid();
    expect(within(form).getByRole("alert")).toHaveTextContent("Escriba qué auto es");
    expect(of("PATCH")).toEqual([]);
  });

  it("saves name, model and description only, and shows them on the page", async () => {
    const form = await openEditor("AC456EF");
    fireEvent.change(within(form).getByLabelText("Auto"), { target: { value: "Toyota Hilux" } });
    fireEvent.change(within(form).getByLabelText("Descripción (opcional)"), {
      target: { value: "Gris, con cobertor." },
    });
    save(form);
    await waitFor(() => expect(of("PATCH")).toHaveLength(1));
    expect(of("PATCH")[0]!.path).toBe("/api/customers/c1/vehicles/v2");
    expect(JSON.parse(of("PATCH")[0]!.body as string)).toEqual({
      name: "Toyota Hilux",
      model: "Hilux",
      description: "Gris, con cobertor.",
    });
    await waitFor(() => expect(screen.queryByRole("form", { name: "Editar vehículo" })).toBeNull());
    expect(await screen.findByText("Toyota Hilux")).toBeVisible();
    expect(screen.getByText("Gris, con cobertor.")).toBeVisible();
  });

  it("adds a photo at once, without a name and without saving, and keeps its id", async () => {
    const form = await openEditor("AC456EF");
    fireEvent.change(within(form).getByLabelText(/Agregar fotos/), {
      target: { files: [jpeg("uno.jpg")] },
    });
    await waitFor(() => expect(of("PUT")).toHaveLength(1));
    expect(of("PUT")[0]!.path).toMatch(
      /^\/api\/customers\/c1\/vehicles\/v2\/photos\/[0-9a-f-]{36}$/,
    );
    expect(of("PATCH")).toEqual([]);
    await waitFor(() => expect(within(form).getByText("1 de 6")).toBeVisible());
    expect(
      within(form).getByRole("img", { name: "Foto 1 de 1 de Hilux (AC456EF)" }),
    ).toHaveAttribute("src", expect.stringMatching(/\/photos\/[0-9a-f-]{36}$/));
  });

  it("retries a photo that failed with the same id and without sending the texts", async () => {
    putStatus = 424;
    const form = await openEditor("AC456EF");
    fireEvent.change(within(form).getByLabelText(/Agregar fotos/), {
      target: { files: [jpeg("uno.jpg")] },
    });
    fireEvent.click(await within(form).findByRole("button", { name: "No se subió. Reintentar" }));
    await waitFor(() => expect(of("PUT")).toHaveLength(2));
    putStatus = 201;
    expect(of("PUT")[1]!.path).toBe(of("PUT")[0]!.path);
    expect(within(form).getByRole("alert")).toHaveTextContent("Las fotos no están disponibles");
    fireEvent.click(await within(form).findByRole("button", { name: "No se subió. Reintentar" }));
    await waitFor(() => expect(within(form).getByText("1 de 6")).toBeVisible());
    expect(of("PUT")[2]!.path).toBe(of("PUT")[0]!.path);
    expect(of("PATCH")).toEqual([]);
  });

  it("deletes a photo only after the person confirms", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const form = await openEditor("AB123CD");
    fireEvent.click(within(form).getByRole("button", { name: "Borrar foto 1" }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("¿Borrar esta foto?"));
    expect(of("DELETE")).toEqual([]);

    confirm.mockReturnValue(true);
    fireEvent.click(within(form).getByRole("button", { name: "Borrar foto 1" }));
    await waitFor(() => expect(of("DELETE")).toHaveLength(1));
    expect(of("DELETE")[0]!.path).toBe("/api/customers/c1/vehicles/v1/photos/p1");
    await waitFor(() => expect(within(form).getByText("1 de 6")).toBeVisible());
    expect(of("PATCH")).toEqual([]);
  });

  it("says the actions need a connection while offline, and sends nothing", async () => {
    const form = await openEditor("AB123CD");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const before = calls.length;
    save(form);
    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "Editar el vehículo y sus fotos necesita conexión.",
    );
    fireEvent.click(within(form).getByRole("button", { name: "Borrar foto 1" }));
    fireEvent.change(within(form).getByLabelText(/Agregar fotos/), {
      target: { files: [jpeg("uno.jpg")] },
    });
    await waitFor(() =>
      expect(within(form).getByRole("alert")).toHaveTextContent("necesita conexión"),
    );
    expect(calls.slice(before).filter((c) => c.method !== "GET")).toEqual([]);
  });

  it("replaces the add control with a line when there are 6 photos, and takes only what fits", async () => {
    vehicles[1]!.photos = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id }));
    const full = await openEditor("AC456EF");
    expect(within(full).queryByLabelText(/Agregar fotos/)).toBeNull();
    expect(within(full).getByText(/Ya tiene 6 fotos, el máximo por vehículo/)).toBeVisible();
  });

  it("takes the first photos that fit and says how many were left out", async () => {
    vehicles[1]!.photos = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
    const form = await openEditor("AC456EF");
    fireEvent.change(within(form).getByLabelText(/Agregar fotos/), {
      target: { files: [jpeg("1.jpg"), jpeg("2.jpg"), jpeg("3.jpg")] },
    });
    expect(await within(form).findByText("Solo entran 6 fotos: 2 quedaron afuera.")).toBeVisible();
    await waitFor(() => expect(of("PUT")).toHaveLength(1));
  });
});

describe("the edit drawer while photos are on their way", () => {
  it("keeps the save button and the add control closed until they are done", async () => {
    let finish!: () => void;
    hold = new Promise<void>((resolve) => (finish = resolve));
    const form = await openEditor("AC456EF");
    const picker = within(form).getByLabelText(/Agregar fotos/);
    fireEvent.change(picker, { target: { files: [jpeg("uno.jpg")] } });
    await within(form).findByText("Preparando fotos…");
    expect(within(form).getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
    expect(picker).toHaveAttribute("aria-disabled", "true");
    expect(fireEvent.click(picker)).toBe(false);

    finish();
    await waitFor(() => expect(of("PUT")).toHaveLength(1));
    await waitFor(() => expect(within(form).getByText("1 de 6")).toBeVisible());
    expect(within(form).getByRole("button", { name: "Guardar cambios" })).toBeEnabled();
    expect(picker).toHaveAttribute("aria-disabled", "false");
  });

  it("keeps the add control closed while the texts are being saved", async () => {
    const form = await openEditor("AB123CD");
    vi.mocked(fetch).mockImplementationOnce(() => new Promise<Response>(() => {}));
    save(form);
    await waitFor(() =>
      expect(within(form).getByLabelText(/Agregar fotos/)).toHaveAttribute("aria-disabled", "true"),
    );
  });
});
