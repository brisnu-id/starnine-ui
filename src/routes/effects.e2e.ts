import { expect, test } from '@playwright/test';
import { effects } from './r/effects';

// every ported effect loads in the browser without throwing and draws something
for (const name of Object.keys(effects))
	test(`effect ${name} runs`, async ({ page }) => {
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
		await page.goto(`/docs/components/${name}`);
		const preview = page.locator('#panel-preview > .nu-card').first();
		await expect(preview.locator('*').nth(2)).toBeAttached();
		await page.waitForTimeout(500);
		expect(errors).toEqual([]);
	});
