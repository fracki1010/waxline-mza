import { expect, test, type Locator, type Page } from "@playwright/test";
import { E2E, signIn } from "./credentials";

// Each run uses its own names so reruns against the same test database never collide.
const run = crypto.randomUUID().slice(0, 8);

// The control that has the focus, and whether something else is drawn on top of it.
const focused = (page: Page) =>
  page.evaluate(() => {
    const control = document.activeElement!;
    const box = control.getBoundingClientRect();
    const at = (y: number) => {
      const top = document.elementFromPoint(box.left + box.width / 2, y);
      return top !== null && control.contains(top);
    };
    return {
      id: control.getAttribute("data-e2e"),
      visible: at(box.top + 4) && at(box.bottom - 4),
    };
  });

// What every panel screen owes at phone width: no accessibility violation (contrast included),
// nothing wider than the screen, targets of 44 px, and every control reached and seen with the Tab key.
async function checkScreen(page: Page, screen: string) {
  await test.step(`check ${screen}`, async () => {
    await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
    const found = await page.evaluate(async () => {
      // Until the icon font loads, an icon is the word it is written with, and axe reads it as text.
      const icons = await document.fonts.load('24px "Material Symbols Outlined"');
      if (icons.length === 0) throw new Error("The icon font did not load: is there a connection?");
      // Half way through a change of colour the contrast is not the one people read.
      await Promise.allSettled(document.getAnimations().map((animation) => animation.finished));
      // @ts-expect-error axe is injected by the test
      const { violations, incomplete } = await window.axe.run(document, {
        resultTypes: ["violations", "incomplete"],
      });
      const dialog = document.querySelector("dialog[open]");
      const root = dialog ?? document;
      const controls = [...root.querySelectorAll<HTMLElement>("button, input, a[href]")].filter(
        (control) => control.checkVisibility(),
      );
      controls.forEach((control, i) => control.setAttribute("data-e2e", String(i)));
      return {
        // Behind an open dialog there is always something, and axe cannot tell what its text is on.
        axe: [
          ...violations,
          ...incomplete.filter((v: { id: string }) => !dialog || v.id !== "color-contrast"),
        ].map((v: { id: string; nodes: { html: string }[] }) => `${v.id}: ${v.nodes[0]?.html}`),
        width: document.body.scrollWidth,
        cutInDialog: dialog === null ? 0 : dialog.scrollWidth - dialog.clientWidth,
        small: controls
          .filter((control) => {
            const { width, height } = control.getBoundingClientRect();
            return width < 44 || height < 44;
          })
          .map((control) => control.outerHTML),
        controls: controls.map((control) => control.outerHTML),
      };
    });
    expect.soft(found.axe, "axe").toEqual([]);
    // The page never scrolls sideways: index.css cuts what does not fit, so that is what is measured.
    expect.soft(found.cutInDialog, "content cut in the dialog").toBe(0);
    expect.soft(found.width, "content cut at the side").toBe(page.viewportSize()!.width);
    expect.soft(found.small, "targets under 44 px").toEqual([]);

    const pending = new Map(found.controls.map((html, i) => [String(i), html]));
    expect(pending.size).toBeGreaterThan(0);
    const covered: string[] = [];
    // One lap, plus the stops on the browser itself between the last control and the first.
    for (let i = 0; i < found.controls.length + 5 && pending.size > 0; i++) {
      await page.keyboard.press("Tab");
      const { id, visible } = await focused(page);
      if (id === null) continue;
      if (!visible) covered.push(found.controls[Number(id)]!);
      pending.delete(id);
    }
    expect.soft([...pending.values()], "not reached with Tab").toEqual([]);
    expect.soft(covered, "covered while focused").toEqual([]);
  });
}

// Moves with Tab, as someone without a mouse does, and presses the key on the control.
async function press(page: Page, control: Locator, key = "Enter") {
  await expect(control).toBeVisible();
  for (let i = 0; i < 40; i++) {
    if (await control.evaluate((element) => element === document.activeElement)) {
      await page.keyboard.press(key);
      return;
    }
    await page.keyboard.press("Tab");
  }
  throw new Error(`Not reached with Tab: ${control}`);
}

async function type(page: Page, label: string, text: string) {
  const field = page.getByLabel(label, { exact: true });
  await press(page, field, "ControlOrMeta+a");
  await page.keyboard.type(text);
  await expect(field).toHaveValue(text);
}

const heading = (page: Page, name: string) =>
  expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("main").getByRole("button", { name, exact: true });

// The one sign-in, which has no company to pick: the super admin lands on the companies.
async function openPanel(page: Page) {
  await page.goto("/");
  await heading(page, "Ingresar a Waxline");
  await type(page, "Usuario", E2E.adminUsername);
  await type(page, "Contraseña", E2E.password);
  await page.keyboard.press("Enter");
  await heading(page, "Empresas");
  await expect(page).toHaveURL(/\/admin$/);
}

async function createCompany(page: Page, name: string, username: string, person = "Marina Sosa") {
  await press(page, button(page, "Nueva empresa"));
  await heading(page, "Nueva empresa");
  await type(page, "Nombre", name);
  await type(page, "Nombre de la persona", person);
  await type(page, "Usuario", username);
  await type(page, "Contraseña inicial", E2E.password);
  await press(page, button(page, "Crear empresa"));
  await heading(page, "Empresas");
}

