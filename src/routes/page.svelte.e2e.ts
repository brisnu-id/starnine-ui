import { expect, test } from '@playwright/test';

test('has expected h1', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('h1')).toBeVisible();
});

test('brand kit explains logo, color, type and shape without shipping a logo', async ({ page }) => {
	await page.goto('/brand');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedoman brand');
	for (const name of ['Logo proyekmu', 'Warna', 'Tipografi', 'Bentuk dan tata letak'])
		await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Unduh SVG' })).toHaveCount(0);
});

test('component page shows a working preview next to its code', async ({ page }) => {
	await page.goto('/docs/components/dialog');
	await page.getByRole('button', { name: 'Tutup aduan' }).click();
	await expect(page.getByRole('dialog', { name: 'Tutup aduan?' })).toBeVisible();
	await page.getByRole('button', { name: 'Batal' }).click();
	await page.getByRole('tab', { name: 'Kode' }).click();
	await expect(page.getByRole('tabpanel').locator('pre').nth(1)).toContainText(
		'@/lib/nu-ui/components/Dialog'
	);
});

test('the controls change the preview and its code', async ({ page }) => {
	await page.goto('/docs/components/button', { waitUntil: 'networkidle' });
	await page.getByLabel('Varian', { exact: true }).selectOption('outline');
	await page.getByLabel('Teks', { exact: true }).fill('Kirim');
	const panel = page.getByRole('tabpanel');
	await expect(panel.getByRole('button', { name: 'Kirim (outline)', exact: true })).toHaveClass(
		/nu-btn-outline/
	);
	await expect(panel.locator('pre').first()).toContainText(
		'<Button variant="outline">Kirim</Button>'
	);
	await page.getByRole('button', { name: 'Kembalikan' }).click();
	await expect(panel.getByRole('button', { name: 'Simpan (primary)', exact: true })).toBeVisible();
});

test('picking a framework switches the code and the install command', async ({ page }) => {
	await page.goto('/docs/components/button', { waitUntil: 'networkidle' });
	// arrow keys move between the two tabs
	await page.getByRole('tab', { name: 'Pratinjau' }).press('ArrowRight');
	await expect(page.getByRole('tab', { name: 'Kode' })).toHaveAttribute('aria-selected', 'true');
	const code = page.getByRole('tabpanel').locator('pre');
	// React is the default
	await expect(code.nth(1)).toContainText('<Button>Simpan</Button>');
	await expect(code.first()).toContainText('/r/button-react.json');
	for (const [framework, platform, text] of [
		['Swift', 'swift', 'NuButton("Simpan")'],
		['Kotlin', 'kotlin', 'NuButton("Simpan", onClick']
	]) {
		await page.getByRole('button', { name: framework, exact: true }).click();
		await expect(code.nth(1)).toContainText(text);
		await expect(code.first()).toContainText(`/r/button-${platform}.json`);
	}
	await page.getByRole('button', { name: 'React', exact: true }).click();
	await expect(code.first()).toContainText('npx shadcn@latest add');
	await page.getByRole('button', { name: 'bunx --bun', exact: true }).click();
	await expect(code.first()).toContainText('bunx --bun shadcn@latest add');
	await page.getByRole('link', { name: 'Card', exact: true }).first().click();
	await expect(page.getByRole('tabpanel').locator('pre').nth(1)).toContainText(
		'<Card title="Aduan saya"'
	);
});

test('the sidebar filter narrows the list', async ({ page }) => {
	await page.goto('/docs/components');
	const sidebar = page.getByRole('navigation', { name: 'Dokumentasi' }).last();
	await sidebar.getByRole('searchbox').fill('dia');
	await expect(sidebar.getByRole('link', { name: 'Dialog' })).toBeVisible();
	await expect(sidebar.getByRole('link', { name: 'Button' })).toBeHidden();
});

test('global navigation opens with Cmd+K and navigates by keyboard', async ({ page }) => {
	await page.goto('/');
	const trigger = page.getByRole('button', { name: 'Cari di situs' });
	await trigger.focus();
	await trigger.press('Meta+k');
	const palette = page.getByRole('dialog', { name: 'Navigasi cepat' });
	const search = palette.getByRole('combobox');
	await expect(search).toBeFocused();
	await expect(palette.getByRole('option').locator('svg[aria-hidden="true"]')).toHaveCount(4);
	await search.fill('button');
	await expect(
		palette.getByRole('option', { name: 'Button Aksi', exact: true }).locator('svg')
	).toBeVisible();
	await search.fill('tidak-ada-hasil');
	await expect(palette.getByRole('status')).toContainText('Tidak ada hasil');
	await search.press('Escape');
	await expect(palette).toBeHidden();
	await expect(trigger).toBeFocused();

	await trigger.press('Meta+k');
	await expect(search).toHaveValue('');
	await search.press('ArrowDown');
	await expect(palette.getByRole('option', { selected: true })).toContainText('Pengantar');
	await search.press('Enter');
	await expect(page).toHaveURL(/\/docs$/);
	await expect(palette).toBeHidden();

	await page.keyboard.press('Control+k');
	await search.fill('blur-text');
	await expect(palette.getByRole('option', { selected: true })).toContainText('Blur Text');
	await expect(palette.getByRole('option', { selected: true }).locator('svg')).toBeVisible();
	await search.press('Enter');
	await expect(page).toHaveURL(/\/docs\/components\/blur-text$/);
	await expect(palette).toBeHidden();
});

