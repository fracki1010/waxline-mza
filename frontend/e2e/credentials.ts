import { expect, type Page } from "@playwright/test";

// Local E2E test accounts, created by e2e/seed.mjs in the test databases. Never real users.
// Usernames are unique across companies: the first belongs to the first company, the second to the other.
export const E2E = {
  username: "e2e-staff",
  otherUsername: "e2e-staff-dos",
  adminUsername: "e2e-admin",
  password: "e2e-password-123",
};

// Signs in from the sign-in form that is already on screen.
export async function signIn(page: Page, username = E2E.username) {
  await page.getByLabel("Usuario").fill(username);
  await page.getByLabel("Contraseña", { exact: true }).fill(E2E.password);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("navigation")).toBeVisible();
}
