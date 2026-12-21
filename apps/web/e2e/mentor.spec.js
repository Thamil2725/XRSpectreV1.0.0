import { test, expect } from '@playwright/test';
import { getState } from './helpers/api.js';
import { login } from './helpers/ui.js';

test.describe('Mentor area', () => {
  test.beforeEach(async ({ page }) => {
    const state = getState();
    await login(page, state.mentorEmail, state.password);
    await expect(page).toHaveURL(/\/mentor\/students/);
  });

  test('mentor sees the students in his contract scope', async ({ page }) => {
    const state = getState();
    await expect(page.getByRole('heading', { name: 'My students' })).toBeVisible();
    await expect(page.getByText(state.studentName)).toBeVisible();
    await expect(page.getByText(state.studentEmail)).toBeVisible();
  });

  test('mentor can edit his own draft test from All tests', async ({ page }) => {
    const state = getState();
    await page.getByRole('link', { name: 'All tests', exact: true }).click();

    const row = page.locator('.atests__row--data', { hasText: state.draftTestTitle });
    await expect(row).toBeVisible();
    // His own test must not be presented as somebody else's shared test.
    await expect(row.locator('.atests__view-only')).toHaveCount(0);
    await expect(row.locator('.atests__shared-badge')).toHaveCount(0);

    await row.locator('.atests__edit-link').click();
    await expect(page).toHaveURL(/\/mentor\/create\//);
    await expect(page.getByRole('heading', { name: 'Review your test' })).toBeVisible();
  });
});
