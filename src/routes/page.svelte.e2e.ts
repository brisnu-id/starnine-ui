import { expect, test } from '@playwright/test';

test('has expected h1', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('h1')).toBeVisible();
});

test('brand kit offers the four logo downloads', async ({ page }) => {
	await page.goto('/brand');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('NU Identity');
	await expect(page.getByRole('link', { name: 'Unduh SVG' })).toHaveCount(4);
});
