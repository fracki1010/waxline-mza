import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { ServiceList } from "./ServiceList";
import type { Service } from "./services";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const calls: { path: string; method: string; body?: string }[] = [];
let services: Service[] = [];

beforeEach(() => {
  calls.length = 0;
  services = [
    {
      id: "s1",
      name: "Lavado completo",
      active: true,
      price: 4500,
      category: "lavados",
      durationMinutes: 45,
      recipe: [],
      cost: null,
      costKnown: false,
      margin: null,
    },
  ];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ path, method, body: init?.body as string | undefined });
      if (method === "GET" && path === "/api/services") return json({ services });
      if (method === "POST" && path === "/api/services") {
        services = [
          ...services,
          {
            id: "s2",
            name: "Encerado",
            active: true,
            price: null,
            category: "lavados",
            durationMinutes: null,
            recipe: [],
            cost: null,
            costKnown: false,
            margin: null,
          },
        ];
        return json({ id: "s2", name: "Encerado", active: true }, 201);
      }
      if (path === "/api/services/s1" && method === "PATCH") {
        const body = JSON.parse(init?.body as string) as Partial<Service>;
        services = services.map((s) => (s.id === "s1" ? { ...s, ...body } : s));
        return json({ id: "s1" });
      }
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderList() {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <ServiceList />
    </QueryClientProvider>,
  );
}

describe("ServiceList", () => {
  it("adds a service with its price from the drawer", async () => {
    renderList();
    await screen.findByRole("button", { name: /Lavado completo/ });
    fireEvent.click(screen.getByRole("button", { name: "Nuevo servicio" }));
    fireEvent.change(screen.getByLabelText("Nombre del servicio"), {
      target: { value: "Pulido" },
    });
    fireEvent.change(screen.getByLabelText("Precio (pesos)"), { target: { value: "4500" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar servicio" }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          path: "/api/services",
          method: "POST",
          body: '{"name":"Pulido","category":"lavados","price":4500}',
        }),
      ),
    );
  });

  it("adds a service by name", async () => {
    renderList();
    await screen.findByRole("button", { name: /Lavado completo/ });
    fireEvent.click(screen.getByRole("button", { name: "Nuevo servicio" }));
    fireEvent.change(screen.getByLabelText("Nombre del servicio"), {
      target: { value: "Encerado" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Agregar servicio" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(calls).toContainEqual(
      expect.objectContaining({
        path: "/api/services",
        method: "POST",
        body: '{"name":"Encerado","category":"lavados"}',
      }),
    );
  });

  it("opens the service detail when its card is tapped", async () => {
    renderList();
    fireEvent.click(await screen.findByRole("button", { name: /Lavado completo/ }));
    expect(screen.getByRole("heading", { level: 1, name: "Lavado completo" })).toBeInTheDocument();
    expect(screen.getByText("$4.500")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Volver a servicios" })).toBeInTheDocument();
  });

  it("edits name and price from the detail drawer", async () => {
    renderList();
    fireEvent.click(await screen.findByRole("button", { name: /Lavado completo/ }));
    fireEvent.click(screen.getByRole("button", { name: "Editar servicio" }));
    fireEvent.change(screen.getByLabelText("Nombre del servicio"), {
      target: { value: "Lavado premium" },
    });
    fireEvent.change(screen.getByLabelText("Precio (pesos)"), { target: { value: "6000" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar servicio" }));
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          path: "/api/services/s1",
          method: "PATCH",
          body: '{"name":"Lavado premium","category":"lavados","durationMinutes":45,"price":6000}',
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1, name: "Lavado premium" })).toBeInTheDocument(),
    );
  });

  it("shows the category tabs and filters the list by them", async () => {
    services = [
      ...services,
      {
        id: "s3",
        name: "Encerado cerámico",
        active: true,
        price: 850,
        category: "detailing",
        durationMinutes: 90,
        recipe: [],
        cost: null,
        costKnown: false,
        margin: null,
      },
    ];
    renderList();
    await screen.findByRole("button", { name: /Lavado completo/ });
    expect(screen.queryByRole("button", { name: /Encerado cerámico/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Detailing" }));
    expect(screen.getByRole("button", { name: /Encerado cerámico/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Lavado completo/ })).not.toBeInTheDocument();
  });

  it("switches a service on and off from its card", async () => {
    renderList();
    const toggle = await screen.findByRole("switch", { name: "Disponibilidad de Lavado completo" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(calls).toContainEqual(
        expect.objectContaining({
          path: "/api/services/s1",
          method: "PATCH",
          body: '{"active":false}',
        }),
      ),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("deactivates a service from its detail and shows it as inactive", async () => {
    renderList();
    fireEvent.click(await screen.findByRole("button", { name: /Lavado completo/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Desactivar/ }));
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Inactivo"),
    );
    expect(calls).toContainEqual(
      expect.objectContaining({
        path: "/api/services/s1",
        method: "PATCH",
        body: '{"active":false}',
      }),
    );
  });
});
