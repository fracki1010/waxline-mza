import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../shared/queryClient";
import { version } from "../../../package.json";
import { SettingsScreen } from "./SettingsScreen";

const memory = new Map<string, unknown>();

vi.mock("idb-keyval", () => ({
  createStore: () => ({}),
  get: async (key: string) => memory.get(key),
  set: async (key: string, value: unknown) => {
    memory.set(key, value);
  },
  update: async (key: string, updater: (old: unknown) => unknown) => {
    memory.set(key, updater(memory.get(key)));
  },
}));

const company = { id: "c1", name: "Lavadero Uno" };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

let signOutCalls = 0;

beforeEach(() => {
  memory.clear();
  signOutCalls = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string, init?: RequestInit) => {
      if (path === "/api/auth/me") {
        return json({ user: { id: "s1", displayName: "Ana Pérez" }, company });
      }
      if (path === "/api/auth/sign-out" && init?.method === "POST") {
        signOutCalls += 1;
        return new Response(null, { status: 204 });
      }
      return json({ error: { code: "NOT_FOUND", message: "x" } }, 404);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderSettings() {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <SettingsScreen />
    </QueryClientProvider>,
  );
}

describe("SettingsScreen", () => {
  it("shows the signed-in staff member with initials and the sync section", async () => {
    renderSettings();
    expect(await screen.findByText("Ana Pérez")).toBeInTheDocument();
    expect(screen.getByText("AP")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Sincronización" })).toBeInTheDocument();
  });

  it("shows the version of the app", () => {
    renderSettings();
    expect(screen.getByText(`Versión ${version}`)).toBeVisible();
  });

  it("signs out when the sign-out button is pressed", async () => {
    renderSettings();
    await screen.findByText("Ana Pérez");
    fireEvent.click(screen.getByRole("button", { name: "Salir" }));
    await waitFor(() => expect(signOutCalls).toBe(1));
  });
});
