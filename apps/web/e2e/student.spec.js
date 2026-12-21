import { test, expect } from '@playwright/test';
import { getState } from './helpers/api.js';
import { login } from './helpers/ui.js';

// Tests are entered through the instructions page: agree, then Start test.
async function enterExam(page, state) {
  await page.getByText(state.liveTestTitle).first().click();
  await expect(page).toHaveURL(new RegExp(`/student/tests/${state.liveTestId}/instructions$`));
  await page.locator('.exi__agree input').check();
  await page.getByRole('button', { name: /Start test|Resume test/ }).click();
}

test.describe('Student exam', () => {
  test('student can take and submit a test end-to-end', async ({ page }) => {
    const state = getState();
    await login(page, state.studentEmail, state.password);
    await expect(page).toHaveURL(/\/student\/tests/);

    await enterExam(page, state);
    await expect(page).toHaveURL(new RegExp(`/student/tests/${state.liveTestId}$`));

    // Exam shell
    await expect(page.locator('.tstrip')).toBeVisible();
    await expect(page.getByText('Echo the input')).toBeVisible();
    await expect(page.locator('.cm-content')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Submit test', exact: true })).toBeVisible();

    // Write code and run it against the sample cases
    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('console.log(42);');
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(page.locator('.ep__test-summary')).toContainText('sample tests passed');

    // Submit the first answer → advances to the second question
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    const confirm = page.locator('.stest__warning-modal');
    await expect(confirm.getByRole('heading', { name: 'Submit Question' })).toBeVisible();
    await confirm.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(page.getByText('Double it')).toBeVisible();

    // The submitted question is locked: rail item disabled, no way back
    await expect(page.locator('.qrail__item').nth(0)).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Previous question' })).toBeDisabled();

    // Submit the last question → auto-submit countdown → finalise the test
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(confirm.getByRole('heading', { name: 'Submit Question' })).toBeVisible();
    await confirm.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'All questions submitted!' })).toBeVisible();
    await page.getByRole('button', { name: 'Submit now' }).click();
    await expect(page).toHaveURL(/\/student\/submitted/, { timeout: 60_000 });
    await expect(page.getByRole('heading', { name: 'Test submitted' })).toBeVisible();
  });

  test('submitted test is marked as submitted on the student dashboard', async ({ page }) => {
    const state = getState();
    await login(page, state.studentEmail, state.password);
    const card = page.locator('.stl__card', { hasText: state.liveTestTitle });
    await expect(card).toBeVisible();
    await expect(card.getByText('Submitted')).toBeVisible();
  });

  test('student moves on when the time for a question runs out', async ({ page }) => {
    const state = getState();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    // Only the first question gets a few seconds; the second keeps its time.
    await page.route(/\/api\/student\/tests\/[^/]+\/attempt$/, async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.test.questions[0].timeAllottedMinutes = 0.05;
      await route.fulfill({ response, json });
    });

    await login(page, state.student3Email, state.password);
    await enterExam(page, state);
    await expect(page.getByText('Echo the input')).toBeVisible();

    await expect(page.getByText('Double it')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.qrail__item').nth(0)).toBeDisabled();
    expect(pageErrors).toEqual([]);
  });

  test('test is force-submitted when the overall timer expires', async ({ page }) => {
    const state = getState();
    // Shrink the question allowance so the overall timer expires in seconds
    // instead of waiting for the real duration.
    await page.route(/\/api\/student\/tests\/[^/]+\/attempt$/, async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      for (const q of json.test.questions) q.timeAllottedMinutes = 0.05;
      await route.fulfill({ response, json });
    });

    await login(page, state.student2Email, state.password);
    await enterExam(page, state);

    await expect(page.locator('.tstrip')).toBeVisible();
    await expect(page.getByRole('heading', { name: "Time's Up" })).toBeVisible({ timeout: 20_000 });
    // The countdown submits by itself; no click needed.
    await expect(page).toHaveURL(/\/student\/submitted/, { timeout: 45_000 });
    await expect(page.getByRole('heading', { name: 'Test submitted' })).toBeVisible();
  });
});
