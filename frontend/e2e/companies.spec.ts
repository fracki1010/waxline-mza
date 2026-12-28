import { expect, test, type Page } from "@playwright/test";
import { E2E, signIn } from "./credentials";

// Each run uses its own names so reruns against the same test database never collide.
const run = crypto.randomUUID().slice(0, 8);
const ofUno = `De Uno ${run}`;
const ofDos = `De Dos ${run}`;

// Read straight from IndexedDB, so it sees what is on the phone whoever is signed in.
async function queuedNames(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("waxline-outbox");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const req = db.transaction("outbox", "readonly").objectStore("outbox").get("entries");
          req.onsuccess = () => {
            db.close();
            resolve((req.result ?? []).map((e: { body: { name: string } }) => e.body.name));
          };
          req.onerror = () => reject(req.error);
        };
      }),
  );
}

// How many customers with that name the signed-in company has on the server.
async function saved(page: Page, name: string): Promise<number> {
  const res = await page.request.get(`/api/customers?q=${encodeURIComponent(name)}`);
  expect(res.status()).toBe(200);
  const { customers } = (await res.json()) as { customers: { name: string }[] };
  return customers.filter((c) => c.name === name).length;
}

const CREATE = "**/api/customers";

// Only the create fails to reach the server, so the change is queued and the rest keeps working.
async function queueCustomer(page: Page, name: string) {
  await page.route(CREATE, (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await page.getByRole("main").getByRole("button", { name: "Clientes" }).click();
  await expect(page.getByRole("heading", { name: "Clientes" })).toBeVisible();
  await page.getByRole("button", { name: "Nuevo cliente" }).click();
  const form = page.getByRole("form", { name: "Agregar cliente" });
  await form.getByLabel("Cliente", { exact: true }).fill(name);
  await form.getByLabel("Teléfono").fill("1177770000");
  await form.getByRole("button", { name: "Agregar cliente" }).click();
  await expect.poll(() => queuedNames(page)).toContain(name);
  await page.getByRole("button", { name: "Inicio", exact: true }).click();
}

async function openProducts(page: Page) {
  await page.getByRole("main").getByRole("button", { name: "Productos" }).click();
  await expect(page.getByRole("heading", { name: "Productos" })).toBeVisible();
}

async function signOut(page: Page) {
  await page.getByRole("main").getByRole("button", { name: "Salir" }).click();
  await expect(page.getByLabel("Usuario")).toBeVisible();
}

test("a change queued offline by one company never reaches the other on the same phone", async ({
  page,
}) => {
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "POST" && r.url().endsWith("/api/customers")) sent.push(r.postData() ?? "");
  });

  await page.goto("/");
  await signIn(page);
  await openProducts(page);
  await expect(page.getByText("Shampoo")).toBeVisible();
  await page.getByRole("button", { name: "Inicio", exact: true }).click();
  await queueCustomer(page, ofUno);
  await expect(page.getByRole("button", { name: "Pendientes (1)", exact: true })).toBeVisible();
  await signOut(page);
  // From here on the link works: a wrong send would reach the server.
  sent.length = 0;
  await page.unroute(CREATE);

  // The phone remembers the last company; the other one is typed over it. No reload here: it would
  // empty the memory and hide data of Uno left in it.
  await expect(page.getByLabel("Código de empresa")).toHaveValue(E2E.companyCode);
  await signIn(page, E2E.otherCompanyCode);
  await expect(page.getByRole("heading", { name: /E2E Dos/ })).toBeVisible();

  // Until the server answers, only saved data could be on screen, and Uno's must not be.
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/products", async (route) => {
    await held;
    await route.continue();
  });
  const asked = page.waitForRequest("**/api/products");
  await openProducts(page);
  await asked;
  await expect(page.getByText("Shampoo")).toHaveCount(0);
  answer();
  await expect(page.getByText("Cera de Dos")).toBeVisible();
  await expect(page.getByText("Shampoo")).toHaveCount(0);
  await page.getByRole("button", { name: "Inicio", exact: true }).click();

  // Dos sees its own pending change and not Uno's.
  await queueCustomer(page, ofDos);
  await page.getByRole("button", { name: "Pendientes (1)", exact: true }).click();
  await expect(page.getByText(`Cliente: ${ofDos}`)).toBeVisible();
  await expect(page.getByText(ofUno)).toHaveCount(0);

  // Dos's change is sent: the queue did run, and Uno's stayed on the phone.
  await page.unroute(CREATE);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => queuedNames(page)).toEqual([ofUno]);
  expect(await saved(page, ofDos)).toBe(1);
  expect(await saved(page, ofUno)).toBe(0);
  expect(sent.some((body) => body.includes(ofUno))).toBe(false);
  await page.getByRole("button", { name: "Inicio", exact: true }).click();
  await signOut(page);

  // The code survives reopening the app. Back in Uno, the change is sent there, once.
  await page.reload();
  await expect(page.getByLabel("Código de empresa")).toHaveValue(E2E.otherCompanyCode);
  await signIn(page);
  await expect.poll(() => queuedNames(page)).toEqual([]);
  expect(await saved(page, ofUno)).toBe(1);
  expect(await saved(page, ofDos)).toBe(0);
});
