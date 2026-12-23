import { test, expect } from '@playwright/test';
import { getState, api } from './helpers/api.js';
import { login } from './helpers/ui.js';

// Enter an exam through the instructions page (agree, then Start test).
// Callers must wait for the post-login landing URL first: login() only
// clicks the button, and an immediate goto would abort the login request.
async function enterExam(page, testId) {
  await expect(page).toHaveURL(/\/student\/tests/);
  await page.goto(`/student/tests/${testId}/instructions`);
  await page.locator('.exi__agree input').check();
  await page.getByRole('button', { name: /Start test|Resume test/ }).click();
  await page.waitForSelector('.cm-editor, .stest__subjective-textarea', { timeout: 20_000 });
}

test.describe('Edge cases: auth & routing', () => {
  test('mentor opening an admin route lands on the mentor home', async ({ page }) => {
    const state = getState();
    await login(page, state.mentorEmail, state.password);
    await expect(page).toHaveURL(/\/mentor\/students/);
    await page.goto('/admin/students');
    await expect(page).toHaveURL(/\/mentor\/students$/);
  });

  test('admin opening a mentor route lands on the admin home', async ({ page }) => {
    const state = getState();
    await login(page, state.uiAdminEmail, state.password);
    await expect(page).toHaveURL(/\/admin\/tests/);
    await page.goto('/mentor/students');
    await expect(page).toHaveURL(/\/admin\/tests$/);
  });

  test('logout returns to login and protected pages stay closed', async ({ page }) => {
    const state = getState();
    await login(page, state.studentEmail, state.password);
    await expect(page).toHaveURL(/\/student\/tests/);
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/student/tests');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('unknown route sends a signed-in student to their home', async ({ page }) => {
    const state = getState();
    await login(page, state.studentEmail, state.password);
    await expect(page).toHaveURL(/\/student\/tests/);
    await page.goto('/definitely-not-a-page');
    await expect(page).toHaveURL(/\/student\/tests$/);
  });

  test('session survives a full page reload', async ({ page }) => {
    const state = getState();
    await login(page, state.studentEmail, state.password);
    await expect(page.getByText(state.liveTestTitle).first()).toBeVisible();
    await page.reload();
    await expect(page).toHaveURL(/\/student\/tests$/);
    await expect(page.getByText(state.liveTestTitle).first()).toBeVisible();
  });
});

test.describe('Edge cases: admin students table', () => {
  test.beforeEach(async ({ page }) => {
    const state = getState();
    await login(page, state.uiAdminEmail, state.password);
    await page.getByRole('link', { name: 'Students', exact: true }).click();
    await expect(page.locator('.mstudents__student-row--head')).toBeVisible();
  });

  test('columns are Name, College, Department, Batch, Tests taken, Actions', async ({ page }) => {
    const state = getState();
    await expect(page.locator('.mstudents__student-row--head span')).toHaveText([
      'Name', 'College', 'Department', 'Batch', 'Tests taken', 'Actions',
    ]);
    const row = page.locator('.mstudents__student', { hasText: state.studentEmail });
    await expect(row).toBeVisible();
    await expect(row).toContainText(state.institutionName);
    await expect(row).toContainText(state.departmentName);
    await expect(row).toContainText(state.batchName);
    await expect(row.locator('.mstudents__taken')).toHaveText(/\d+ of \d+ taken/);
  });

  test('chevron expands and collapses the attempts list', async ({ page }) => {
    const state = getState();
    const row = page.locator('.mstudents__student', { hasText: state.studentEmail });
    await expect(row.locator('.mstudents__student-attempts')).toHaveCount(0);
    await row.locator('.mstudents__expand-btn').click();
    await expect(row.locator('.mstudents__student-attempts')).toBeVisible();
    await expect(row.locator('.mstudents__expand-btn')).toHaveAttribute('aria-expanded', 'true');
    await row.locator('.mstudents__expand-btn').click();
    await expect(row.locator('.mstudents__student-attempts')).toHaveCount(0);
  });

  test('institution filter narrows the list to that college', async ({ page }) => {
    const state = getState();
    await page.locator('.mstudents__filters .cselect__btn').first().click();
    await page.locator('.mstudents__filters .cselect__option', { hasText: state.institutionName }).click();
    await expect(page.locator('.mstudents__student', { hasText: state.studentEmail })).toBeVisible();
    // Students from other colleges (e.g. the seeded demo college) are gone.
    await expect(page.locator('.mstudents__student-name', { hasText: 'Thamil' })).toHaveCount(0);
  });

  test('search narrows the list to the matching student', async ({ page }) => {
    const state = getState();
    await page.getByPlaceholder('Search name or email...').fill(state.studentEmail);
    await page.keyboard.press('Enter');
    await expect(page.locator('.mstudents__student')).toHaveCount(1);
    await expect(page.locator('.mstudents__student-name')).toContainText(state.studentName);
  });

  test('page-size selector offers 25/50/100 and Prev starts disabled', async ({ page }) => {
    await page.locator('.mstudents__page-size .cselect__btn').click();
    await expect(page.locator('.mstudents__page-size .cselect__option')).toHaveText(['25', '50', '100']);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: 'Previous page' })).toBeDisabled();
    await expect(page.locator('.mstudents__page-btn--active')).toHaveText('1');
  });
});

