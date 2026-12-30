import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setCompanyId } from "../../shared/currentCompany";
import { outbox } from "../../shared/outbox";
import { createQueryClient } from "../../shared/queryClient";
import { CustomerDetail } from "./CustomerDetail";

// Reducing is covered on its own; here a photo is whatever the file says.
// While set, reading a photo waits for it: the form is then "preparing".
let hold: Promise<void> | null = null;
vi.mock("./photos", async (original) => ({
  ...(await original<typeof import("./photos")>()),
  reducePhoto: vi.fn(async (file: File) => {
    await hold;
    if (file.name.startsWith("broken")) throw new Error("unreadable");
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
  headers: Record<string, string>;
}

const detail = {
  customer: { id: "c1", name: "Carlos Pérez", phone: "2615550002", vehicles: [] },
  stats: { salesCount: 0, spent: 0, lastVisit: null },
  sales: [],
  appointments: [],
};
const saved = {
  id: "v9",
  plate: "AB123CD",
  name: "Fiat Cronos",
  model: "",
  description: "",
  vehicleTypeId: null,
  photos: [],
};

let calls: Call[];
let post: (call: Call) => Response | Promise<Response>;
let put: (call: Call) => Response | Promise<Response>;
const posts = () => calls.filter((c) => c.method === "POST");
const puts = () => calls.filter((c) => c.method === "PUT");

beforeEach(() => {
  hold = null;
  calls = [];
  post = () => json(saved, 201);
  put = () => json(saved, 201);
  URL.createObjectURL = () => "blob:preview";
  URL.revokeObjectURL = () => undefined;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const call = {
        path,
        method,
        body: init?.body,
        headers: Object.fromEntries(new Headers(init?.headers)),
      };
      calls.push(call);
      if (method === "GET" && path === "/api/customers/c1") return json(detail);
      if (method === "GET" && path === "/api/vehicle-types") return json({ vehicleTypes: [] });
      if (method === "POST" && path === "/api/customers/c1/vehicles") return post(call);
      if (method === "PUT" && path.includes("/photos/")) return put(call);
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});

afterEach(() => {
  setCompanyId(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function openForm() {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <CustomerDetail customerId="c1" onBack={() => {}} />
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: "Agregar vehículo" }));
  return screen.findByRole("form", { name: "Agregar vehículo" });
}

const fill = (form: HTMLElement, label: string, value: string) =>
  fireEvent.change(within(form).getByLabelText(label), { target: { value } });

const jpeg = (name: string) => new File(["x"], name, { type: "image/jpeg" });

async function choose(form: HTMLElement, ...names: string[]) {
  const input = within(form).getByLabelText(/Agregar fotos/);
  fireEvent.change(input, { target: { files: names.map(jpeg) } });
  await waitFor(() => expect(within(form).queryByText("Preparando fotos…")).toBeNull());
}

const submit = (form: HTMLElement) =>
  fireEvent.click(within(form).getByRole("button", { name: "Agregar vehículo" }));

describe("the form to add a vehicle", () => {
  it("asks for Auto, Modelo (opcional) and Descripción (opcional)", async () => {
    const form = await openForm();
    expect(within(form).getByLabelText("Auto")).toBeRequired();
    expect(within(form).getByLabelText("Auto")).toHaveAttribute("maxlength", "60");
    expect(within(form).getByLabelText("Auto")).toHaveAttribute("placeholder", "Ej.: Fiat Cronos");
    expect(within(form).getByLabelText("Modelo (opcional)")).toHaveAttribute("maxlength", "100");
    expect(within(form).getByLabelText("Descripción (opcional)")).toHaveAttribute(
      "maxlength",
      "500",
    );
    expect(within(form).getByLabelText("Descripción (opcional)").tagName).toBe("TEXTAREA");
  });

  it("does not save without Auto and marks the field", async () => {
    const form = await openForm();
    fill(form, "Patente", "AB123CD");
    submit(form);
    const name = within(form).getByLabelText("Auto");
    expect(name).toBeInvalid();
    const reason = within(form).getByText("Escriba qué auto es, por ejemplo Fiat Cronos.");
    expect(name).toHaveAccessibleDescription(reason.textContent!);
    expect(reason).toHaveAttribute("role", "alert");
    expect(posts()).toEqual([]);
    expect(name).toHaveFocus();
  });

  it("saves with Auto and no Modelo", async () => {
    const form = await openForm();
    fill(form, "Patente", "AB123CD");
    fill(form, "Auto", "Fiat Cronos");
    submit(form);
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(JSON.parse(posts()[0]!.body as string)).toMatchObject({
      plate: "AB123CD",
      name: "Fiat Cronos",
      model: "",
      description: "",
    });
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Agregar vehículo" })).toBeNull(),
    );
  });

  it("queues a vehicle without photos while offline, with its name and description", async () => {
    setCompanyId("c1");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const enqueue = vi.spyOn(outbox, "enqueue").mockResolvedValue(undefined as never);
    const form = await openForm();
    fill(form, "Patente", "AB123CD");
    fill(form, "Auto", "Fiat Cronos");
    fill(form, "Descripción (opcional)", "Rayón en la puerta");
    submit(form);
    await waitFor(() => expect(enqueue).toHaveBeenCalledTimes(1));
    expect(enqueue.mock.calls[0]?.[0]).toMatchObject({
      method: "POST",
      path: "/api/customers/c1/vehicles",
      body: { plate: "AB123CD", name: "Fiat Cronos", description: "Rayón en la puerta" },
    });
    expect(posts()).toEqual([]);
  });

  it("asks for a camera or gallery photo, several at a time, and not for the camera alone", async () => {
    const form = await openForm();
    const input = within(form).getByLabelText(/Agregar fotos/);
    expect(input).toHaveAttribute("type", "file");
    expect(input).toHaveAttribute("accept", "image/*");
    expect(input).toHaveAttribute("multiple");
    expect(input).not.toHaveAttribute("capture");
  });
});

describe("photos while adding a vehicle", () => {
  it("queues nothing offline and says photos need a connection", async () => {
    setCompanyId("c1");
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const enqueue = vi.spyOn(outbox, "enqueue").mockResolvedValue(undefined as never);
    const form = await openForm();
    fill(form, "Patente", "AB123CD");
    fill(form, "Auto", "Fiat Cronos");
    await choose(form, "uno.jpg");
    submit(form);
    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "Las fotos necesitan conexión.",
    );
    expect(enqueue).not.toHaveBeenCalled();
    expect(posts()).toEqual([]);
    expect(within(form).getByLabelText("Auto")).toHaveValue("Fiat Cronos");
  });

  it("does not queue silently when the server cannot be reached, and sends again with the same client id", async () => {
    setCompanyId("c1");
    const enqueue = vi.spyOn(outbox, "enqueue").mockResolvedValue(undefined as never);
    post = () => {
      throw new TypeError("failed to fetch");
    };
    const form = await openForm();
    fill(form, "Patente", "AB123CD");
    fill(form, "Auto", "Fiat Cronos");
    await choose(form, "uno.jpg");
    submit(form);
    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "Las fotos necesitan conexión.",
    );
    expect(enqueue).not.toHaveBeenCalled();
    expect(within(form).getByLabelText("Auto")).toHaveValue("Fiat Cronos");
    expect(within(form).getAllByRole("listitem").length).toBeGreaterThan(1);

    post = () => json(saved, 200);
    submit(form);
    await waitFor(() => expect(posts()).toHaveLength(2));
    const ids = posts().map((c) => (JSON.parse(c.body as string) as { clientId: string }).clientId);
    expect(ids[0]).toBe(ids[1]);
  });

  it("saves the vehicle first, then sends the photos one at a time with PUT", async () => {
    const releases: (() => void)[] = [];
    put = () => new Promise<Response>((resolve) => releases.push(() => resolve(json(saved, 201))));
    const form = await openForm();
    fill(form, "Patente", "AB123CD");
    fill(form, "Auto", "Fiat Cronos");
    await choose(form, "uno.jpg", "dos.jpg");
    submit(form);

    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(calls.findIndex((c) => c.method === "POST")).toBeLessThan(
      calls.findIndex((c) => c.method === "PUT"),
    );
    expect(await within(form).findByText("Subiendo foto 1 de 2…")).toBeVisible();
    expect(within(form).getByText("Subiendo…")).toBeVisible();
    expect(within(form).getByText("En espera")).toBeVisible();
    expect(puts()).toHaveLength(1);

    releases[0]!();
    await waitFor(() => expect(puts()).toHaveLength(2));
    expect(await within(form).findByText("Subiendo foto 2 de 2…")).toBeVisible();
    expect(within(form).getByText("Subida")).toBeVisible();
    releases[1]!();

    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Agregar vehículo" })).toBeNull(),
    );
    const first = puts()[0]!;
    expect(first.path).toMatch(
      /^\/api\/customers\/c1\/vehicles\/v9\/photos\/[0-9a-f]{8}-[0-9a-f-]{27}$/,
    );
    expect(first.headers["content-type"]).toBe("image/jpeg");
    expect(first.body).toBeInstanceOf(Blob);
    expect(puts()[1]!.path).not.toBe(first.path);
  });

  it("keeps the drawer open when a photo fails and retries only that photo, with the same id", async () => {
    let failSecond = true;
    put = () =>
      failSecond && puts().length === 2
        ? json({ error: { code: "PHOTOS_UNAVAILABLE", message: "x" } }, 424)
        : json(saved, 201);
    const form = await openForm();
    fill(form, "Patente", "AB123CD");
    fill(form, "Auto", "Fiat Cronos");
    await choose(form, "uno.jpg", "dos.jpg");
    submit(form);

    expect(
      await within(form).findByText("El vehículo ya está guardado. Solo falta esa foto."),
    ).toBeVisible();
    expect(within(form).getByRole("alert")).toHaveTextContent(
      "Las fotos no están disponibles en este momento.",
    );
    expect(screen.getByRole("form", { name: "Agregar vehículo" })).toBeVisible();
    const failedId = puts()[1]!.path;

    failSecond = false;
    fireEvent.click(within(form).getByRole("button", { name: "No se subió. Reintentar" }));
    await waitFor(() => expect(puts()).toHaveLength(3));
    expect(puts()[2]!.path).toBe(failedId);
    await waitFor(() => expect(within(form).queryByText(/Solo falta esa foto/)).toBeNull());
    expect(posts()).toHaveLength(1);

    // The vehicle is saved: the main button closes, it never adds a second one.
    fireEvent.click(within(form).getByRole("button", { name: "Listo" }));
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Agregar vehículo" })).toBeNull(),
    );
    expect(posts()).toHaveLength(1);
  });

  it.each([
    ["PHOTO_LIMIT", 409, "Este vehículo ya tiene 6 fotos."],
    ["INVALID_PHOTO", 400, "El archivo no es una foto que se pueda guardar."],
    ["PAYLOAD_TOO_LARGE", 413, "La foto es demasiado grande."],
    ["PHOTOS_UNAVAILABLE", 424, "Las fotos no están disponibles en este momento."],
  ])("says what happened when the server answers %s", async (code, status, text) => {
    put = () => json({ error: { code, message: "x" } }, status);
    const form = await openForm();
    fill(form, "Patente", "AB123CD");
    fill(form, "Auto", "Fiat Cronos");
    await choose(form, "uno.jpg");
    submit(form);
    expect(await within(form).findByRole("alert")).toHaveTextContent(text);
  });

  it("reads a gateway 503 as no connection while sending a photo", async () => {
    put = () => new Response("", { status: 503 });
    const form = await openForm();
    fill(form, "Patente", "AB123CD");
    fill(form, "Auto", "Fiat Cronos");
    await choose(form, "uno.jpg");
    submit(form);
    expect(await within(form).findByRole("alert")).toHaveTextContent(
      "Las fotos necesitan conexión.",
    );
  });

  it("takes the first photos that fit and says how many were left out", async () => {
    const form = await openForm();
    await choose(form, ...["1", "2", "3", "4", "5", "6", "7", "8"].map((n) => `${n}.jpg`));
    expect(within(form).getByText("Solo entran 6 fotos: 2 quedaron afuera.")).toBeVisible();
    expect(within(form).getByText("6 de 6")).toBeVisible();
    expect(within(form).queryByLabelText(/Agregar fotos/)).toBeNull();
    expect(within(form).getByText(/Ya tiene 6 fotos, el máximo por vehículo/)).toBeVisible();
  });

  it("refuses a file it cannot read and goes on with the others", async () => {
    const form = await openForm();
    await choose(form, "uno.jpg", "broken.heic", "tres.jpg");
    expect(
      within(form).getByText("No se pudo leer «broken.heic». Pruebe con otra foto."),
    ).toBeVisible();
    expect(within(form).getByText("2 de 6")).toBeVisible();
  });

  it("removes a chosen photo from the list before saving", async () => {
    const form = await openForm();
    await choose(form, "uno.jpg", "dos.jpg");
    fireEvent.click(within(form).getByRole("button", { name: "Quitar foto 1 de la lista" }));
    expect(within(form).getByText("1 de 6")).toBeVisible();
  });
});

