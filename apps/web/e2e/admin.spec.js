import { test, expect } from '@playwright/test';
import { getState, api } from './helpers/api.js';
import { login } from './helpers/ui.js';

test.describe('Admin area', () => {
  test.beforeEach(async ({ page }) => {
    const state = getState();
    await login(page, state.uiAdminEmail, state.password);
    await expect(page).toHaveURL(/\/admin\/tests/);
  });

  test('sidebar reaches every admin section', async ({ page }) => {
    const sections = [
      ['Organizations', 'Manage organizations'],
      ['Question pools', 'Question Pools'],
      ['Students', 'Students'],
      ['Admins', 'Admins'],
      ['Mentors', 'Mentors'],
      ['Mentor reviews', 'Mentor test reviews'],
      ['Finance', 'Finance'],
      ['All tests', 'All tests'],
    ];
    for (const [link, heading] of sections) {
      await page.getByRole('link', { name: link, exact: true }).click();
      await expect(page.getByRole('heading', { name: heading, exact: false }).first()).toBeVisible();
    }
  });

  test('mentor reviews lists submitted tests but not drafts', async ({ page }) => {
    const state = getState();
    await page.getByRole('link', { name: 'Mentor reviews', exact: true }).click();
    await expect(page.getByText(state.liveTestTitle)).toBeVisible();
    await expect(page.getByText(state.draftTestTitle)).toHaveCount(0);
  });

  test('extend dialog shows the current end and only accepts a later one', async ({ page }) => {
    const state = getState();
    const row = page.locator('.atests__row--data', { hasText: state.liveTestTitle });
    await row.getByRole('button', { name: 'Extend test window' }).click();
    const dialog = page.locator('.etm');
    await expect(dialog.getByText('Currently ends')).toBeVisible();
    // The pickers start at the current end, which is not an extension yet.
    await expect(dialog.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
  });

  test('reopen dialog starts with the test audience selected', async ({ page }) => {
    const state = getState();
    // An approved mentor test whose window closes in a few seconds (the
    // global teardown deletes the mentor's tests).
    const title = `PW Ended Test ${state.stamp}`;
    const created = await api('POST', '/mentor/tests', {
      token: state.mentorToken,
      body: { title, institutionIds: [state.institutionId], departmentIds: [state.departmentId], batchIds: [state.batchId] },
    });
    await api('POST', `/mentor/tests/${created.id}/questions`, {
      token: state.mentorToken,
      body: { title: 'Explain recursion', statement: 'In two sentences.', type: 'SUBJECTIVE', modelAnswer: 'A function calling itself.' },
    });
    const endTime = Date.now() + 3_000;
    await api('POST', `/mentor/tests/${created.id}/submit`, {
      token: state.mentorToken,
      body: { startTime: new Date(Date.now() - 60_000).toISOString(), endTime: new Date(endTime).toISOString() },
    });
    await api('POST', `/admin/tests/${created.id}/approve`, { token: state.adminToken, body: {} });
    await page.waitForTimeout(Math.max(0, endTime - Date.now()) + 500);
    await page.reload();

    const row = page.locator('.atests__row--data', { hasText: title });
    await row.getByRole('button', { name: 'Reopen test' }).click();
    const dialog = page.locator('.rmodal');
    await expect(dialog.getByRole('button', { name: state.departmentName })).toBeVisible();
    await expect(dialog.getByRole('button', { name: state.batchName })).toBeVisible();
  });

  test('tests table fits a 1280px window, with actions beside the status', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const table = page.locator('.atests__table');
    await expect(table.locator('.atests__row--data').first()).toBeVisible();

    const layout = await table.evaluate((el) => ({
      overflow: el.scrollWidth - el.clientWidth,
      // Left edge of every cell, per row: equal per column when the rows line up.
      rows: [...el.querySelectorAll('.atests__row')].map((row) =>
        [...row.children].map((cell) => Math.round(cell.getBoundingClientRect().left))),
      statusRight: el.querySelector('.atests__row--head').children[5].getBoundingClientRect().right,
      actionsLeft: el.querySelector('.atests__row--head').children[6].getBoundingClientRect().left,
    }));

    expect(layout.overflow).toBe(0);
    for (const row of layout.rows) expect(row).toEqual(layout.rows[0]);
    expect(layout.actionsLeft - layout.statusRight).toBeLessThanOrEqual(20);
  });

  test('admin can add and delete an institution', async ({ page }) => {
    const state = getState();
    const name = `PW UI College ${state.stamp}`;

    await page.getByRole('link', { name: 'Organizations', exact: true }).click();
    const form = page.locator('form.morg__add-form', { has: page.getByPlaceholder('Add new institution') });
    await form.getByPlaceholder('Add new institution').fill(name);
    await form.getByRole('button').click();

    const row = page.locator('.morg__item', { hasText: name });
    await expect(row).toBeVisible();

    await row.locator('.morg__delete-btn').click();
    await page.locator('.morg-modal').getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(page.locator('.morg__item', { hasText: name })).toHaveCount(0);
  });

  test('admin can create another admin', async ({ page }) => {
    const state = getState();
    const email = `pw-created-admin-${state.stamp}@example.com`;

    await page.getByRole('link', { name: 'Admins', exact: true }).click();
    await page.getByRole('button', { name: 'New admin' }).click();
    await page.getByPlaceholder('Name').fill('PW Admin');
    await page.getByPlaceholder('Email').fill(email);
    await page.getByPlaceholder('Password (min 8 chars)').fill(state.password);
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(page.getByText(email)).toBeVisible();
    // The global teardown removes this account again (needs the super admin).
  });

  test('create-test wizard opens on the audience step', async ({ page }) => {
    await page.getByRole('link', { name: 'Create test', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Who is this test for?' })).toBeVisible();
    await expect(page.getByPlaceholder('e.g. Data Structures — Mid Sem Assessment')).toBeVisible();
  });

  test('contract end date must be after the start date', async ({ page }) => {
    const state = getState();
    await page.goto(`/admin/mentors/${state.mentorId}`);
    await page.getByRole('button', { name: 'New contract' }).click();

    // Move the start date two months ahead so it is definitely after the end.
    const startField = page.locator('.ds-field', { hasText: 'Start date' });
    await startField.getByRole('button').click();
    const popup = page.locator('.dp__popup');
    await popup.getByRole('button', { name: 'Next month' }).click();
    await popup.getByRole('button', { name: 'Next month' }).click();
    await popup.getByRole('button', { name: '28', exact: true }).click();

    await expect(page.getByText('End date must be after the start date.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save contract' })).toBeDisabled();
  });

  test('finance record from a smart batch shows every department and batch', async ({ page }) => {
    const state = getState();
    await page.getByRole('link', { name: 'Finance', exact: true }).click();
    await page.getByRole('button', { name: 'New record' }).click();

    await page.locator('.fin__modal .cselect__btn').first().click();
    await page.locator('.fin__modal .cselect__option', { hasText: state.financeSmartBatchName }).click();
    await expect(page.locator('.fin__modal .msel__trigger').nth(0)).toContainText(state.departmentName);
    await expect(page.locator('.fin__modal .msel__trigger').nth(1)).toContainText(state.batchName);

    await page.getByPlaceholder('e.g. Full Stack Development').fill('PW Smart Training');
    await page.getByPlaceholder('0').fill('5000');
    await page.getByRole('button', { name: 'Save record' }).click();

    const row = page.locator('.fin__row--data', { hasText: 'PW Smart Training' });
    await expect(row).toBeVisible();
    await expect(row.getByText('1 department', { exact: true })).toBeVisible();
    await expect(row.getByText('1 batch', { exact: true })).toBeVisible();

    // Each column's info icon only lists its own details.
    const infoIcons = row.locator('.fin__smart');
    await infoIcons.nth(0).hover();
    await expect(page.locator('.fin__smart-popup')).toContainText(state.departmentName);
    await expect(page.locator('.fin__smart-popup')).not.toContainText(state.batchName);
    await page.mouse.move(0, 0);
    await expect(page.locator('.fin__smart-popup')).toHaveCount(0);
    await infoIcons.nth(1).hover();
    await expect(page.locator('.fin__smart-popup')).toContainText(state.batchName);
    await expect(page.locator('.fin__smart-popup')).not.toContainText(state.departmentName);

    // The record details modal shows the split summary too.
    await page.mouse.move(0, 0);
    await row.click();
    const modal = page.locator('.fin__details-modal');
    await expect(modal.getByText('1 department', { exact: true })).toBeVisible();
    await expect(modal.getByText('1 batch', { exact: true })).toBeVisible();

    // Remove the record again so the suite stays idempotent.
    const records = await api('GET', `/admin/finance?institutionId=${state.institutionId}`, { token: state.adminToken });
    const created = records.find((r) => r.trainingType === 'PW Smart Training');
    if (created) await api('DELETE', `/admin/finance/${created.id}`, { token: state.adminToken });
  });
});