test.describe('Edge cases: mentor reviews & finance', () => {
  test.beforeEach(async ({ page }) => {
    const state = getState();
    await login(page, state.uiAdminEmail, state.password);
    await expect(page).toHaveURL(/\/admin\/tests/);
  });

  test('review list has Status and Actions columns; only the eye opens a review', async ({ page }) => {
    const state = getState();
    await page.getByRole('link', { name: 'Mentor reviews', exact: true }).click();
    await expect(page.locator('.mreviews__table th')).toHaveText([
      'Test name', 'Audience', 'Created by', 'Status', 'Actions',
    ]);
    const row = page.locator('.mreviews__table tbody tr', { hasText: state.liveTestTitle });
    await expect(row.getByText('SCHEDULED')).toBeVisible();

    // Clicking the row body no longer navigates anywhere.
    await row.locator('td').first().click();
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/\/admin\/mentor-reviews$/);

    await row.getByRole('button', { name: /View review for/ }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/mentor-reviews/${state.liveTestId}$`));
    await expect(page.getByRole('heading', { name: state.liveTestTitle })).toBeVisible();
  });

  test('finance smart batch fills multi-selects, stays editable, and can be cleared', async ({ page }) => {
    const state = getState();
    await page.getByRole('link', { name: 'Finance', exact: true }).click();
    await page.getByRole('button', { name: 'New record' }).click();
    const modal = page.locator('.fin__modal');

    await modal.locator('.cselect__btn').first().click();
    await modal.locator('.cselect__option', { hasText: state.financeSmartBatchName }).click();
    await expect(modal.locator('.msel__trigger').nth(0)).toContainText(state.departmentName);
    await expect(modal.locator('.msel__trigger').nth(1)).toContainText(state.batchName);

    // Deselecting the only batch via the multi-select is allowed (editable,
    // unlike the old locked single-select behaviour).
    await modal.locator('.msel__trigger').nth(1).click();
    await modal.locator('.msel__option', { hasText: state.batchName }).first().click();
    await modal.locator('.msel__trigger').nth(1).click();
    await expect(modal.locator('.msel__trigger').nth(1)).toContainText('Select batches');

    // Clearing the shortcut keeps the manually picked department.
    await modal.locator('.cselect__btn').first().click();
    await modal.locator('.cselect__option', { hasText: 'Select batches' }).first().click();
    await expect(modal.locator('.msel__trigger').nth(0)).toContainText(state.departmentName);

    await modal.getByRole('button', { name: 'Cancel' }).click();
    await expect(modal).toHaveCount(0);
  });
});

test.describe('Edge cases: mentor students table', () => {
  test.beforeEach(async ({ page }) => {
    const state = getState();
    await login(page, state.mentorEmail, state.password);
    await expect(page).toHaveURL(/\/mentor\/students/);
  });

  test('columns mirror the admin table and the chevron reveals attempts', async ({ page }) => {
    const state = getState();
    await expect(page.locator('.mstudents__student-row--head span')).toHaveText([
      'Name', 'College', 'Department', 'Batch', 'Tests taken', 'Actions',
    ]);
    const row = page.locator('.mstudents__student', { hasText: state.studentEmail });
    await expect(row).toBeVisible();
    await expect(row.locator('.mstudents__taken')).toHaveText(/\d+ of \d+ taken/);
    await expect(row.locator('.mstudents__student-attempts')).toHaveCount(0);

    await row.locator('.mstudents__expand-btn').click();
    await expect(row.locator('.mstudents__student-attempts')).toBeVisible();
    // The seeded live test is assigned to this student (attempt or pending row).
    await expect(row.locator('.mstudents__student-attempts')).toContainText(state.liveTestTitle);
  });
});

test.describe('Edge cases: instructions & exam UI', () => {
  test('instructions page: flat list, question count, camera gate and agree-to-start', async ({ page }) => {
    const state = getState();
    await login(page, state.student2Email, state.password);
    await expect(page).toHaveURL(/\/student\/tests/);
    await page.goto(`/student/tests/${state.liveTestId}/instructions`);

    // No section headings: one flat bullet list with the test's own
    // question count (2) and duration (20 + 20 min) filled in.
    await expect(page.getByRole('heading', { name: 'Time limit' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Questions' })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Proctoring' })).toHaveCount(0);
    await expect(page.getByText(/The test has total 2 questions/)).toBeVisible();
    await expect(page.getByText(/The Duration of this test is 40 minutes/)).toBeVisible();
    await expect(page.getByText(/This is a Proctored test/)).toBeVisible();
    await expect(page.getByText(/When a question time ends it auto submits whatever is there in the editor/)).toBeVisible();
    await expect(page.getByText(/entire exam is submitted with whatever is there in every question editor/)).toBeVisible();
    await expect(page.getByText(/Good Luck!/)).toBeVisible();

    // The seeded live test is proctored: camera + fullscreen checks show.
    await expect(page.getByRole('button', { name: /Allow camera/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Enter fullscreen/ })).toBeVisible();

    const start = page.getByRole('button', { name: /Start test|Resume test/ });
    await expect(start).toBeDisabled();
    await page.locator('.exi__agree input').check();
    await expect(start).toBeEnabled();
  });

  test('exam UI: 13px editor, no limits text, rail states attempted → submitted', async ({ page }) => {
    const state = getState();
    await login(page, state.student3Email, state.password);
    await enterExam(page, state.liveTestId);

    const fontSize = await page.locator('.cm-editor').evaluate((el) => getComputedStyle(el).fontSize);
    expect(fontSize).toBe('13px');
    const body = await page.locator('body').innerText();
    expect(body).not.toContain('256 MB');

    const rail0 = page.locator('.qrail__item').nth(0);
    await expect(rail0).toHaveClass(/qrail__item--active/);

    await page.locator('.cm-content').click();
    await page.keyboard.press('Control+A');
    await page.keyboard.type('console.log(42);');
    await expect(rail0).toHaveClass(/qrail__item--attempted/);

    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(page.locator('.ep__test-summary')).toContainText('sample tests passed');

    await page.locator('.ep__btn--submit').click();
    await page.locator('.stest__warning-btn--submit').click();
    await expect(rail0).toBeDisabled();
    await expect(rail0).toHaveClass(/qrail__item--locked/);
    await expect(rail0).toContainText('1');
    await expect(rail0.locator('.qrail__tick')).toHaveCount(1);
  });

  test('subjective question: answer, submit-lock, and whole-test submit', async ({ page }) => {
    const state = getState();
    const title = `PW Subjective ${state.stamp}`;
    const created = await api('POST', '/mentor/tests', {
      token: state.mentorToken,
      body: { title, institutionIds: [state.institutionId], departmentIds: [state.departmentId], batchIds: [state.batchId] },
    });
    await api('POST', `/mentor/tests/${created.id}/questions`, {
      token: state.mentorToken,
      body: {
        title: 'Explain recursion',
        statement: 'Explain recursion in two sentences.',
        type: 'SUBJECTIVE',
        modelAnswer: 'A function that calls itself until a base case stops it.',
        points: 20,
        timeAllottedMinutes: 20,
        difficulty: 'EASY',
      },
    });
    await api('POST', `/mentor/tests/${created.id}/submit`, {
      token: state.mentorToken,
      body: {
        startTime: new Date(Date.now() - 60_000).toISOString(),
        endTime: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      },
    });
    await api('POST', `/admin/tests/${created.id}/approve`, { token: state.adminToken, body: {} });

    await login(page, state.student2Email, state.password);
    await expect(page).toHaveURL(/\/student\/tests/);
    await page.goto(`/student/tests/${created.id}/instructions`);
    await page.locator('.exi__agree input').check();
    await page.getByRole('button', { name: /Start test|Resume test/ }).click();
    await page.waitForSelector('.stest__subjective-textarea', { timeout: 20_000 });

    await page.locator('.stest__subjective-textarea').fill('Recursion is a function calling itself until a base case stops it.');
    await page.getByRole('button', { name: 'Submit answer' }).click();
    await page.locator('.stest__warning-btn--submit').click();
    await expect(page.locator('.qrail__item').nth(0)).toBeDisabled();
    await expect(page.locator('.qrail__item').nth(0).locator('.qrail__tick')).toHaveCount(1);

    await expect(page.getByRole('heading', { name: 'All questions submitted!' })).toBeVisible();
    await page.getByRole('button', { name: 'Submit now' }).click();
    await expect(page).toHaveURL(/\/student\/submitted/, { timeout: 60_000 });
    await expect(page.getByRole('heading', { name: 'Test submitted' })).toBeVisible();
  });
});
