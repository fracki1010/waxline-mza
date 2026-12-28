import { focusManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../shared/messages";
import { panelMessages as t } from "./messages";
import { PanelApp } from "./PanelApp";

type Handler = () => Response | Promise<Response>;
let routes: Record<string, Handler>;
let sent: Record<string, unknown>[];
let container: HTMLElement;

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });
const err = (status: number, code: string) => json(status, { error: { code, message: "x" } });
const down = () => {
  throw new TypeError("offline");
};
const LIST = "GET /api/admin/companies";
const CREATE = "POST /api/admin/companies";
const company = (name: string, extra = {}) => ({
  id: name,
  name,
  code: name.toLowerCase().replace(/\W+/g, "-"),
  status: "active",
  createdAt: "2026-12-23T15:00:00.000Z",
  staffCount: 4,
  ...extra,
});
const COMPANIES = [
  company("Autobrillo Norte", { staffCount: 1 }),
  company("La Esquina", { staffCount: null }),
  company("Lavadero San Martín", { status: "suspended" }),
];
const listed = (companies: unknown[]) => () => json(200, { companies });

const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
const button = (name: string) => within(screen.getByRole("main")).getByRole("button", { name });
const tab = (name: string) => within(screen.getByRole("navigation")).getByRole("button", { name });
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name);
const search = (value: string) =>
  fireEvent.change(field(t.companySearchLabel), { target: { value } });
const names = () =>
  screen.queryAllByRole("listitem").map((li) => within(li).getByTestId("company-name").textContent);
const expectAccessible = async () => {
  expect(document.querySelectorAll("main")).toHaveLength(1);
  expect(document.querySelectorAll("h1")).toHaveLength(1);
  // jsdom computes no colours, so contrast needs a real browser.
  const rules = { "color-contrast": { enabled: false } };
  expect((await axe.run(container, { rules })).violations.map((v) => v.id)).toEqual([]);
};
const open = async () => {
  ({ container } = render(<PanelApp />));
  await heading(t.companiesTitle);
};

beforeEach(() => {
  sent = [];
  routes = {
    "GET /api/admin/auth/me": () => json(200, { user: { id: "a1", displayName: "Dueña" } }),
    [LIST]: listed(COMPANIES),
  };
  vi.stubGlobal("fetch", async (path: string, init?: RequestInit) => {
    const key = `${init?.method ?? "GET"} ${path}`;
    if (key === CREATE) sent.push(JSON.parse(init!.body as string) as Record<string, unknown>);
    return routes[key]!();
  });
});
afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
  vi.unstubAllGlobals();
});

describe("Companies", () => {
  it("shows each company with its code, staff, date and status", async () => {
    await open();
    const rows = await screen.findAllByRole("listitem");
    const text = rows.map((r) => r.textContent!);
    expect(text[0]).toMatch(
      /Autobrillo Norte.*autobrillo-norte.*1 cuenta(?!s).*23\/12\/2026.*Activa/,
    );
    expect(text[1]).toContain(t.staffUnknown);
    expect(text[2]).toMatch(/4 cuentas.*Suspendida/);
    await expectAccessible();
  });

  it("searches by name, whatever the case, accents or spaces around", async () => {
    await open();
    await screen.findAllByRole("listitem");
    search("  san martin ");
    expect(names()).toEqual(["Lavadero San Martín"]);
    // By name only: a code is not a name.
    search("autobrillo-norte");
    expect(names()).toEqual([]);
    expect(screen.getByText(t.noMatch("autobrillo-norte"))).toBeTruthy();
    await expectAccessible();
    fireEvent.click(button(t.clearSearch));
    expect(names()).toHaveLength(3);
    expect(document.activeElement).toBe(field(t.companySearchLabel));
  });

  it("invites to create the first one when there are none", async () => {
    routes[LIST] = listed([]);
    await open();
    await screen.findByText(t.noCompanies);
    expect(screen.queryByLabelText(t.companySearchLabel)).toBeNull();
    await expectAccessible();
    fireEvent.click(button(t.newCompany));
    await heading(t.newCompany);
  });

  it.each([
    ["no connection", down, t.checkConnection],
    ["a server failure", () => json(500), messages.genericError],
    ["an odd answer", () => json(200, {}), messages.genericError],
  ])("explains %s and loads on retry", async (_name, handler, text) => {
    routes[LIST] = handler;
    await open();
    expect((await screen.findByRole("alert")).textContent).toContain(text);
    await expectAccessible();
    routes[LIST] = listed(COMPANIES);
    fireEvent.click(button(messages.retryButton));
    expect(document.activeElement).toBe(await heading(t.companiesTitle));
    await waitFor(() => expect(names()).toHaveLength(3));
  });

  it("does not keep showing companies that could not be read again", async () => {
    await open();
    await screen.findAllByRole("listitem");
    routes[LIST] = down;
    act(() => focusManager.setFocused(true));
    await screen.findByText(t.companiesFailed);
    expect(names()).toEqual([]);
    // Nor while trying again.
    routes[LIST] = () => new Promise(() => {});
    fireEvent.click(button(messages.retryButton));
    await screen.findByText(t.companiesLoading);
    expect(names()).toEqual([]);
  });

  it("goes to the sign-in when the session has ended", async () => {
    routes[LIST] = () => err(401, "UNAUTHENTICATED");
    render(<PanelApp />);
    await heading(t.signInTitle);
  });
});