describe("photos chosen after the vehicle is saved", () => {
  async function savedWithOneFailure() {
    let failNext = true;
    put = () => {
      if (!failNext) return json(saved, 201);
      failNext = false;
      return json({ error: { code: "PHOTOS_UNAVAILABLE", message: "x" } }, 424);
    };
    const form = await openForm();
    fill(form, "Patente", "AB123CD");
    fill(form, "Auto", "Fiat Cronos");
    await choose(form, "uno.jpg");
    submit(form);
    await within(form).findByText("El vehículo ya está guardado. Solo falta esa foto.");
    return form;
  }

  it("are sent at once, and the form does not close over them", async () => {
    const form = await savedWithOneFailure();
    expect(puts()).toHaveLength(1);
    await choose(form, "dos.jpg");
    await waitFor(() => expect(puts()).toHaveLength(2));
    expect(puts()[1]!.path).toMatch(/\/vehicles\/v9\/photos\//);
    expect(posts()).toHaveLength(1);
    await waitFor(() => expect(within(form).getByText("Subida")).toBeVisible());
  });
});

describe("the add control while the form is busy", () => {
  const picker = (form: HTMLElement) => within(form).getByLabelText(/Agregar fotos/);

  it("stays focusable but does not open the picker or take files while photos are prepared", async () => {
    let finish!: () => void;
    hold = new Promise<void>((resolve) => (finish = resolve));
    const form = await openForm();
    fireEvent.change(picker(form), { target: { files: [jpeg("uno.jpg")] } });
    await within(form).findByText("Preparando fotos…");
    expect(picker(form)).toHaveAttribute("aria-disabled", "true");
    expect(picker(form)).not.toBeDisabled();
    expect(fireEvent.click(picker(form))).toBe(false); // the picker is not opened
    fireEvent.change(picker(form), { target: { files: [jpeg("dos.jpg")] } });
    finish();
    await waitFor(() => expect(within(form).getByText("1 de 6")).toBeVisible());
    expect(picker(form)).toHaveAttribute("aria-disabled", "false");
    expect(fireEvent.click(picker(form))).toBe(true);
  });

  it("is closed while the vehicle is being saved and while a photo is on its way", async () => {
    let answer!: (r: Response) => void;
    post = () => new Promise<Response>((resolve) => (answer = resolve));
    const releases: (() => void)[] = [];
    put = () => new Promise<Response>((resolve) => releases.push(() => resolve(json(saved, 201))));
    const form = await openForm();
    fill(form, "Patente", "AB123CD");
    fill(form, "Auto", "Fiat Cronos");
    await choose(form, "uno.jpg");
    submit(form);
    await waitFor(() => expect(picker(form)).toHaveAttribute("aria-disabled", "true"));
    answer(json(saved, 201));
    await waitFor(() => expect(puts()).toHaveLength(1));
    expect(picker(form)).toHaveAttribute("aria-disabled", "true");
    fireEvent.change(picker(form), { target: { files: [jpeg("dos.jpg")] } });
    releases[0]!();
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Agregar vehículo" })).toBeNull(),
    );
    expect(puts()).toHaveLength(1); // the second pick was not taken
  });

  it("does not offer to remove a photo that is about to be sent with the vehicle", async () => {
    post = () => new Promise<Response>(() => {});
    const form = await openForm();
    fill(form, "Patente", "AB123CD");
    fill(form, "Auto", "Fiat Cronos");
    await choose(form, "uno.jpg");
    expect(within(form).getByRole("button", { name: "Quitar foto 1 de la lista" })).toBeVisible();
    submit(form);
    await waitFor(() =>
      expect(within(form).queryByRole("button", { name: "Quitar foto 1 de la lista" })).toBeNull(),
    );
  });
});
