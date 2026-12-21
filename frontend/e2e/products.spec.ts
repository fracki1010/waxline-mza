import { expect, test } from "@playwright/test";
import { E2E } from "./credentials";

// Each run uses its own product name so reruns against the same test database never collide.
const run = Date.now().toString(36);
const product = `Pulidor ${run}`;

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

test("products: add with unit cost and yield, then see the cost in the list", async ({ page }) => {
  await openFromHome(page, "Productos", "Productos");
  await page.getByRole("button", { name: "Nuevo producto" }).click();
  const add = page.getByRole("form", { name: "Agregar producto" });
  await add.getByLabel("Nombre del producto").fill(product);
  await add.getByLabel("Unidad", { exact: true }).fill("botella");
  await add.getByLabel("Precio (pesos)").fill("2500");
  await add.getByLabel("Cantidad en stock").fill("4");
  await add.getByLabel("Costo unitario (pesos)").fill("800");
  await add.getByLabel("Autos que rinde una unidad").fill("10");
  await add.getByRole("button", { name: "Agregar producto" }).click();

  const row = page.getByRole("listitem").filter({ hasText: product });
  await expect(row).toContainText("4.000 botella");
  await expect(row).toContainText("costo $800");
});

test("products: a negative price is stopped by the form and nothing is saved", async ({ page }) => {
  const negative = `${product} neg`;
  await openFromHome(page, "Productos", "Productos");
  await page.getByRole("button", { name: "Nuevo producto" }).click();
  const add = page.getByRole("form", { name: "Agregar producto" });
  await add.getByLabel("Nombre del producto").fill(negative);
  await add.getByLabel("Unidad", { exact: true }).fill("botella");
  await add.getByLabel("Precio (pesos)").fill("-5");
  await add.getByLabel("Cantidad en stock").fill("1");
  await add.getByRole("button", { name: "Agregar producto" }).click();

  // The browser's own constraint (min 0) keeps the form open; the list never receives the item.
  await expect(add).toBeVisible();
  await expect(add.getByLabel("Precio (pesos)")).toHaveJSProperty("validity.valid", false);
  await expect(page.getByRole("listitem").filter({ hasText: negative })).toHaveCount(0);
});