describe("New company", () => {
  const TYPED = {
    [t.companyNameLabel]: "Lavadero Belgrano",
    [messages.companyCodeLabel]: "Belgrano ",
    [t.personNameLabel]: "Marina Sosa",
    [messages.usernameLabel]: "marina",
    [t.initialPasswordLabel]: "una clave larga",
  };
  const fill = (over: Record<string, string> = {}) => {
    for (const [label, value] of Object.entries({ ...TYPED, ...over })) {
      fireEvent.change(field(label), { target: { value } });
    }
  };
  const submit = () => fireEvent.submit(field(t.companyNameLabel).form!);
  const values = () => Object.keys(TYPED).map((label) => field(label).value);
  const errorOf = (label: string) =>
    field(label).getAttribute("aria-invalid") &&
    document.getElementById(field(label).getAttribute("aria-describedby")!)!.textContent;
  const openForm = async () => {
    await open();
    await screen.findAllByRole("listitem");
    fireEvent.click(button(t.newCompany));
    expect(document.activeElement).toBe(await heading(t.newCompany));
  };

  it("sends everything once for a double tap and returns to an updated list", async () => {
    await openForm();
    await expectAccessible();
    let answer!: (r: Response) => void;
    routes[CREATE] = () => new Promise((r) => (answer = r));
    fill();
    submit();
    submit();
    await screen.findByRole("button", { name: t.creatingCompany });
    submit();
    // Leaving now would hide how the creation ended.
    fireEvent.click(button(t.companiesTitle));
    fireEvent.click(tab(t.companiesTitle));
    fireEvent.click(tab(t.activityTitle));
    expect(tab(t.activityTitle).getAttribute("aria-disabled")).toBe("true");
    expect(screen.queryByRole("button", { name: t.cancel })).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(t.newCompany);
    expect(sent).toEqual([
      {
        requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) as string,
        name: "Lavadero Belgrano",
        code: "Belgrano ",
        staff: { displayName: "Marina Sosa", username: "marina", password: "una clave larga" },
      },
    ]);
    routes[LIST] = listed([...COMPANIES, company("Lavadero Belgrano")]);
    await act(async () => answer(json(201, company("Lavadero Belgrano"))));
    expect(document.activeElement).toBe(await heading(t.companiesTitle));
    await waitFor(() => expect(names()).toContain("Lavadero Belgrano"));
  });

  it.each([
    ["CODE_TAKEN", messages.companyCodeLabel, t.codeTaken],
    ["NAME_TAKEN", t.companyNameLabel, t.nameTaken],
  ])("keeps everything except the password after %s", async (code, label, text) => {
    await openForm();
    routes[CREATE] = () => err(409, code);
    fill();
    submit();
    await waitFor(() => expect(errorOf(label)).toContain(text));
    expect(document.activeElement).toBe(field(label));
    expect(values()).toEqual(["Lavadero Belgrano", "Belgrano ", "Marina Sosa", "marina", ""]);
    expect(errorOf(t.initialPasswordLabel)).toContain(t.retypePassword);
    await expectAccessible();
    // Corrected and sent again, still the same request.
    routes[CREATE] = () => json(201, company("Otro"));
    fill({ [label]: "otro" });
    submit();
    await heading(t.companiesTitle);
    expect(sent[1]!.requestId).toBe(sent[0]!.requestId);
  });

  it("refuses details the server would refuse, without sending them", async () => {
    await openForm();
    fill({
      [t.companyNameLabel]: " ",
      [messages.companyCodeLabel]: "ab c",
      [t.personNameLabel]: "",
      [messages.usernameLabel]: " ",
      [t.initialPasswordLabel]: "123456789",
    });
    submit();
    expect(
      Object.keys(TYPED)
        .map(errorOf)
        .map((e) => e && e.replace(/^error/, "")),
    ).toEqual([t.required, t.codeInvalid, t.required, t.required, t.passwordTooShort]);
    expect(document.activeElement).toBe(field(t.companyNameLabel));
    expect(field(t.initialPasswordLabel).value).toBe("123456789");
    expect(sent).toEqual([]);
    await expectAccessible();
  });

  it.each([
    [messages.companyCodeLabel, "ab", false],
    [messages.companyCodeLabel, "abc", true],
    [messages.companyCodeLabel, "a".repeat(20), true],
    [messages.companyCodeLabel, "a".repeat(21), false],
    [t.initialPasswordLabel, "1234567890", true],
    // Counted as the server stores it: this ligature is three letters.
    [t.initialPasswordLabel, "1234567\ufb03", true],
  ])("%s %s is accepted: %s", async (label, value, accepted) => {
    await openForm();
    routes[CREATE] = () => err(429, "TOO_MANY_REQUESTS");
    fill({ [label]: value });
    submit();
    await waitFor(() => expect(sent).toHaveLength(accepted ? 1 : 0));
    expect(Boolean(errorOf(label))).toBe(!accepted);
  });

  it.each([
    [
      "the server refuses the details",
      () => err(400, "VALIDATION_ERROR"),
      messages.validationError,
      "",
    ],
    [
      "the server is busy",
      () => err(429, "TOO_MANY_REQUESTS"),
      messages.serverBusy,
      "una clave larga",
    ],
  ])("says so when %s", async (_name, handler, text, kept) => {
    await openForm();
    routes[CREATE] = handler;
    fill();
    submit();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(text);
    expect(document.activeElement).toBe(alert);
    expect(field(t.initialPasswordLabel).value).toBe(kept);
    expect(field(t.companyNameLabel).readOnly).toBe(false);
  });

  it.each([
    ["the connection is lost", down],
    ["the server fails", () => err(500, "CREATION_FAILED")],
  ])("repeats exactly the same request when %s", async (_name, handler) => {
    await openForm();
    routes[CREATE] = handler;
    fill();
    submit();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(t.creationUnknown);
    await expectAccessible();
    // The company may exist with these details, so they cannot be changed before knowing.
    for (const label of Object.keys(TYPED)) expect(field(label).readOnly).toBe(true);
    // Busy says nothing about the first attempt: still unknown.
    routes[CREATE] = () => err(429, "TOO_MANY_REQUESTS");
    fireEvent.click(button(t.retryCreation));
    await screen.findByText(messages.serverBusy);
    expect(field(t.companyNameLabel).readOnly).toBe(true);
    routes[CREATE] = () => json(200, company("Lavadero Belgrano"));
    fireEvent.click(button(t.retryCreation));
    await heading(t.companiesTitle);
    expect(sent).toHaveLength(3);
    expect(sent[1]).toEqual(sent[0]);
    expect(sent[2]).toEqual(sent[0]);
  });

  it("can be changed again once it is known that nothing was created", async () => {
    await openForm();
    routes[CREATE] = down;
    fill();
    submit();
    await screen.findByRole("alert");
    routes[CREATE] = () => err(409, "CODE_TAKEN");
    fireEvent.click(button(t.retryCreation));
    await waitFor(() => expect(errorOf(messages.companyCodeLabel)).toContain(t.codeTaken));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(field(messages.companyCodeLabel).readOnly).toBe(false);
  });

  it.each([t.cancel, t.companiesTitle])("%s goes back without creating", async (name) => {
    await openForm();
    fill();
    fireEvent.click(button(name));
    await heading(t.companiesTitle);
    expect(sent).toEqual([]);
  });

  it("goes to the sign-in when the session has ended", async () => {
    await openForm();
    routes[CREATE] = () => err(401, "UNAUTHENTICATED");
    fill();
    submit();
    await heading(t.signInTitle);
  });
});
