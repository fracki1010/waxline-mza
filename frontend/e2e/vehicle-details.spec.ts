import { Buffer } from "node:buffer";
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./credentials";

// Needs the API started with the photo stand-in (see playwright.config.ts).
const run = Date.now().toString(36);
const customer = `Carlos ${run}`;
const plate = `VD${run.slice(-4).toUpperCase()}`;

async function audit(page: Page, label: string) {
  await page.addScriptTag({ path: "node_modules/axe-core/axe.min.js" });
  const found = await page.evaluate(async () => {
    // @ts-expect-error axe is injected by the test
    const result = await window.axe.run(document, { resultTypes: ["violations", "incomplete"] });
    return [...result.violations, ...result.incomplete].map(
      (v: { id: string; impact: string | null; nodes: { html: string }[] }) => ({
        id: v.id,
        impact: v.impact,
        html: v.nodes.slice(0, 3).map((n) => n.html),
      }),
    );
  });
  console.log(label, JSON.stringify(found, null, 2));
  return found;
}

// A drawer is measured once it has arrived, so its slide does not move the colours.
async function settled(page: Page) {
  await expect
    .poll(() => page.getByRole("dialog").evaluate((d) => d.getAnimations().length))
    .toBe(0);
}

// A real JPEG made by the browser: a gradient with shapes, 2400x1200, tagged as turned a quarter
// (EXIF orientation 6), so the phone must turn it to 1200x2400 and then fit it in 1600.
async function turnedJpeg(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 2400;
    canvas.height = 1200;
    const context = canvas.getContext("2d")!;
    const gradient = context.createLinearGradient(0, 0, 2400, 1200);
    gradient.addColorStop(0, "#b8c7d6");
    gradient.addColorStop(1, "#6d8298");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 2400, 1200);
    for (let i = 0; i < 300; i++) {
      context.fillStyle = `hsl(${(i * 37) % 360} 60% 50%)`;
      context.beginPath();
      context.arc((i * 197) % 2400, (i * 89) % 1200, 20 + (i % 60), 0, 7);
      context.fill();
    }
    const blob = await new Promise<Blob>((done) =>
      canvas.toBlob((b) => done(b!), "image/jpeg", 0.95),
    );
    let text = "";
    for (const byte of new Uint8Array(await blob.arrayBuffer())) text += String.fromCharCode(byte);
    return btoa(text);
  });
  const jpeg = Buffer.from(base64, "base64");
  // APP1 "Exif" with one tag: Orientation (0x0112) = 6, big endian.
  const exif = Buffer.from(
    "ffe10022" +
      "457869660000" +
      "4d4d002a00000008" +
      "0001" +
      "011200030000000100060000" +
      "00000000",
    "hex",
  );
  return Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]);
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await signIn(page);
});

