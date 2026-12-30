import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./credentials";

// What jsdom cannot show: the modal, the scroll, the motion and the touch of the drawers.
async function openSale(page: Page) {
  await page.goto("/");
  await signIn(page);
  await page.getByRole("main").getByRole("button", { name: "Ventas" }).click();
  await page.getByRole("button", { name: "Nueva venta" }).click();
  const drawer = page.getByRole("dialog", { name: "Nueva venta" });
  await expect(drawer.getByRole("heading", { name: "Nueva venta" })).toBeFocused();
  await expect.poll(() => drawer.evaluate((d) => d.getAnimations().length)).toBe(0);
  return drawer;
}

test("the title and the action stay in view, down to a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const drawer = await openSale(page);
  await drawer.getByText("Transferencia").click();
  await drawer.getByRole("radio", { name: "Otra" }).focus();
  await expect(drawer.getByRole("heading", { name: "Nueva venta" })).toBeInViewport({ ratio: 1 });
  await expect(drawer.getByRole("button", { name: "Registrar venta" })).toBeInViewport({
    ratio: 1,
  });
  expect(await drawer.evaluate((d) => d.scrollTop)).toBe(0);
  expect(await drawer.locator(".drawer-body").evaluate((b) => b.scrollWidth - b.clientWidth)).toBe(
    0,
  );
});

test("the keyboard stays inside and Escape gives the focus back", async ({ page }) => {
  const drawer = await openSale(page);
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    // Between the last and the first control the browser itself holds the focus: body, never the page.
    expect(
      await page.evaluate(
        () =>
          document.activeElement === document.body ||
          document.activeElement?.closest("dialog") !== null,
      ),
    ).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(page.getByRole("button", { name: "Nueva venta" })).toBeFocused();
});

test("a tap outside closes it only while nothing was filled in", async ({ page }) => {
  const drawer = await openSale(page);
  await page.touchscreen.tap(100, 20);
  await expect(drawer).toBeHidden();
  await page.getByRole("button", { name: "Nueva venta" }).click();
  await drawer.getByRole("searchbox").fill("AB1");
  await page.touchscreen.tap(100, 20);
  await page.waitForTimeout(500);
  await expect(drawer.getByRole("searchbox")).toHaveValue("AB1");
});

test("it can be dragged down by its header", async ({ page }) => {
  const drawer = await openSale(page);
  const top = (await drawer.boundingBox())!.y;
  const touch = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) =>
    touch.send("Input.dispatchTouchEvent", { type, touchPoints: y ? [{ x: 120, y }] : [] });
  await send("touchStart", top + 30);
  await send("touchMove", top + 80);
  await send("touchMove", top + 330);
  await expect.poll(async () => Math.round((await drawer.boundingBox())!.y - top)).toBe(300);
  await send("touchEnd");
  await expect(drawer).toBeHidden();
});

test("what is missing is not hidden behind the error", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await page.goto("/");
  await signIn(page);
  await page.getByRole("main").getByRole("button", { name: "Clientes" }).click();
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  const customer = page.getByRole("form", { name: "Agregar cliente" });
  await customer.getByLabel("Cliente", { exact: true }).fill("Cliente de prueba");
  await customer.getByLabel("Teléfono").fill("261 555 0199");
  await customer.getByRole("button", { name: "Agregar cliente" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "Ver cliente: Cliente de prueba" }).first().click();
  await page.getByRole("button", { name: "Agregar vehículo", exact: true }).click();
  const vehicle = page.getByRole("form", { name: "Agregar vehículo" });
  await vehicle.getByLabel("Patente").fill("PRU199");
  await vehicle.getByLabel("Auto", { exact: true }).fill("Gol");
  await vehicle.getByRole("button", { name: "Agregar vehículo" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("button", { name: "Inicio", exact: true }).click();
  await page.getByRole("main").getByRole("button", { name: "Ventas" }).click();
  await page.getByRole("button", { name: "Nueva venta" }).click();
  const drawer = page.getByRole("dialog", { name: "Nueva venta" });
  await drawer.getByRole("searchbox").fill("pru199");
  await drawer
    .getByRole("button", { name: /PRU199/ })
    .first()
    .click();
  await drawer.getByText("Productos", { exact: true }).click(); // the seed has no priced service
  await drawer
    .getByRole("button", { name: /^Agregar: / })
    .first()
    .click();
  await drawer.getByRole("button", { name: "Registrar venta" }).click();
  await expect(drawer.getByRole("alert")).toBeVisible();
  const foot = (await drawer.locator(".drawer-foot").boundingBox())!.y;
  const tile = (await drawer.getByText("Efectivo").locator("..").boundingBox())!;
  expect(tile.y + tile.height).toBeLessThanOrEqual(foot);
});
