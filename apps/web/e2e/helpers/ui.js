import { expect } from '@playwright/test';

// Logs in through the real login form.
export async function login(page, email, password) {
  await page.goto('/login');
  await page.getByPlaceholder('you@example.com').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

export async function expectLoggedOut(page) {
  await expect(page).toHaveURL(/\/login$/);
}
