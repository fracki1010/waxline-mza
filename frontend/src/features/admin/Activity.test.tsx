import { focusManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../shared/messages";
import { panelMessages as t } from "./messages";
import { PanelApp } from "./PanelApp";
import { goTo } from "../../shared/navigate";

vi.mock("../../shared/navigate", () => ({ goTo: vi.fn() }));

type Handler = () => Response | Promise<Response>;
let routes: Record<string, Handler>;
let asked: string[];
let container: HTMLElement;

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });
const down = () => {
  throw new TypeError("offline");
};
const FIRST = "/api/admin/activity";
const page = (entries: unknown[], next: string | null = null) => json(200, { entries, next });
let ids = 0;
const entry = (action: string, extra = {}) => ({
  id: `e${ids++}`,
  at: new Date(2027, 0, 9, 8, 5).toISOString(),
  admin: { id: "a1", name: "Dueña" },
  action,
  company: { id: "c1", name: "Lavadero Centro" },
  confirmed: true,
  ...extra,
});
const account = { account: { id: "s1", username: "julian" } };

const button = (name: string) => within(screen.getByRole("main")).getByRole("button", { name });
const tab = (name: string) => within(screen.getByRole("navigation")).getByRole("button", { name });
const rows = () => screen.queryAllByRole("listitem");
const expectAccessible = async () => {
  expect(document.querySelectorAll("h1")).toHaveLength(1);
  // jsdom computes no colours, so contrast needs a real browser.
  const rules = { "color-contrast": { enabled: false } };
  expect((await axe.run(container, { rules })).violations.map((v) => v.id)).toEqual([]);
};
const open = async () => {
  ({ container } = render(<PanelApp />));
  await screen.findByRole("heading", { level: 1, name: t.companiesTitle });
  fireEvent.click(tab(t.activityTitle));
  const heading = await screen.findByRole("heading", { level: 1, name: t.activityTitle });
  expect(document.activeElement).toBe(heading);
};

beforeEach(() => {
  vi.mocked(goTo).mockClear();
  asked = [];
  routes = {
    "/api/admin/auth/me": () => json(200, { user: { id: "a1", displayName: "Dueña" } }),
    "/api/admin/companies": () => json(200, { companies: [] }),
    [FIRST]: () => page([entry("suspend-company")]),
  };
  vi.stubGlobal("fetch", async (path: string) => {
    if (path.startsWith(FIRST)) asked.push(path);
    return routes[path]!();
  });
});
afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
  vi.unstubAllGlobals();
});

