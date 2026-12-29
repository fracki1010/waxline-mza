import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./credentials";

// Each run uses its own names so reruns against the same test database never collide.
const run = Date.now().toString(36);
const product = `Cera ${run}`;
const customer = `Marta ${run}`;

async function audit(page: Page) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
  return page.evaluate(async () => {
    // @ts-expect-error axe is injected by the test
    const result = await window.axe.run(document, { resultTypes: ["violations"] });
    return result.violations
      .filter((v: { impact: string | null }) => v.impact === "critical" || v.impact === "serious")
      .map((v: { id: string; nodes: { html: string }[] }) => ({
        id: v.id,
        html: v.nodes.slice(0, 3).map((n) => n.html),
      }));
  });
}

async function openFromHome(page: Page, button: string, heading: string) {
  await page.getByRole("main").getByRole("button", { name: button }).click();
  await expect(page.getByRole("heading", { name: heading })).toBeVisible();
}

async function backHome(page: Page) {
  await page.getByRole("button", { name: "Inicio", exact: true }).click();
  await expect(page.getByRole("navigation")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await signIn(page);
});

test("products: add with stock", async ({ page }) => {
  await openFromHome(page, "Productos", "Productos");
  await page.getByRole("button", { name: "Nuevo producto" }).click();
  const add = page.getByRole("form", { name: "Agregar producto" });
  await add.getByLabel("Nombre del producto").fill(product);
  await add.getByLabel("Unidad", { exact: true }).fill("lata");
  await add.getByLabel("Precio (pesos)").fill("1500");
  await add.getByLabel("Cantidad en stock").fill("2");
  await add.getByRole("button", { name: "Agregar producto" }).click();

  const row = page.getByRole("listitem").filter({ hasText: product });
  await expect(row).toContainText("2 lata");

  expect(await audit(page)).toEqual([]);
});

test("customers: add a customer and a vehicle", async ({ page }) => {
  await openFromHome(page, "Clientes", "Clientes");
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  const add = page.getByRole("form", { name: "Agregar cliente" });
  await add.getByLabel("Cliente", { exact: true }).fill(customer);
  await add.getByLabel("Teléfono").fill("+54 11 5555-0101");
  await add.getByRole("button", { name: "Agregar cliente" }).click();

  const row = page.getByRole("listitem").filter({ hasText: customer });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: `Ver cliente: ${customer}` }).click();
  await page.getByRole("button", { name: "Agregar vehículo", exact: true }).click();
  const vehicleForm = page.getByRole("form", { name: "Agregar vehículo" });
  await vehicleForm.getByLabel("Patente").fill("MZ123AB");
  await vehicleForm.getByLabel("Modelo").fill("Gol");
  await vehicleForm.getByRole("button", { name: "Agregar vehículo" }).click();
  await expect(page.getByText("MZ123AB")).toBeVisible();

  expect(await audit(page)).toEqual([]);
});

test("sales: refused without stock, recorded with stock, then cancelled restores it", async ({
  page,
}) => {
  // Depends on the two tests above having created the product and the customer.
  await openFromHome(page, "Ventas", "Ventas");
  await page.getByRole("button", { name: "Nueva venta" }).click();
  const form = page.getByRole("form", { name: "Nueva venta" });
  await expect(form.getByRole("option", { name: customer })).toBeAttached();
  await form.getByLabel("Cliente", { exact: true }).selectOption({ label: customer });
  const vehicle = await form.getByRole("option", { name: /MZ123AB/ }).getAttribute("value");
  await form.getByLabel("Vehículo").selectOption(vehicle ?? "");
  await form.getByLabel("Tipo").selectOption("product");
  const option = form.getByRole("option", { name: new RegExp(product) });
  await expect(option).toBeAttached();
  const item = await option.getAttribute("value");
  await form.getByLabel("Elemento").selectOption(item ?? "");
  await form.getByLabel("Cantidad", { exact: true }).fill("3");

  // The payment is required: without it the sale is not sent and the first group takes the focus.
  await form.getByRole("button", { name: "Registrar venta" }).click();
  await expect(page.getByRole("alert")).toContainText("Elegí cómo se pagó la venta.");
  await expect(form.getByRole("radio", { name: "Efectivo" })).toBeFocused();
  await form.getByText("Transferencia", { exact: true }).click();
  await form.getByRole("button", { name: "Registrar venta" }).click();
  await expect(page.getByRole("alert")).toContainText("Elegí dónde se recibió la transferencia.");
  await expect(form.getByRole("radio", { name: "Mercado Pago" })).toBeFocused();
  expect(await audit(page)).toEqual([]);

  await form.getByText("Mercado Pago", { exact: true }).click();
  await form.getByRole("button", { name: "Registrar venta" }).click();
  await expect(page.getByRole("alert")).toContainText("No hay stock suficiente");

  await form.getByLabel("Cantidad", { exact: true }).fill("2");
  await form.getByRole("button", { name: "Registrar venta" }).click();
  await expect(page.getByRole("form", { name: "Nueva venta" })).toHaveCount(0);
  const sale = page.getByRole("listitem").filter({ hasText: customer });
  await expect(sale).toContainText(product);
  await expect(sale).toContainText("Transferencia · Mercado Pago");
  await expect(sale.getByRole("button", { name: /Anular venta/ })).toHaveCount(0);

  expect(await audit(page)).toEqual([]);

  // The card opens the detail, and cancelling happens there.
  await sale.getByRole("button").click();
  await expect(page.getByRole("heading", { name: "Detalle de la venta" })).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByText("MZ123AB · Gol")).toBeVisible();
  await expect(page.getByText("Transferencia · Mercado Pago")).toBeVisible();
  expect(await audit(page)).toEqual([]);

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Anular venta" }).click();
  await expect(page.getByText("Anulada")).toBeVisible();
  await expect(page.getByRole("button", { name: "Anular venta" })).toHaveCount(0);

  await page.getByRole("button", { name: "Volver a ventas" }).click();
  await expect(sale).toContainText("Anulada");
  await expect(sale.getByRole("button")).toBeFocused();

  await backHome(page);
  await openFromHome(page, "Productos", "Productos");
  await expect(page.getByRole("listitem").filter({ hasText: product })).toContainText("2 lata");
});
