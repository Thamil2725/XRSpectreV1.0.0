import { test, expect } from '@playwright/test';
import { getState, api } from './helpers/api.js';
import { login } from './helpers/ui.js';

test.describe('Authentication & routing', () => {
  test('anonymous visitor is redirected to the login page', async ({ page }) => {
    await page.goto('/admin/tests');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'XRSpectre' })).toBeVisible();
    await expect(page.getByPlaceholder('you@example.com')).toBeVisible();
  });

  test('invalid credentials show an error', async ({ page }) => {
    const state = getState();
    await login(page, state.uiAdminEmail, 'definitely-not-the-password');
    await expect(page.locator('.auth__error')).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });

  test('admin login opens the admin dashboard', async ({ page }) => {
    const state = getState();
    await login(page, state.uiAdminEmail, state.password);
    await expect(page).toHaveURL(/\/admin\/tests/);
    await expect(page.getByRole('heading', { name: 'All tests' })).toBeVisible();
  });

  test('student login lands in the student area and cannot open admin routes', async ({ page }) => {
    const state = getState();
    await login(page, state.studentEmail, state.password);
    await expect(page).toHaveURL(/\/student\/tests/);

    // A signed-in user who opens another role's page goes back to their own area.
    await page.goto('/admin/tests');
    await expect(page).toHaveURL(/\/student\/tests$/);
  });

  test('signup page renders the student form', async ({ page }) => {
    await page.goto('/signup/student');
    await expect(page.getByRole('heading', { name: 'XRSpectre' })).toBeVisible();
    await expect(page.getByPlaceholder('Jane Doe')).toBeVisible();
    await expect(page.getByPlaceholder('At least 8 characters')).toBeVisible();
  });

  test('student can sign up through the form', async ({ page }) => {
    const state = getState();
    const email = `pw-signup-${state.stamp}@example.com`;

    await page.goto('/signup/student');
    await page.getByPlaceholder('Jane Doe').fill('PW Signup Student');
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByPlaceholder('At least 8 characters').fill(state.password);

    await page.getByLabel('Institution').click();
    await page.getByRole('button', { name: state.institutionName, exact: true }).click();
    await page.getByLabel('Department').click();
    await page.getByRole('button', { name: state.departmentName, exact: true }).click();
    await page.getByLabel('Batch').click();
    await page.getByRole('button', { name: state.batchName, exact: true }).click();

    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/student\/tests/);

    // Remove the account so the suite stays idempotent.
    const students = await api('GET', `/admin/students?search=${email}`, { token: state.adminToken });
    const created = students.find((s) => s.email === email);
    if (created) await api('DELETE', `/admin/students/${created.id}`, { token: state.adminToken });
  });
});
