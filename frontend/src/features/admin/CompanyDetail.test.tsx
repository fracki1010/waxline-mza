import { focusManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../shared/messages";
import { panelMessages as t } from "./messages";
import { PanelApp } from "./PanelApp";
import { goTo } from "../../shared/navigate";

vi.mock("../../shared/navigate", () => ({ goTo: vi.fn() }));

type Handler = () => Response | Promise<Response>;
type Account = { id: string; displayName: string; username: string; active: boolean };
let routes: Record<string, Handler>;
let sent: [string, unknown][];
let company: { name: string; status: string; staff: Account[] | null };
let container: HTMLElement;

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });
const err = (status: number, code: string) => json(status, { error: { code, message: "x" } });
const down = () => {
  throw new TypeError("offline");
};
const LIST = "/api/admin/companies";
const ONE = `${LIST}/c1`;
const facts = () => ({
  id: "c1",
  name: company.name,
  status: company.status,
  createdAt: "2026-12-23T15:00:00.000Z",
});
const marina = { id: "s1", displayName: "Marina Sosa", username: "marina", active: true };
const julian = { id: "s2", displayName: "Julián Ortiz", username: "julian", active: true };
const carla = { id: "s3", displayName: "Carla Funes", username: "carla", active: false };

const button = (name: string) => within(screen.getByRole("main")).getByRole("button", { name });
const click = (name: string) => {
  button(name).focus(); // as a real click does
  fireEvent.click(button(name));
};
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const dialog = () => screen.queryByRole("dialog");
const inDialog = (name: string) => within(dialog()!).getByRole("button", { name });
const errorOf = (label: string) =>
  field(label).getAttribute("aria-invalid") &&
  document.getElementById(field(label).getAttribute("aria-describedby")!)!.textContent;
const closed = () => waitFor(() => expect(dialog()).toBeNull());
const rowOf = (name: string) =>
  screen.getAllByRole("listitem").find((li) => li.textContent!.includes(name))!;
const expectAccessible = async () => {
  expect(document.querySelectorAll("h1")).toHaveLength(1);
  // jsdom computes no colours, so contrast needs a real browser.
  const rules = { "color-contrast": { enabled: false } };
  expect((await axe.run(container, { rules })).violations.map((v) => v.id)).toEqual([]);
};
const open = async () => {
  ({ container } = render(
    <StrictMode>
      <PanelApp />
    </StrictMode>,
  ));
  fireEvent.click(await screen.findByRole("button", { name: /Lavadero Centro/ }));
  const heading = await screen.findByRole("heading", { level: 1, name: "Lavadero Centro" });
  expect(document.activeElement).toBe(heading);
};
const loaded = async () => {
  await open();
  await screen.findByRole("button", { name: t.rename });
};

beforeEach(() => {
  vi.mocked(goTo).mockClear();
  // jsdom has no modal dialogs. Like a browser, closing gives the focus back.
  let opener: Element | null = null;
  HTMLDialogElement.prototype.showModal = function () {
    opener = document.activeElement;
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
    (opener as HTMLElement | null)?.focus();
  };
  sent = [];
  company = { name: "Lavadero Centro", status: "active", staff: [marina, julian, carla] };
  routes = {
    "GET /api/admin/auth/me": () => json(200, { user: { id: "a1", displayName: "Dueña" } }),
    [`GET ${LIST}`]: () =>
      json(200, {
        companies: [
          { ...facts(), id: "c0", name: "Autobrillo", staffCount: 1 },
          { ...facts(), staffCount: 3 },
        ],
      }),
    [`GET ${ONE}`]: () => json(200, { ...facts(), staff: company.staff }),
  };
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    if (init?.method) sent.push([key, init.body ? JSON.parse(init.body as string) : undefined]);
    return routes[key]!();
  });
});
afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
  vi.unstubAllGlobals();
});

