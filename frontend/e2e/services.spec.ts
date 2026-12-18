import { expect, test } from "@playwright/test";
import { E2E } from "./credentials";

// Each run uses its own service name so reruns against the same test database never collide.
const run = Date.now().toString(36);
const service = `Servicio ${run}`;

async function openFromHome(
  page: import("@playwright/test").Page,
  button: string,
  heading: string,
) {
  await page.getByRole("main").getByRole("button", { name: button }).click();
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Usuario").fill(E2E.username);
  await page.getByLabel("Contraseña", { exact: true }).fill(E2E.password);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("navigation")).toBeVisible();
});

test("services: add a new service, then see it in the list and its detail", async ({ page }) => {
  await openFromHome(page, "Servicios", "Servicios");

  await page.getByRole("button", { name: "Nuevo servicio" }).click();
  const drawer = page.getByRole("dialog", { name: "Nuevo servicio" });
  await drawer.getByLabel("Nombre del servicio").fill(service);
  await drawer.getByRole("combobox", { name: "Categoría" }).selectOption("lavados");
  await drawer.getByLabel("Duración (minutos)").fill("45");
  await drawer.getByLabel("Precio (pesos)").fill("3500");
  await drawer.getByRole("button", { name: "Agregar servicio" }).click();
  await expect(drawer).toBeHidden();

  const card = page.getByRole("button", { name: new RegExp(service) });
  await expect(card).toBeVisible();
  await expect(card).toContainText("$3.500");

  await card.click();
  await expect(page.getByRole("heading", { name: service })).toBeVisible();
  await expect(page.getByText("Lavados", { exact: true })).toBeVisible();
  await expect(page.getByText("$3.500", { exact: true })).toBeVisible();
});
