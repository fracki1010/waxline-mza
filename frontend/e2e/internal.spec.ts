import { expect, test } from "@playwright/test";
import { E2E } from "./credentials";

// Each run uses unique names so reruns against the same test database never collide.
const run = Date.now().toString(36);
const customer = `Cliente ${run}`;
const vehicleType = `Tipo ${run}`;

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Usuario").fill(E2E.username);
  await page.getByLabel("Contraseña", { exact: true }).fill(E2E.password);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("navigation")).toBeVisible();
});

test("customers: add a customer, open it and add a vehicle", async ({ page }) => {
  await page
    .getByRole("main")
    .getByRole("button", { name: /Clientes/ })
    .click();
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  const form = page.getByRole("form", { name: "Agregar cliente" });
  await form.getByRole("textbox", { name: "Cliente", exact: true }).fill(customer);
  await form.getByRole("textbox", { name: "Teléfono", exact: true }).fill("1155550999");
  await form.getByRole("button", { name: "Agregar cliente" }).click();

  await page.getByRole("button", { name: new RegExp(customer) }).click();
  await expect(page.getByRole("heading", { name: customer })).toBeVisible();

  await page.getByRole("button", { name: "Agregar vehículo" }).first().click();
  const vehicle = page.getByRole("form", { name: "Agregar vehículo" });
  await vehicle.getByRole("textbox", { name: "Patente", exact: true }).fill("QA123AB");
  await vehicle.getByRole("textbox", { name: "Modelo", exact: true }).fill("Gol");
  await vehicle.getByRole("button", { name: "Agregar vehículo" }).click();
  await expect(page.getByText("QA123AB")).toBeVisible();
});

test("vehicle types: add a type with its weight", async ({ page }) => {
  await page
    .getByRole("main")
    .getByRole("button", { name: /Tipos de vehículo/ })
    .click();
  const form = page.getByRole("form", { name: "Agregar tipo" });
  await form.getByRole("textbox", { name: "Nombre del tipo", exact: true }).fill(vehicleType);
  await form.getByRole("spinbutton", { name: "Peso relativo", exact: true }).fill("1.5");
  await form.getByRole("button", { name: "Agregar tipo" }).click();
  await expect(page.getByText(vehicleType, { exact: false }).first()).toBeVisible();
});

test("projection: shows the unprojected appointment note", async ({ page }) => {
  await page
    .getByRole("main")
    .getByRole("button", { name: /Productos/ })
    .click();
  await page.getByRole("button", { name: "Ver proyección" }).click();
  await expect(page.getByRole("region", { name: "Proyección de stock" })).toBeVisible();
  await expect(page.getByText("turno no se pudo calcular", { exact: false })).toBeVisible();
});

test("sign out: returns to the sign-in form", async ({ page }) => {
  await page.getByRole("banner").getByRole("button", { name: "Configuración" }).click();
  await page.getByRole("button", { name: "Salir" }).click();
  await expect(page.getByRole("button", { name: "Ingresar" })).toBeVisible();
});