test("a company created in the panel starts empty, and suspending it ends its access", async ({
  page,
  browser,
}) => {
  const name = `Lavadero ${run}`;
  const username = `e2e-${run}`;
  await openPanel(page);
  await createCompany(page, name, username);
  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row).toContainText("Activa");
  await expect(row).toContainText("1 cuenta");

  // Its first staff member signs in on another phone and finds none of what the other companies have.
  const phone = await browser.newContext();
  const staff = await phone.newPage();
  await staff.goto("/");
  await signIn(staff, username);
  await expect(staff.getByRole("heading", { name: /Marina Sosa/ })).toBeVisible();
  for (const list of ["products", "services"]) {
    const res = await staff.request.get(`/api/${list}`);
    expect(res.status()).toBe(200);
    expect(await res.json(), list).toMatchObject({ [list]: [] });
  }
  await staff.getByRole("main").getByRole("button", { name: "Productos" }).click();
  await expect(staff.getByText("Todavía no hay productos cargados.")).toBeVisible();
  await staff.getByRole("button", { name: "Inicio", exact: true }).click();

  await press(page, page.getByRole("button", { name: new RegExp(name) }));
  await heading(page, name);
  await press(page, button(page, "Suspender empresa"));
  await press(page, page.getByRole("dialog").getByRole("button", { name: `Suspender ${name}` }));
  await expect(button(page, "Reactivar empresa")).toBeVisible();

  // The next thing they open is refused, and so is signing in again.
  await staff.getByRole("navigation").getByRole("button", { name: "Servicios" }).click();
  await expect(staff.getByRole("heading", { name: "Acceso suspendido" })).toBeVisible();
  expect((await staff.request.get("/api/products")).status()).toBe(403);
  await staff.getByRole("button", { name: "Salir" }).click();
  await staff.getByLabel("Usuario").fill(username);
  await staff.getByLabel("Contraseña", { exact: true }).fill(E2E.password);
  const signInAgain = staff.waitForResponse("**/api/auth/sign-in");
  await staff.getByRole("button", { name: "Ingresar" }).click();
  expect((await signInAgain).status()).toBe(403);
  await expect(staff.getByRole("heading", { name: "Acceso suspendido" })).toBeVisible();
  await phone.close();

  await press(page, page.getByRole("navigation").getByRole("button", { name: "Actividad" }));
  const entries = page.getByRole("listitem").filter({ hasText: `${name} · Por E2E Admin` });
  await expect(entries).toHaveCount(2);
  await expect(entries.first()).toContainText("Suspendió la empresa");
  await expect(entries.last()).toContainText(`Creó la empresa con la cuenta ${username}`);
});

test("the super admin signs in once, at the one form, and signing out returns to it", async ({
  page,
}) => {
  await openPanel(page);
  // Opening the app again with the session alive goes straight to the companies.
  await page.goto("/");
  await heading(page, "Empresas");
  await expect(page).toHaveURL(/\/admin$/);
  await page.getByRole("button", { name: "Salir", exact: true }).click();
  await heading(page, "Ingresar a Waxline");
  await expect(page).toHaveURL(/\/$/);
  // Signed out, the panel address shows the same form and does not bounce back and forth.
  await page.goto("/admin");
  await heading(page, "Ingresar a Waxline");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Empresas" })).toHaveCount(0);
});

test("staff who open the panel address land in their company", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.goto("/admin");
  await expect(page.getByRole("navigation")).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Empresas" })).toHaveCount(0);
});

test("the five panel screens are accessible at phone width and by keyboard", async ({ page }) => {
  // Without spaces to break at, so whatever does not wrap them gets wider than the phone.
  const name = `Accesible${run}${"x".repeat(60)}`;
  const person = `Marina${"x".repeat(60)}`;
  // The panel address has no form of its own: it ends at the one sign-in.
  await page.goto("/admin");
  await heading(page, "Ingresar a Waxline");
  await expect(page).toHaveURL(/\/$/);
  await checkScreen(page, "sign-in");
  await openPanel(page);

  await press(page, button(page, "Nueva empresa"));
  await heading(page, "Nueva empresa");
  await checkScreen(page, "new company");
  await press(page, button(page, "Crear empresa"));
  await expect(page.getByText("Complete este dato.").first()).toBeVisible();
  await checkScreen(page, "new company with errors");
  await press(page, button(page, "Cancelar"));
  await createCompany(page, name, `a11y-${run}`, person);

  const company = page.getByRole("button", { name: new RegExp(name) });
  await expect(company).toBeVisible();
  await checkScreen(page, "companies");
  await press(page, company);
  await heading(page, name);
  await expect(button(page, `Deshabilitar a ${person}`)).toBeVisible();
  await checkScreen(page, "company");

  const dialog = page.getByRole("dialog");
  await press(page, button(page, `Cambiar contraseña de ${person}`));
  await expect(dialog).toBeVisible();
  await checkScreen(page, "password dialog");
  await type(page, "Contraseña nueva", E2E.password);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText(`Se cambió la contraseña de ${person}.`);
  await checkScreen(page, "company after a change");

  await press(page, button(page, `Deshabilitar a ${person}`));
  await expect(dialog).toBeVisible();
  await checkScreen(page, "disable dialog");
  await press(page, dialog.getByRole("button", { name: "Deshabilitar cuenta" }));
  await expect(button(page, `Habilitar a ${person}`)).toBeVisible();
  await press(page, button(page, "Suspender empresa"));
  await expect(dialog).toBeVisible();
  await checkScreen(page, "suspend dialog");
  await press(page, dialog.getByRole("button", { name: `Suspender ${name}` }));
  await expect(button(page, "Reactivar empresa")).toBeVisible();
  await checkScreen(page, "suspended company with a disabled account");

  await press(page, page.getByRole("navigation").getByRole("button", { name: "Actividad" }));
  await heading(page, "Actividad");
  await expect(page.getByRole("listitem").filter({ hasText: name }).first()).toBeVisible();
  await checkScreen(page, "activity");
});