describe("Company detail", () => {
  it("shows its facts and its staff, and goes back to the list", async () => {
    await loaded();
    const text = container.textContent!;
    for (const part of ["Lavadero Centro", "23/12/2026", "3 cuentas"]) expect(text).toContain(part);
    expect(rowOf("Marina Sosa").textContent).toMatch(/marina.*Activa/);
    expect(rowOf("Carla Funes").textContent).toMatch(/carla.*Deshabilitada/);
    expect(screen.queryByText(t.suspendedNote)).toBeNull();
    // Still inside Empresas for the menu.
    const tab = within(screen.getByRole("navigation")).getByRole("button", { current: "page" });
    expect(tab.textContent).toContain(t.companiesTitle);
    await expectAccessible();
    click(t.companiesTitle);
    await screen.findByRole("heading", { level: 1, name: t.companiesTitle });
  });

  it.each([
    ["no connection", down, t.checkConnection],
    ["a server failure", () => json(500), messages.genericError],
    ["an odd answer", () => json(200, {}), messages.genericError],
  ])("explains %s and loads on retry", async (_name, handler, text) => {
    const works = routes[`GET ${ONE}`]!;
    routes[`GET ${ONE}`] = handler;
    await open();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(t.companyFailed);
    expect(alert.textContent).toContain(text);
    expect(screen.queryByRole("button", { name: t.suspend })).toBeNull();
    await expectAccessible();
    routes[`GET ${ONE}`] = works;
    click(messages.retryButton);
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
    await screen.findByRole("button", { name: t.rename });
  });

  it("still allows suspending when its staff cannot be read", async () => {
    company.staff = null;
    await loaded();
    expect(screen.getByRole("alert").textContent).toContain(t.staffFailed);
    expect(container.textContent).toContain(t.noData);
    expect(button(t.suspend)).toBeTruthy();
    await expectAccessible();
    company.staff = [marina];
    click(messages.retryButton);
    await screen.findByText("Marina Sosa");
    expect(document.activeElement).toBe(screen.getByRole("heading", { name: t.columnStaff }));
  });

  it("asks before suspending, naming the company, and sends it once", async () => {
    await loaded();
    click(t.suspend);
    expect(dialog()!.textContent).toContain(t.suspendText);
    expect(screen.getByRole("dialog", { name: "¿Suspender Lavadero Centro?" })).toBeTruthy();
    // A second tap or an Enter must not confirm by itself.
    expect(document.activeElement!.tagName).toBe("H2");
    await expectAccessible();
    click(t.cancel);
    await closed();
    expect(document.activeElement).toBe(button(t.suspend));
    expect(sent).toEqual([]);

    let answer!: () => void;
    routes[`POST ${ONE}/suspend`] = () =>
      new Promise((r) => {
        answer = () => {
          company.status = "suspended";
          r(json(200, facts()));
        };
      });
    click(t.suspend);
    const confirm = inDialog("Suspender Lavadero Centro");
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await within(dialog()!).findByRole("button", { name: t.saving });
    // Leaving now would hide how it ended.
    expect(within(dialog()!).queryByRole("button", { name: t.cancel })).toBeNull();
    fireEvent(dialog()!, new Event("cancel", { cancelable: true }));
    expect(dialog()).toBeTruthy();
    // A browser closes it anyway on a second Escape.
    (dialog() as HTMLDialogElement).close();
    fireEvent(container.querySelector("dialog")!, new Event("close"));
    expect(dialog()).toBeTruthy();
    answer();
    await closed();
    expect(sent).toHaveLength(1);
    expect(screen.getByText(t.suspendedNote)).toBeTruthy();
    expect(document.activeElement).toBe(button(t.reactivate));
    await expectAccessible();
  });

  it("closes with Escape without changing anything", async () => {
    await loaded();
    click(t.suspend);
    fireEvent(dialog()!, new Event("cancel", { cancelable: true }));
    await closed();
    expect(sent).toEqual([]);
  });

  it("reactivates at once, sending it once", async () => {
    company.status = "suspended";
    routes[`POST ${ONE}/reactivate`] = () => {
      company.status = "active";
      return json(200, facts());
    };
    await loaded();
    click(t.reactivate);
    click(t.reactivate);
    await screen.findByRole("button", { name: t.suspend });
    expect(sent).toHaveLength(1);
    expect(screen.queryByText(t.suspendedNote)).toBeNull();
  });

  it("renames, starting from the current name", async () => {
    await loaded();
    click(t.rename);
    expect(field(t.companyNameLabel).value).toBe("Lavadero Centro");
    expect(document.activeElement).toBe(field(t.companyNameLabel));
    expect(dialog()!.textContent).not.toMatch(/c[oó]digo/i);
    type(t.companyNameLabel, " ");
    fireEvent.click(inDialog(t.saveName));
    expect(errorOf(t.companyNameLabel)).toContain(t.required);
    expect(sent).toEqual([]);

    routes[`PATCH ${ONE}`] = () => err(409, "NAME_TAKEN");
    type(t.companyNameLabel, "Autobrillo");
    fireEvent.click(inDialog(t.saveName));
    await waitFor(() => expect(errorOf(t.companyNameLabel)).toContain(t.nameTaken));
    expect(field(t.companyNameLabel).value).toBe("Autobrillo");
    await expectAccessible();

    routes[`PATCH ${ONE}`] = () => {
      company.name = "Lavadero Sur";
      return json(200, facts());
    };
    type(t.companyNameLabel, "Lavadero Sur");
    fireEvent.click(inDialog(t.saveName));
    await closed();
    expect(screen.getByRole("heading", { level: 1, name: "Lavadero Sur" })).toBeTruthy();
    expect(sent.at(-1)).toEqual([`PATCH ${ONE}`, { name: "Lavadero Sur" }]);
  });
});

