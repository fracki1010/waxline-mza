import { expect, type Page } from "@playwright/test";

// Local E2E test accounts, created by e2e/seed.mjs in the test databases. Never real users.
// The same username and password exist in both companies, so only the code tells them apart.
export const E2E = {
  companyCode: "e2e-uno",
  otherCompanyCode: "e2e-dos",
  username: "e2e-staff",
  adminUsername: "e2e-admin",
  password: "e2e-password-123",
};

// Signs in from the sign-in form that is already on screen.
export async function signIn(page: Page, companyCode = E2E.companyCode) {
  await page.getByLabel("Código de empresa").fill(companyCode);
  await page.getByLabel("Usuario").fill(E2E.username);
  await page.getByLabel("Contraseña", { exact: true }).fill(E2E.password);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("navigation")).toBeVisible();
}
