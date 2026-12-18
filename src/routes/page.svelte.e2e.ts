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

test('component page shows a working preview next to its code', async ({ page }) => {
	await page.goto('/docs/components/dialog');
	await page.getByRole('button', { name: 'Tutup aduan' }).click();
	await expect(page.getByRole('dialog', { name: 'Tutup aduan?' })).toBeVisible();
	await expect(page.locator('pre').first()).toContainText('#lib/nu-ui/components/Dialog.svelte');
});

test('every link in llms.txt answers, and unknown components do not', async ({ request }) => {
	const llms = await (await request.get('/llms.txt')).text();
	const links = [...llms.matchAll(/\]\((.+?)\)/g)].map((match) => new URL(match[1]).pathname);
	expect(links.length).toBeGreaterThan(20);
	for (const path of links) expect((await request.get(path)).status(), path).toBe(200);
	expect((await request.get('/docs/components/nope')).status()).toBe(404);
	expect((await request.get('/docs/components/nope.md')).status()).toBe(404);
});