describe("Activity", () => {
  it.each([
    ["create-company", account, "Creó la empresa con la cuenta julian"],
    ["rename-company", {}, "Cambió el nombre de la empresa"],
    ["suspend-company", {}, "Suspendió la empresa"],
    ["reactivate-company", {}, "Reactivó la empresa"],
    ["add-staff", account, "Agregó la cuenta julian"],
    ["disable-staff", account, "Deshabilitó la cuenta julian"],
    ["enable-staff", account, "Habilitó la cuenta julian"],
    ["reset-password", account, "Cambió la contraseña de julian"],
  ])("tells %s with its company, author and date", async (action, extra, text) => {
    routes[FIRST] = () => page([entry(action, extra)]);
    await open();
    const row = await screen.findByRole("listitem");
    expect(row.textContent).toContain(text);
    // A rename is recorded with the name it had.
    const former = action === "rename-company" ? "Se llamaba " : "";
    expect(row.textContent).toContain(`${text}${former}Lavadero Centro · Por Dueña`);
    expect(row.textContent).toContain("09/01/2027 08:05");
    expect(row.textContent).not.toContain(t.unconfirmed);
  });

  it("marks only the entries nobody can confirm, in the order received", async () => {
    routes[FIRST] = () =>
      page([entry("suspend-company"), entry("reset-password", { ...account, confirmed: false })]);
    await open();
    await screen.findAllByRole("listitem");
    expect(rows().map((r) => r.textContent!.includes(t.unconfirmed))).toEqual([false, true]);
    expect(screen.queryByRole("button", { name: t.seeMore })).toBeNull();
    await expectAccessible();
  });

  it("says so when there is none", async () => {
    routes[FIRST] = () => page([]);
    await open();
    await screen.findByText(t.noActivity);
    await expectAccessible();
  });

  it.each([
    ["no connection", down, t.checkConnection],
    ["a server failure", () => json(500), messages.genericError],
    ["an odd answer", () => json(200, {}), messages.genericError],
  ])("explains %s and loads on retry", async (_name, handler, text) => {
    const works = routes[FIRST]!;
    routes[FIRST] = handler;
    await open();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(t.activityFailed);
    expect(alert.textContent).toContain(text);
    await expectAccessible();
    routes[FIRST] = works;
    fireEvent.click(button(messages.retryButton));
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
    await waitFor(() => expect(rows()).toHaveLength(1));
  });

  it("loads the older ones below and moves the focus to them", async () => {
    routes[FIRST] = () => page([entry("suspend-company")], "5_a");
    let answer!: (r: Response) => void;
    routes[`${FIRST}?before=5_a`] = () => new Promise((r) => (answer = r));
    await open();
    await screen.findAllByRole("listitem");
    fireEvent.click(button(t.seeMore));
    await screen.findByRole("button", { name: t.loadingMore });
    fireEvent.click(button(t.loadingMore));
    expect(asked).toEqual([FIRST, `${FIRST}?before=5_a`]);
    await act(async () => answer(page([entry("rename-company"), entry("add-staff", account)])));
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(rows()[1]!.textContent).toContain(t.renamedCompany);
    expect(document.activeElement).toBe(rows()[1]);
    // That was the last page.
    expect(screen.queryByRole("button", { name: t.seeMore })).toBeNull();
    await expectAccessible();
  });

  it("keeps what is already shown when the older ones fail, and tries again", async () => {
    routes[FIRST] = () => page([entry("suspend-company")], "5_a");
    routes[`${FIRST}?before=5_a`] = down;
    await open();
    await screen.findAllByRole("listitem");
    fireEvent.click(button(t.seeMore));
    expect((await screen.findByRole("alert")).textContent).toContain(t.moreFailed);
    expect(rows()).toHaveLength(1);
    await expectAccessible();
    // Reading again later brings a newer entry, which must not take the focus.
    button(t.seeMore).focus();
    routes[FIRST] = () => page([entry("add-staff", account), entry("suspend-company")], "5_a");
    act(() => focusManager.setFocused(true));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows()).not.toContain(document.activeElement);

    routes[`${FIRST}?before=5_a`] = () => page([entry("rename-company")]);
    fireEvent.click(button(t.seeMore));
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not keep showing entries that could not be read again", async () => {
    await open();
    await screen.findAllByRole("listitem");
    routes[FIRST] = down;
    act(() => focusManager.setFocused(true));
    await screen.findByText(t.activityFailed);
    expect(rows()).toEqual([]);
    // Nor while trying again.
    routes[FIRST] = () => new Promise(() => {});
    fireEvent.click(button(messages.retryButton));
    await screen.findByText(t.activityLoading);
    expect(rows()).toEqual([]);
  });

  it("reads again on every visit, and the menu says where one is", async () => {
    await open();
    await screen.findAllByRole("listitem");
    expect(tab(t.activityTitle).getAttribute("aria-current")).toBe("page");
    expect(tab(t.companiesTitle).getAttribute("aria-current")).toBeNull();
    fireEvent.click(tab(t.companiesTitle));
    await screen.findByRole("heading", { level: 1, name: t.companiesTitle });
    expect(tab(t.companiesTitle).getAttribute("aria-current")).toBe("page");
    routes[FIRST] = () => page([entry("rename-company"), entry("suspend-company")]);
    fireEvent.click(tab(t.activityTitle));
    await waitFor(() => expect(rows()).toHaveLength(2));
  });

  it("goes to the sign-in when the session has ended", async () => {
    routes[FIRST] = () => json(401, { error: { code: "UNAUTHENTICATED", message: "x" } });
    render(<PanelApp />);
    await screen.findByRole("heading", { level: 1, name: t.companiesTitle });
    fireEvent.click(tab(t.activityTitle));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/"));
  });
});
