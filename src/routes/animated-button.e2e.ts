import { expect, test } from '@playwright/test';

test('Animated Button supports links, actions and reduced motion', async ({ page }) => {
	await page.goto('/docs/components/animated-button');
	const preview = page.locator('#pratinjau');
	const link = preview.getByRole('link', { name: 'GitHub' });
	await expect(link).toHaveAttribute('href', 'https://github.com/brisnu-id/starnine-ui');
	await link.hover();
	const letter = link.locator('.label span').first();
	await expect(letter).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, -20)');
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await expect(letter).toHaveCSS('transform', 'none');
	await link.focus();
	await page.keyboard.press('Tab');
	const save = preview.getByRole('button', { name: 'Simpan', exact: true });
	await expect(save).toBeFocused();
	await save.press('Enter');
	await expect(preview.getByRole('button', { name: 'Tersimpan' })).toHaveAttribute(
		'aria-pressed',
		'true'
	);
});