test("vehicle with a name and a photo: load it, see it, enlarge it, edit it and delete the photo", async ({
  page,
}) => {
  await page.getByRole("main").getByRole("button", { name: "Clientes" }).click();
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  const newCustomer = page.getByRole("form", { name: "Agregar cliente" });
  await newCustomer.getByLabel("Cliente", { exact: true }).fill(customer);
  await newCustomer.getByLabel("Teléfono").fill("261 555 0102");
  await newCustomer.getByRole("button", { name: "Agregar cliente" }).click();
  await page.getByRole("button", { name: `Ver cliente: ${customer}` }).click();

  // Load the vehicle with a photo.
  await page.getByRole("button", { name: "Agregar vehículo", exact: true }).click();
  const form = page.getByRole("form", { name: "Agregar vehículo" });
  await form.getByLabel("Patente").fill(plate);
  await form.getByLabel("Auto", { exact: true }).fill("Fiat Cronos");
  await form.getByLabel("Modelo (opcional)").fill("2022");
  await form.getByLabel("Descripción (opcional)").fill("Rayón en la puerta trasera derecha.");
  await form.getByLabel(/Agregar fotos/).setInputFiles({
    name: "cronos.jpg",
    mimeType: "image/jpeg",
    buffer: await turnedJpeg(page),
  });
  await expect(form.getByText("1 de 6")).toBeVisible();
  await settled(page);
  expect(await audit(page, "add form")).toEqual([]);

  await form.getByRole("button", { name: "Agregar vehículo" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();

  // The customer's page shows the three texts and the photo, turned and fitted in 1600 px.
  const card = page.getByRole("listitem").filter({ hasText: plate });
  await expect(card).toContainText("Fiat Cronos");
  await expect(card).toContainText("Modelo 2022");
  await expect(card).toContainText("Rayón en la puerta trasera derecha.");
  const photo = card.getByRole("img", { name: `Foto 1 de 1 de Fiat Cronos (${plate})` });
  await expect(photo).toHaveAttribute("loading", "lazy");
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
    .toBe(true);
  expect(
    await photo.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]),
  ).toEqual([800, 1600]);
  const src = (await photo.getAttribute("src"))!;
  const served = await page.request.get(src);
  expect(served.status()).toBe(200);
  expect(served.headers()["content-type"]).toBe("image/jpeg");
  expect(served.headers()["cache-control"]).toContain("no-store");

  // Enlarge it.
  await photo.click();
  const big = page.getByRole("dialog", { name: `Foto 1 de 1 de Fiat Cronos (${plate})` });
  await expect(big.getByRole("img")).toBeVisible();
  await settled(page);
  expect(await audit(page, "enlarged photo")).toEqual([]);
  await big.getByRole("button", { name: "Cerrar" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(card.getByRole("button", { name: /^Foto 1 de 1/ })).toBeFocused();

  // Edit the texts.
  await card.getByRole("button", { name: `Editar vehículo ${plate}` }).click();
  const edit = page.getByRole("form", { name: "Editar vehículo" });
  await expect(edit.getByLabel("Auto", { exact: true })).toHaveValue("Fiat Cronos");
  await expect(edit.getByText(plate)).toBeVisible();
  await settled(page);
  expect(await audit(page, "edit drawer")).toEqual([]);
  await edit.getByLabel("Auto", { exact: true }).fill("Fiat Cronos Sporting");
  await edit.getByLabel("Descripción (opcional)").fill("Sin rayones. No usar cera en el techo.");
  await edit.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(card).toContainText("Fiat Cronos Sporting");
  await expect(card).toContainText("No usar cera en el techo.");

  // Delete the photo, after confirming.
  await card.getByRole("button", { name: `Editar vehículo ${plate}` }).click();
  const again = page.getByRole("form", { name: "Editar vehículo" });
  page.once("dialog", (dialog) => void dialog.dismiss());
  await again.getByRole("button", { name: "Borrar foto 1" }).click();
  await expect(again.getByText("1 de 6")).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await again.getByRole("button", { name: "Borrar foto 1" }).click();
  await expect(again.getByText("0 de 6")).toBeVisible();
  await expect(again.getByRole("button", { name: "Borrar foto 1" })).toHaveCount(0);
  expect((await page.request.get(src)).status()).toBe(404);
  await again.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(card.getByRole("img")).toHaveCount(0);
});

// AC19: nothing spills sideways, in the page or inside a drawer.
async function expectNoOverflow(page: Page, where: string) {
  const over = await page.evaluate(() => {
    const wide = (e: Element | null) => (e ? e.scrollWidth - e.clientWidth : 0);
    const dialog = document.querySelector("dialog[open]");
    return {
      page: wide(document.documentElement),
      dialog: wide(dialog),
      body: wide(dialog?.querySelector(".drawer-body") ?? null),
      // The group of fields hides what sticks out, so the page would not show it.
      fields: wide(dialog?.querySelector(".sheet-fields") ?? null),
    };
  });
  expect(over, where).toEqual({ page: 0, dialog: 0, body: 0, fields: 0 });
}

// What the focused element is called, as a person using the keyboard would hear it.
const focusedName = (page: Page) =>
  page.evaluate(() => {
    const e = document.activeElement as HTMLInputElement | null;
    return (
      e?.getAttribute("aria-label") ??
      e?.labels?.[0]?.textContent ??
      e?.textContent ??
      ""
    ).trim();
  });

test.describe("at 320 px", () => {
  test.use({ viewport: { width: 320, height: 700 } });

  test("nothing overflows and the keyboard alone reaches everything", async ({ page }) => {
    const name = `Ana ${run}`;
    const made = await page.request.post("/api/customers", {
      data: { name, phone: "261 555 0103" },
    });
    expect(made.ok()).toBe(true);
    await page.getByRole("main").getByRole("button", { name: "Clientes" }).click();
    await page.getByRole("button", { name: `Ver cliente: ${name}` }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
    await expectNoOverflow(page, "customer's page, no vehicles");

    // The longest name the form takes, so a long word has the chance to push the layout.
    const long = "Volkswagen Amarok V6 Extreme doble cabina automática 4x4";
    await page.getByRole("button", { name: "Agregar vehículo", exact: true }).click();
    const form = page.getByRole("form", { name: "Agregar vehículo" });
    await form.getByLabel("Patente").fill(`KB${run.slice(-4).toUpperCase()}`);
    await form.getByLabel("Auto", { exact: true }).fill(long);
    await form
      .getByLabel("Descripción (opcional)")
      .fill("Rayón en la puerta trasera derecha. ".repeat(6));
    await form.getByLabel(/Agregar fotos/).setInputFiles({
      name: "a.jpg",
      mimeType: "image/jpeg",
      buffer: await turnedJpeg(page),
    });
    await expect(form.getByText("1 de 6")).toBeVisible();
    await settled(page);
    await expectNoOverflow(page, "add form");
    await form.getByRole("button", { name: "Agregar vehículo" }).click();
    await expect(page.getByRole("dialog")).toBeHidden();

    const card = page.getByRole("listitem").filter({ hasText: long });
    const photo = card.getByRole("button", { name: /^Foto 1 de 1/ });
    await expect(card.getByRole("img")).toBeVisible();
    await expectNoOverflow(page, "customer's page with a vehicle");

    // Keyboard only: Enter opens "Editar vehículo", Tab reaches the name, the photo controls and save.
    const editButton = card.getByRole("button", { name: /^Editar vehículo/ });
    await editButton.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("form", { name: "Editar vehículo" })).toBeVisible();
    await settled(page);
    await expectNoOverflow(page, "edit drawer");
    const reached: string[] = [];
    for (let i = 0; i < 20 && !reached.at(-1)?.includes("Guardar cambios"); i++) {
      await page.keyboard.press("Tab");
      reached.push(await focusedName(page));
    }
    expect(reached).toEqual(
      expect.arrayContaining([
        "Auto",
        "Borrar foto 1",
        expect.stringContaining("Agregar fotos"),
        "Guardar cambios",
      ]),
    );
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(editButton).toBeFocused();

    // Back to the photo, open it with Enter, close it with Escape: the focus returns to the photo.
    await page.keyboard.press("Shift+Tab");
    await expect(photo).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: /^Foto 1 de 1/ })).toBeVisible();
    await settled(page);
    await expectNoOverflow(page, "enlarged photo");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await expect(photo).toBeFocused();
  });
});