describe("Staff accounts", () => {
  const add = (over: Record<string, string> = {}) => {
    const typed = {
      [t.personNameLabel]: "Marina Paz",
      [messages.usernameLabel]: "mpaz",
      [t.initialPasswordLabel]: "una clave larga",
      ...over,
    };
    for (const [label, value] of Object.entries(typed)) type(label, value);
    // A double tap.
    const confirm = inDialog(t.addAccount);
    fireEvent.click(confirm);
    fireEvent.click(confirm);
  };

  it("adds an account, keeping all but the password when the username is taken", async () => {
    await loaded();
    click(t.addAccount);
    routes[`POST ${ONE}/staff`] = () => err(409, "USERNAME_TAKEN");
    add({ [messages.usernameLabel]: "marina" });
    await waitFor(() => expect(errorOf(messages.usernameLabel)).toContain(t.usernameTaken));
    expect(document.activeElement).toBe(field(messages.usernameLabel));
    expect(field(t.personNameLabel).value).toBe("Marina Paz");
    expect(field(t.initialPasswordLabel).value).toBe("");
    expect(errorOf(t.initialPasswordLabel)).toContain(t.retypePassword);
    await expectAccessible();

    routes[`POST ${ONE}/staff`] = () => {
      company.staff!.push({ ...marina, id: "s4", displayName: "Marina Paz", username: "mpaz" });
      return json(201, {});
    };
    add();
    await closed();
    expect(rowOf("Marina Paz")).toBeTruthy();
    expect(sent).toHaveLength(2);
    expect(sent.at(-1)![1]).toEqual({
      displayName: "Marina Paz",
      username: "mpaz",
      password: "una clave larga",
    });
  });

  it("refuses account details the server would refuse, without sending them", async () => {
    await loaded();
    click(t.addAccount);
    add({
      [t.personNameLabel]: "",
      [messages.usernameLabel]: " ",
      [t.initialPasswordLabel]: "corta",
    });
    expect(errorOf(t.personNameLabel)).toContain(t.required);
    expect(errorOf(messages.usernameLabel)).toContain(t.required);
    expect(errorOf(t.initialPasswordLabel)).toContain(t.passwordTooShort);
    expect(document.activeElement).toBe(field(t.personNameLabel));
    expect(sent).toEqual([]);
  });

  it("changes a password and says so", async () => {
    routes[`POST ${ONE}/staff/s2/reset-password`] = () => json(200, julian);
    await loaded();
    click(t.changePasswordOf("Julián Ortiz"));
    expect(dialog()!.textContent).toContain(t.changePasswordText);
    type(t.newPasswordLabel, "otra clave larga");
    fireEvent.click(inDialog(t.changePassword));
    await closed();
    expect(sent.at(-1)![1]).toEqual({ password: "otra clave larga" });
    expect(screen.getByRole("status").textContent).toContain(t.passwordChanged("Julián Ortiz"));
    // Said once: the next action clears it.
    click(t.rename);
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("warns that nobody will be able to enter only for the last active account", async () => {
    await loaded();
    click(t.disableAccount("Marina Sosa"));
    expect(dialog()!.textContent).toContain(t.disableText);
    expect(dialog()!.textContent).not.toContain(t.disableLastText("Lavadero Centro"));
    routes[`POST ${ONE}/staff/s1/disable`] = () => {
      company.staff = [{ ...marina, active: false }, julian, carla];
      return json(200, {});
    };
    fireEvent.click(inDialog(t.disableConfirm));
    await closed();
    expect(document.activeElement).toBe(button(t.enableAccount("Marina Sosa")));

    click(t.disableAccount("Julián Ortiz"));
    expect(screen.getByRole("dialog", { name: "¿Deshabilitar a Julián Ortiz?" })).toBeTruthy();
    expect(dialog()!.textContent).toContain(t.disableLastText("Lavadero Centro"));
    await expectAccessible();
  });

  it("warns too when it becomes the last one while the dialog is open", async () => {
    await loaded();
    click(t.disableAccount("Marina Sosa"));
    expect(dialog()!.textContent).not.toContain(t.disableLastText("Lavadero Centro"));
    company.staff = [marina, { ...julian, active: false }, carla];
    act(() => focusManager.setFocused(true));
    await within(dialog()!).findByText(t.disableLastText("Lavadero Centro"));
  });

  it("enables an account at once", async () => {
    routes[`POST ${ONE}/staff/s3/enable`] = () => {
      company.staff = [marina, julian, { ...carla, active: true }];
      return json(200, {});
    };
    await loaded();
    click(t.enableAccount("Carla Funes"));
    await screen.findByRole("button", { name: t.disableAccount("Carla Funes") });
    expect(sent).toHaveLength(1);
  });
});

describe("Changes without a clear answer", () => {
  it.each([
    ["no connection", down, t.changeUnknown, "otra clave larga"],
    ["a server failure", () => json(500), t.changeUnknown, "otra clave larga"],
    ["a busy server", () => err(429, "TOO_MANY_REQUESTS"), messages.serverBusy, "otra clave larga"],
    ["a refusal", () => err(400, "VALIDATION_ERROR"), messages.validationError, ""],
  ])("says so in the dialog after %s", async (_name, handler, text, kept) => {
    routes[`POST ${ONE}/staff/s1/reset-password`] = handler;
    await loaded();
    click(t.changePasswordOf("Marina Sosa"));
    type(t.newPasswordLabel, "otra clave larga");
    fireEvent.click(inDialog(t.changePassword));
    const alert = await within(dialog()!).findByRole("alert");
    expect(alert.textContent).toContain(text);
    expect(document.activeElement).toBe(alert);
    expect(field(t.newPasswordLabel).value).toBe(kept);
  });

  it("asks to check the staff when an account may have been added", async () => {
    routes[`POST ${ONE}/staff`] = () => {
      company.staff!.push({ ...marina, id: "s4", displayName: "Marina Paz", username: "mpaz" });
      return down();
    };
    await loaded();
    click(t.addAccount);
    type(t.personNameLabel, "Marina Paz");
    type(messages.usernameLabel, "mpaz");
    type(t.initialPasswordLabel, "una clave larga");
    fireEvent.click(inDialog(t.addAccount));
    expect((await within(dialog()!).findByRole("alert")).textContent).toContain(t.addUnknown);
    // Read again behind the dialog, so the answer is there on closing it.
    await screen.findByText("Marina Paz");
    click(t.cancel);
    await closed();
    expect(rowOf("Marina Paz")).toBeTruthy();
  });

  it("keeps the explanation when the company cannot be read again either", async () => {
    await loaded();
    click(t.suspend);
    routes[`POST ${ONE}/suspend`] = down;
    routes[`GET ${ONE}`] = down;
    fireEvent.click(inDialog("Suspender Lavadero Centro"));
    await screen.findByText(t.companyFailed);
    expect(dialog()!.textContent).toContain(t.changeUnknown);
    click(t.cancel);
    await closed();
    // The button that opened it is gone, and the focus must not be lost with it.
    expect(document.activeElement).toBe(screen.getByRole("heading", { level: 1 }));
    // Nor are the old details shown while trying again.
    routes[`GET ${ONE}`] = () => new Promise(() => {});
    click(messages.retryButton);
    await screen.findByText(t.companyLoading);
    expect(screen.queryByRole("button", { name: t.suspend })).toBeNull();
  });

  it("explains a reactivation that failed", async () => {
    company.status = "suspended";
    routes[`POST ${ONE}/reactivate`] = down;
    await loaded();
    click(t.reactivate);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(t.changeUnknown);
    expect(document.activeElement).toBe(alert);
  });

  it("goes to the sign-in when the session has ended", async () => {
    routes[`POST ${ONE}/suspend`] = () => err(401, "UNAUTHENTICATED");
    await loaded();
    click(t.suspend);
    fireEvent.click(inDialog("Suspender Lavadero Centro"));
    await waitFor(() => expect(goTo).toHaveBeenCalledWith("/"));
    expect(dialog()).toBeNull();
  });
});
