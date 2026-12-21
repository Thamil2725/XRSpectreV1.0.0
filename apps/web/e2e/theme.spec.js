import { test, expect } from '@playwright/test';
import { getState } from './helpers/api.js';
import { login } from './helpers/ui.js';

// Smallest channel sum of a few canvas pixels: the dark page trail is much
// darker than the light one, even when a bright falling digit hits a sample.
async function canvasTrailLuma(page) {
  return page.locator('.stl__matrix').evaluate((canvas) => {
    const ctx = canvas.getContext('2d');
    const samples = [[2, 2], [8, 8], [30, 30], [100, 100], [200, 50], [400, 200]];
    let min = Infinity;
    for (const [x, y] of samples) {
      const d = ctx.getImageData(x, y, 1, 1).data;
      min = Math.min(min, d[0] + d[1] + d[2]);
    }
    return min;
  });
}

test.describe('Theme', () => {
  test('toggle switches the app theme and persists across reloads', async ({ page }) => {
    await page.goto('/login');
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'light');

    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect(html).toHaveAttribute('data-theme', 'dark');

    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');

    await page.getByRole('button', { name: 'Switch to light theme' }).click();
    await expect(html).toHaveAttribute('data-theme', 'light');
  });

  test('student page background follows the theme toggle', async ({ page }) => {
    const state = getState();
    await login(page, state.studentEmail, state.password);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.waitForTimeout(1200);
    const lightTrail = await canvasTrailLuma(page);
    expect(lightTrail).toBeGreaterThan(300);

    await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.waitForTimeout(1500);
    const darkTrail = await canvasTrailLuma(page);
    expect(darkTrail).toBeLessThan(150);
  });
});