test('global navigation is available from the mobile header', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/docs/components/button', { waitUntil: 'networkidle' });
	await page.getByRole('button', { name: 'Cari di situs' }).click();
	const palette = page.getByRole('dialog', { name: 'Navigasi cepat' });
	await palette.getByRole('option', { name: /^Brand kit/ }).click();
	await expect(page).toHaveURL(/\/brand$/);
	await expect(palette).toBeHidden();
});

test('every link in llms.txt answers, and unknown components do not', async ({ request }) => {
	const llms = await (await request.get('/llms.txt')).text();
	const links = [...llms.matchAll(/\]\((.+?)\)/g)].map((match) => new URL(match[1]).pathname);
	expect(links.length).toBeGreaterThan(20);
	for (const path of links) expect((await request.get(path)).status(), path).toBe(200);
	expect((await request.get('/docs/components/nope')).status()).toBe(404);
	expect((await request.get('/docs/components/nope.md')).status()).toBe(404);
});

// nu.id's page width: 84rem including a clamp(20px, 5vw, 48px) gutter
for (const [width, start] of [
	[1440, 96],
	[390, 20]
]) {
	test(`header, content and footer share one container at ${width}px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 900 });
		await page.goto('/');
		for (const selector of ['header a', 'main section >> nth=1', 'footer a'])
			expect((await page.locator(selector).first().boundingBox())!.x, selector).toBe(start);
	});
}

test('the phone menu opens, navigates and closes itself', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/');
	await page.getByRole('button', { name: 'Buka menu' }).click();
	const menu = page.getByRole('dialog', { name: 'Menu' });
	await menu.getByRole('link', { name: 'Komponen' }).click();
	await expect(page).toHaveURL(/\/docs\/components$/);
	await expect(menu).toBeHidden();
});

test('content below the fold waits, then appears on scroll', async ({ page }) => {
	await page.setViewportSize({ width: 1280, height: 600 });
	await page.goto('/brand');
	const waiting = page.locator('.reveal-wait');
	await expect(waiting).not.toHaveCount(0);
	const last = page.locator('main > section').last().locator('p');
	await expect(last).toHaveCSS('opacity', '0');
	await last.scrollIntoViewIfNeeded();
	await expect(last).toHaveCSS('opacity', '1');
});

test('nothing is held back with reduced motion', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/brand');
	await page.getByRole('link', { name: 'Docs', exact: true }).first().click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pengantar');
	await expect(page.locator('.reveal-wait')).toHaveCount(0);
});

test('product showcase loops and supports manual navigation while paused', async ({ page }) => {
	await page.goto('/', { waitUntil: 'networkidle' });
	const gallery = page.getByRole('region', { name: 'Contoh produk' });
	const active = gallery.locator('button[aria-current=true]');
	await gallery.getByRole('button', { name: 'Pemesanan Tiket' }).click();
	await expect(active).toHaveAccessibleName('Form Wizard', { timeout: 6500 });
	await gallery.getByRole('button', { name: 'Jeda galeri' }).click();
	await gallery.getByRole('button', { name: 'Contoh sebelumnya' }).click();
	await expect(active).toHaveAccessibleName('Pemesanan Tiket');
	await gallery.getByRole('button', { name: 'Contoh berikutnya' }).click();
	await expect(active).toHaveAccessibleName('Form Wizard');
	await expect(gallery.getByRole('button', { name: 'Putar galeri' })).toBeVisible();
});

test('mobile landing page respects reduced motion and supports picking a deadline', async ({
	page
}) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/', { waitUntil: 'networkidle' });
	await expect(page.getByRole('button', { name: 'Putar galeri' })).toBeVisible();
	await page.getByRole('button', { name: 'Bulan berikutnya' }).click();
	await page.getByRole('button', { name: '15 Januari 2027', exact: true }).click();
	const field = page.getByRole('button', { name: /Tenggat tugas/ });
	await expect(field).toHaveText(/15\s*\/\s*01\s*\/\s*2027/);
	await field.click();
	await page.keyboard.press('Escape');
	await expect(field).toHaveAttribute('aria-expanded', 'false');
	await expect(field).toBeFocused();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('landing navigation renders before hydration', async ({ browser }) => {
	const page = await browser.newPage({ javaScriptEnabled: false });
	await page.goto('/');
	await expect(page.locator('header')).toContainText('Panduan AI');
	await expect(page.locator('footer')).toHaveCount(1);
	await page.close();
});
