import { expect, test } from '@playwright/test';

test('has expected h1', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('h1')).toBeVisible();
});

test('footer scrolls smoothly to the landing page title and respects reduced motion', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'no-preference' });
	await page.goto('/', { waitUntil: 'networkidle' });
	const back = page.getByRole('button', { name: 'Kembali ke atas' });
	const position = () => page.evaluate(() => window.scrollY);
	await back.scrollIntoViewIfNeeded();
	const bottom = await position();
	await back.click();
	await expect.poll(position).toBeLessThan(bottom);
	expect(await position()).toBeGreaterThan(0);
	await expect.poll(position).toBe(0);
	await expect(page.locator('h1')).toBeFocused();

	await page.emulateMedia({ reducedMotion: 'reduce' });
	await back.focus();
	await back.press('Enter');
	expect(await position()).toBe(0);
	await expect(page.locator('h1')).toBeFocused();
});

test('brand kit explains logo, color, type and shape without shipping a logo', async ({ page }) => {
	await page.goto('/brand');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pedoman brand');
	for (const name of ['Logo proyekmu', 'Warna', 'Tipografi', 'Bentuk dan tata letak'])
		await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Unduh SVG' })).toHaveCount(0);
});

test('component page shows a working preview next to its code', async ({ page }) => {
	await page.goto('/docs/components/dialog', { waitUntil: 'networkidle' });
	await page.getByRole('button', { name: 'Tutup aduan' }).click();
	await expect(page.getByRole('dialog', { name: 'Tutup aduan?' })).toBeVisible();
	await page.getByRole('button', { name: 'Batal' }).click();
	await expect(page.getByRole('dialog', { name: 'Tutup aduan?' })).toBeHidden();
	await page.getByRole('button', { name: 'Tutup aduan' }).click();
	await page.getByRole('dialog').getByRole('button', { name: 'Tutup aduan' }).click();
	await expect(page.getByText('Aduan sudah ditutup.')).toBeVisible();
	await page.getByRole('button', { name: 'Buka kembali' }).click();
	await expect(page.locator('#pratinjau [role="status"]')).toHaveText('Dikerjakan');
	await page.getByRole('tab', { name: 'Kode' }).click();
	await expect(page.getByRole('tabpanel').locator('pre').nth(1)).toContainText(
		'@/lib/nu-ui/components/Dialog'
	);
});

test('Contribution Chart shares the selected date across both views', async ({ page }) => {
	await page.goto('/docs/components/contribution-chart', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	const canvas = preview.locator('canvas');
	await expect(canvas).toBeVisible();
	const bounds = await canvas.boundingBox();
	// The tallest column is June 3, week 22, row 3. Its top is unobstructed.
	await canvas.hover({
		position: { x: (bounds!.width * 260) / 600, y: (bounds!.height * 129) / 366 }
	});
	await expect(preview.locator('output')).toContainText('3 Jun · 53');
	await expect(preview.locator('.scroll rect')).toHaveAttribute('x', '250');
	await preview.getByRole('button', { name: 'Kalender' }).click();
	await expect(canvas).toHaveCount(0);
	await preview.getByRole('slider').focus();
	await page.keyboard.press('ArrowLeft');
	await expect(preview.locator('output')).toContainText('30 Des');
	await preview.getByRole('button', { name: '3D' }).click();
	await expect(canvas).toBeVisible();
	const previous = await canvas.elementHandle();
	const refresh = preview.getByRole('button', { name: 'Refresh pratinjau' });
	await refresh.click();
	await previous.waitForElementState('hidden');
	await expect(canvas).toBeVisible();
	await expect(preview.getByRole('button', { name: '3D' })).toHaveAttribute('aria-pressed', 'true');
	await expect(refresh).toBeFocused();
});

test('Chart overview redirects to the individual Area Chart', async ({ page }) => {
	await page.goto('/docs/components/chart', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	const chart = preview.getByRole('img', { name: 'Kunjungan harian' });
	await expect(chart.locator('path[fill^="url"]')).toBeVisible();
	await expect(chart.locator('circle').last()).toBeVisible();
	await expect(chart.getByText('1 Jun', { exact: true })).toBeVisible();
	await preview.getByRole('button', { name: '7 hari' }).click();
	await expect(chart.getByText('24 Jun', { exact: true })).toBeVisible();
	await preview.getByRole('slider').focus();
	await page.keyboard.press('End');
	await expect(preview.locator('output')).toContainText('30 Jun');
	await expect(preview.locator('output')).toContainText('382');
	await expect(preview.locator('output i')).toHaveCount(0);
	for (const days of [14, 30, 7, 14]) {
		await preview.getByRole('button', { name: days + ' hari' }).click();
	}
	await expect(preview.locator('.metric strong')).toHaveText('4.562');
	await expect(chart.getByText('17 Jun', { exact: true })).toHaveAttribute('opacity', '1');
	await expect(preview.getByRole('slider')).toHaveAttribute('min', '16');
	await expect(page).toHaveURL(/components\/area-chart$/);
	await expect(page.getByRole('link', { name: 'Semua Chart' })).toHaveCount(0);
});

test('Line Chart zooms without a fill and keeps the latest date anchored', async ({ page }) => {
	await page.goto('/docs/components/line-chart', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	const chart = preview.getByRole('img', { name: 'Pendaftar harian' });
	await expect(chart.locator('path[fill="none"]')).toBeVisible();
	await expect(chart.locator('linearGradient')).toHaveCount(0);
	for (const period of [7, 14, 30, 7]) {
		await preview.getByRole('button', { name: period + ' hari' }).click();
	}
	await expect(preview.locator('.metric strong')).toHaveText('590');
	const slider = preview.getByRole('slider');
	await slider.focus();
	await expect(preview.locator('output')).toContainText('24 Jun');
	await slider.press('End');
	await expect(preview.locator('output')).toContainText('30 Jun');
	await expect(preview.locator('output strong')).toHaveText('91');
	await expect(preview.locator('output i')).toHaveCount(0);
});

test('Bar Chart keeps tooltip dates aligned after rapid switches', async ({ page }) => {
	await page.goto('/docs/components/bar-chart', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	const chart = preview.getByRole('img', { name: 'Pesanan harian' });
	const bars = chart.locator('rect.bar');
	await expect(bars).toHaveCount(30);
	for (const days of [7, 14, 30, 7]) {
		await preview.getByRole('button', { name: days + ' hari' }).click();
	}
	await expect(bars).toHaveCount(7);
	await expect(preview.locator('.metric strong')).toHaveText('1.040');
	await bars.nth(3).hover();
	await expect(preview.locator('output')).toContainText('27 Jun');
	await expect(preview.locator('output strong')).toHaveText('109');
	const slider = preview.getByRole('slider');
	await slider.focus();
	await slider.press('End');
	await expect(preview.locator('output strong')).toHaveText('162');
	await expect(preview.locator('output i')).toHaveCount(0);
});

test('Dot Chart follows the active range and reports the mean response time', async ({ page }) => {
	await page.goto('/docs/components/dot-chart', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	const dots = preview.locator('circle.dot');
	await expect(dots).toHaveCount(30);
	for (const days of [7, 14, 30, 7])
		await preview.getByRole('button', { name: days + ' hari' }).click();
	await expect(dots).toHaveCount(7);
	await expect(preview.locator('.metric strong')).toHaveText('99,9 ms');
	await dots.nth(3).hover();
	await expect(preview.locator('output')).toContainText('27 Jun');
	await expect(preview.locator('output strong')).toHaveText('109 ms');
	await expect(preview.locator('output i')).toHaveCount(0);
	const slider = preview.getByRole('slider');
	await slider.focus();
	await slider.press('End');
	await expect(preview.locator('output strong')).toHaveText('67 ms');
	await slider.press('Escape');
	await expect(preview.locator('output')).toHaveCount(0);
});

test('Donut Chart keeps the selected source through a period change', async ({ page }) => {
	await page.goto('/docs/components/donut-chart', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	const source = preview.getByRole('button', { name: /Media sosial/ });
	await source.click();
	await expect(source).toHaveAttribute('aria-pressed', 'true');
	await preview.getByRole('button', { name: '7 hari' }).click();
	await expect(preview.locator('.metric strong')).toHaveText('1.058');
	await expect(preview.locator('output strong')).toHaveText('294');
	await expect(preview.locator('output')).toContainText('Media sosial');
	await source.focus();
	await source.press('ArrowRight');
	await expect(preview.locator('output')).toContainText('Langsung');
	await page.keyboard.press('Escape');
	await expect(preview.locator('output strong')).toHaveText('1.058');
});

test('Pie Chart preserves its period when switching shapes', async ({ page }) => {
	await page.goto('/docs/components/pie-chart', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	for (const days of [14, 30, 7])
		await preview.getByRole('button', { name: days + ' hari' }).click();
	await expect(preview.locator('.metric strong')).toHaveText('960');
	const category = preview.getByRole('button', { name: /Produk/ });
	await category.click();
	await expect(preview.locator('output')).toContainText('319');
	await expect(preview.locator('output i')).toHaveCount(0);
	for (const name of ['Cincin', 'Setengah', 'Penuh']) {
		const button = preview.getByRole('button', { name, exact: true });
		await button.click();
		await expect(button).toHaveAttribute('aria-pressed', 'true');
		await expect(preview.getByRole('button', { name: '7 hari' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
	}
});

test('Chart sidebar opens each preview, example and install command', async ({ page }) => {
	await page.goto('/docs/components/button', { waitUntil: 'networkidle' });
	const sidebar = page.locator('.guide-layout > aside');
	await expect(sidebar.getByRole('heading', { name: 'Chart', exact: true })).toBeVisible();
	for (const name of ['Area', 'Line', 'Bar', 'Dot', 'Donut', 'Pie']) {
		const link = sidebar.getByRole('link', { name: name + ' Chart', exact: true });
		await link.click();
		await expect(link).toHaveAttribute('aria-current', 'page');
		await page.getByRole('tab', { name: 'Penggunaan' }).click();
		const preview = page.locator('#pratinjau');
		await expect(preview.getByRole('img')).toBeVisible();
		const period = preview.getByRole('button', { name: '14 hari' });
		await period.click();
		await expect(period).toHaveAttribute('aria-pressed', 'true');
		await page.getByRole('tab', { name: 'Kode' }).click();
		await expect(page.locator('#pasang pre')).toContainText(
			'/r/' + name.toLowerCase() + '-chart.json'
		);
		await expect(page.locator('#contoh pre')).toContainText(name + 'Chart.svelte');
	}
});

test('the Button preview groups variants, states and sizes', async ({ page }) => {
	await page.goto('/docs/components/button', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	await expect(preview.getByRole('group', { name: 'Variant' })).toBeVisible();
	await expect(preview.getByRole('group', { name: 'State' })).toBeVisible();
	await expect(preview.getByRole('group', { name: 'Size' })).toBeVisible();
	await expect(page.locator('#pengaturan')).toHaveCount(0);
	await preview.getByRole('button', { name: 'Simpan (outline)', exact: true }).click();
	await preview.getByLabel('Text', { exact: true }).fill('Kirim');
	const disabled = preview.getByRole('button', { name: 'Kirim (disabled)', exact: true });
	await expect(disabled).toBeDisabled();
	await expect(disabled).toHaveClass(/nu-btn-outline/);
	await expect(preview.getByRole('button', { name: 'Kirim (loading)' })).toHaveAttribute(
		'aria-busy',
		'true'
	);
	await expect(preview.getByRole('button', { name: 'Kirim (sm)' })).toHaveClass(/nu-btn-sm/);
	await expect(preview.getByRole('button', { name: 'Kirim (lg)' })).toHaveClass(/nu-btn-lg/);
});

test('picking a framework switches the code and the install command', async ({ page }) => {
	await page.goto('/docs/components/button', { waitUntil: 'networkidle' });
	// arrow keys move between the two tabs
	await page.getByRole('tab', { name: 'Penggunaan' }).press('ArrowRight');
	await expect(page.getByRole('tab', { name: 'Kode' })).toHaveAttribute('aria-selected', 'true');
	const code = page.getByRole('tabpanel').locator('pre');
	// React is the default
	await expect(code.nth(1)).toContainText('loading={saving}');
	await expect(code.first()).toContainText('/r/button-react.json');
	for (const [framework, platform, text] of [
		['Swift', 'swift', 'NuButton("Simpan")'],
		['Kotlin', 'kotlin', 'NuButton("Simpan", onClick']
	]) {
		await page.getByLabel('Framework').selectOption(framework);
		await expect(code.nth(1)).toContainText(text);
		await expect(code.first()).toContainText(`/r/button-${platform}.json`);
	}
	await page.getByLabel('Framework').selectOption('React');
	await expect(code.first()).toContainText('npx shadcn@latest add');
	await page.getByLabel('Package manager').selectOption({ label: 'bunx --bun' });
	await expect(code.first()).toContainText('bunx --bun shadcn@latest add');
	await page.getByRole('link', { name: 'Card', exact: true }).first().click();
	await expect(page.getByRole('tabpanel').locator('pre').nth(1)).toContainText(
		'<Card title="Aduan saya"'
	);
});

test('the sidebar filter narrows the list', async ({ page }) => {
	await page.goto('/docs/components', { waitUntil: 'networkidle' });
	const sidebar = page.getByRole('navigation', { name: 'Dokumentasi', exact: true });
	await expect(
		page.getByRole('navigation', { name: 'Halaman dokumentasi' }).getByText('Komponen')
	).toHaveAttribute('aria-current', 'page');
	await sidebar.getByLabel('Kategori komponen').selectOption('Aksi');
	await expect(sidebar.getByRole('link', { name: 'Form', exact: true })).toBeHidden();
	await sidebar.getByRole('searchbox').fill('dia');
	await expect(sidebar.getByRole('link', { name: 'Dialog' })).toBeVisible();
	await expect(sidebar.getByRole('link', { name: 'Button', exact: true })).toBeHidden();
});

test('global navigation opens with Cmd+K and navigates by keyboard', async ({ page }) => {
	await page.goto('/', { waitUntil: 'networkidle' });
	const trigger = page.getByRole('button', { name: 'Cari di situs' });
	await expect(trigger.locator('kbd')).toBeVisible();
	await trigger.focus();
	await trigger.press('Meta+k');
	const palette = page.getByRole('dialog', { name: 'Navigasi cepat' });
	const search = palette.getByRole('combobox');
	await expect(search).toBeFocused();
	const pages = palette.getByRole('option');
	await expect(pages).toHaveCount(5);
	for (const option of await pages.all()) {
		await expect(option.locator('svg[aria-hidden="true"]')).toBeVisible();
	}
	const selected = palette.getByRole('option', { selected: true });
	await expect(selected.locator('kbd')).toBeVisible();
	await pages.nth(2).hover();
	await expect(selected).toContainText('Spacing');
	await expect(search).toBeFocused();
	await search.press('ArrowUp');
	await expect(selected).toContainText('Pengantar');
	await expect(search).toHaveAttribute(
		'aria-activedescendant',
		(await selected.getAttribute('id'))!
	);
	await search.fill('button');
	await expect(
		palette
			.getByRole('option', { name: 'Button Aksi', exact: true })
			.locator('svg[aria-hidden="true"]')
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
	await expect(
		palette.getByRole('option', { selected: true }).locator('svg[aria-hidden="true"]')
	).toBeVisible();
	await search.press('Enter');
	await expect(page).toHaveURL(/\/docs\/components\/blur-text$/);
	await expect(palette).toBeHidden();
});

test('global navigation is available from the mobile header', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/docs/components/button', { waitUntil: 'networkidle' });
	const trigger = page.getByRole('button', { name: 'Cari di situs' });
	await expect(trigger.locator('kbd')).toBeHidden();
	await trigger.click();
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
	await page.goto('/', { waitUntil: 'networkidle' });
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
	await page.getByRole('link', { name: 'Mulai', exact: true }).first().click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Starnine UI');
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

test('documentation guide links to sections, the registry, Markdown and component pages', async ({
	page,
	request
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto('/docs', { waitUntil: 'networkidle' });
	const toc = page.getByRole('navigation', { name: 'Di halaman ini' });
	await toc.getByText('Instalasi').click();
	await expect(toc.getByText('Instalasi')).toHaveAttribute('aria-current', 'location');
	await expect(page.locator('#pasang code')).toHaveCount(3);
	for (const platform of ['react', 'swift', 'kotlin']) {
		await expect(page.locator('#pasang')).toContainText('/r/all-' + platform + '.json');
	}
	const sidebar = page.getByRole('navigation', { name: 'Dokumentasi', exact: true });
	await sidebar.getByText('Tema', { exact: true }).click();
	await expect(page.locator('#tema')).toBeInViewport();
	await expect(sidebar.getByText('Tema', { exact: true })).toHaveAttribute(
		'aria-current',
		'location'
	);
	const markdown = await request.get('/docs.md');
	expect(markdown.headers()['content-type']).toContain('text/markdown');
	expect(await markdown.text()).toContain('all-react.json');
	await page.getByRole('link', { name: 'Lihat Button' }).click();
	await expect(page).toHaveURL(/\/docs\/components\/button$/);
	await expect(page.getByRole('tabpanel')).toBeVisible();
});

test('mobile documentation menu closes and the chosen section clears the header', async ({
	page
}) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/docs', { waitUntil: 'networkidle' });
	await page.getByText('Menu dokumentasi').click();
	const menu = page.getByRole('navigation', { name: 'Dokumentasi', exact: true });
	await menu.getByText('Instalasi').click();
	await expect(menu).toBeHidden();
	await expect(page.locator('#pasang h2')).toBeInViewport();
	expect((await page.locator('#pasang h2').boundingBox())!.y).toBeGreaterThan(64);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
	await expect(page.getByRole('link', { name: 'Buka Markdown' })).toBeVisible();
});

test('Button deep links open the right panel on a narrow screen', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/docs/components/button#props', { waitUntil: 'networkidle' });
	await expect(page.getByRole('tab', { name: 'Kode' })).toHaveAttribute('aria-selected', 'true');
	await expect(page.getByRole('table')).toBeInViewport();
	await page.getByLabel('Framework').selectOption('Kotlin');
	await expect(page.getByRole('table')).toContainText('enabled');
	await page.getByRole('tab', { name: 'Penggunaan' }).click();
	await expect(page.locator('#pratinjau')).toBeVisible();
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('Date Picker closes on outside clicks without changing the selected date', async ({
	page
}) => {
	await page.goto('/docs/components/date-picker', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	const field = preview.getByRole('button', { name: /Tenggat tugas/ });
	const calendar = preview.getByRole('group', { name: 'Kalender' });
	for (const years of [false, true]) {
		await field.click();
		await preview.getByRole('button', { name: 'Bulan berikutnya' }).click();
		if (years) await preview.getByRole('button', { name: /Pilih tahun/ }).click();
		await expect(calendar).toBeVisible();
		await preview.click({ position: { x: 8, y: 8 } });
		await expect(calendar).toBeHidden();
		await expect(field).toHaveAttribute('aria-expanded', 'false');
		await expect(field).toContainText('17 / 01 / 2003');
	}
});

test('Date Picker navigates years without committing until a day is chosen', async ({ page }) => {
	await page.goto('/docs/components/date-picker', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	const toggle = preview.getByRole('button', { name: /Pilih tahun/ });
	const field = preview.getByRole('button', { name: /Tenggat tugas/ });
	await expect(field).toHaveAttribute('aria-expanded', 'false');
	await expect(preview.getByRole('group', { name: 'Kalender' })).toBeHidden();
	await field.click();
	await toggle.click();
	await preview.getByRole('button', { name: '12 tahun sebelumnya' }).click();
	await page.keyboard.press('Escape');
	await expect(toggle).toBeFocused();
	await toggle.click();
	await preview.getByRole('button', { name: '12 tahun berikutnya' }).click();
	await preview.getByRole('button', { name: '2016', exact: true }).click();
	await expect(toggle).toHaveText('Januari 2016');
	await expect(field).toContainText('17 / 01 / 2003');
	const next = preview.getByRole('button', { name: 'Bulan berikutnya' });
	await next.click();
	await preview.getByRole('button', { name: '29 Februari 2016' }).click();
	await expect(field).toContainText('29 / 02 / 2016');
	await expect(field).toBeFocused();
});

test('Date Picker lets visitors change month, select a date and copy its Svelte example', async ({
	page
}) => {
	await page.setViewportSize({ width: 375, height: 850 });
	await page.goto('/docs/components/date-picker', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	await expect(preview).toHaveCSS('background-color', 'rgb(248, 248, 248)');
	await expect(preview).toHaveCSS('background-image', 'none');
	const panelHeight = (await preview.boundingBox())?.height;
	await preview.getByRole('button', { name: /Tenggat tugas/ }).click();
	await preview.getByRole('button', { name: 'Bulan berikutnya' }).click();
	expect((await preview.boundingBox())?.height).toBe(panelHeight);
	await preview.getByRole('button', { name: '12 Februari 2003', exact: true }).click();
	await expect(preview.getByRole('button', { name: /Tenggat tugas/ })).toContainText(
		'12 / 02 / 2003'
	);
	await expect(preview.getByRole('group', { name: 'Kalender' })).toBeHidden();
	expect((await preview.boundingBox())?.height).toBe(panelHeight);
	await expect(preview.getByRole('button', { name: 'Ulangi' })).toHaveCount(0);
	await page.getByRole('tab', { name: 'Kode' }).click();
	await expect(page.getByLabel('Framework')).toHaveValue('Svelte');
	await expect(page.locator('#pasang pre')).toContainText('/r/date-picker.json');
	await expect(page.locator('#contoh pre')).toContainText('DatePicker.svelte');
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
});

test('component guides keep the active section and support effect search', async ({ page }) => {
	await page.goto('/docs/components/form#contoh', { waitUntil: 'networkidle' });
	await expect(page.getByRole('tab', { name: 'Kode' })).toHaveAttribute('aria-selected', 'true');
	await page.getByRole('tab', { name: 'Penggunaan' }).click();
	await page.locator('#pratinjau').getByLabel('Nomor WhatsApp').fill('081234567890');
	await expect(page.locator('#pratinjau').getByLabel('Nomor WhatsApp')).toHaveValue(
		'8123 4567 890'
	);
	const sidebar = page.locator('.guide-layout > aside');
	await sidebar.getByRole('searchbox').fill('blur text');
	await sidebar.getByRole('link', { name: 'Blur Text', exact: true }).click();
	await expect(page.locator('h1')).toHaveText('Blur Text');
	await expect(sidebar.getByRole('link', { name: 'Blur Text', exact: true })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await expect(page.locator('#pratinjau .demo .blur-text')).toBeVisible();
	await page.getByRole('tab', { name: 'Kode' }).click();
	await expect(page.locator('#pasang pre')).toContainText('/r/blur-text.json');
});

test('Hero Section keeps the selected layout in the preview, code and Markdown', async ({
	page
}) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/docs/components', { waitUntil: 'networkidle' });
	const catalog = page.getByRole('main');
	await expect(catalog.locator('.nu-hero-split img')).toBeVisible();
	await catalog.getByRole('link', { name: 'Hero Section', exact: true }).click();
	const preview = page.locator('#pratinjau');
	const gallery = page.locator('#pilihan');
	await expect(gallery.getByRole('link')).toHaveCount(12);
	await preview.getByText('Lihat rute').click();
	await expect(preview.getByText(/Balai desa/)).toBeVisible();
	await preview.getByRole('link', { name: 'Layout sebelumnya' }).click();
	await expect(preview.locator('.nu-hero-banner')).toBeVisible();
	await preview.getByRole('link', { name: 'Layout berikutnya' }).click();
	await expect(preview.locator('.nu-hero-split')).toBeVisible();
	await preview.getByRole('button', { name: 'Ponsel' }).click();
	await expect(preview.locator('.nu-hero')).toHaveCSS('width', '375px');
	await gallery.getByRole('link', { name: 'Ilustrasi kiri' }).click();
	await expect(preview.getByRole('img', { name: 'Laptop terbuka' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Buka Markdown' })).toHaveAttribute(
		'href',
		/hero-section\.md\?layout=reverse$/
	);
	await preview.getByRole('link', { name: 'Lihat kode' }).click();
	await expect(page.locator('#pasang pre')).toContainText('/r/illustration-react.json');
	await expect(page.locator('#props pre')).toContainText('media?: ReactNode');
	await expect(page.locator('#contoh pre')).toContainText('layout="reverse"');
	await page.getByLabel('Framework').selectOption('Svelte');
	await expect(page.locator('#pasang pre')).toContainText('/r/hero-section.json');
	await expect(page.locator('#contoh pre')).toContainText('Illustration.svelte');
	await expect(page.locator('#props pre')).toContainText('media?: Snippet');
	await page.getByLabel('Layout hero').selectOption('search');
	await expect(page.locator('#contoh pre')).toContainText('layout="search"');
	await expect(page.locator('#pasang pre')).not.toContainText('/r/illustration.json');
	await page.getByRole('tab', { name: 'Penggunaan' }).click();
	await expect(page).toHaveURL(/hero-section\?layout=search$/);
	await preview.getByRole('searchbox').fill('email');
	await expect(preview.getByRole('status')).toContainText('Mengganti alamat email');
	await expect(preview.getByRole('status')).not.toContainText('Mengubah kata sandi');
});

test('Hero Section opens a shared layout on a phone and validates the example form', async ({
	page
}) => {
	await page.setViewportSize({ width: 360, height: 800 });
	await page.goto('/docs/components/hero-section?layout=form', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	const email = preview.getByLabel('Alamat email');
	const submit = preview.getByRole('button', { name: 'Berlangganan' });
	await email.fill('email');
	await submit.click();
	await expect(email).toBeFocused();
	await email.fill('contoh@example.org');
	await submit.click();
	await expect(preview.getByRole('status')).toContainText('tidak disimpan');
	await preview.getByRole('button', { name: 'Coba lagi' }).click();
	await expect(email).toHaveValue('');
	await page.locator('#pilihan').getByRole('link', { name: 'Galeri' }).click();
	await expect(preview.getByRole('img')).toHaveCount(3);
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test('Navbar adapts to its container and restores focus on Escape', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto('/docs/components/navbar', { waitUntil: 'networkidle' });
	const nav = page.locator('#pratinjau .nu-navbar');
	const toggle = nav.getByRole('button', { name: 'Menu' });
	const active = nav.getByRole('link', { name: 'Komponen' });
	await expect(active).toHaveAttribute('aria-current', 'page');
	await expect(toggle).toBeHidden();
	await page.setViewportSize({ width: 375, height: 800 });
	await expect(active).toBeHidden();
	await toggle.click();
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	await expect(active).toBeVisible();
	const more = nav.getByRole('button', { name: 'Lainnya' });
	await more.press('ArrowUp');
	await expect(nav.getByRole('menuitem', { name: 'Pedoman brand' })).toBeFocused();
	await page.keyboard.press('Escape');
	await expect(more).toBeFocused();
	await expect(toggle).toHaveAttribute('aria-expanded', 'true');
	await more.press('Escape');
	await expect(toggle).toBeFocused();
	await expect(toggle).toHaveAttribute('aria-expanded', 'false');
	await toggle.click();
	await active.click();
	await expect(page).toHaveURL(/\/docs\/components\/?$/);
});

test('Dropdown toggles, wraps keyboard focus and dismisses outside', async ({ page }) => {
	await page.goto('/docs/components/dropdown', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	const trigger = preview.getByRole('button', { name: 'Sumber daya' });
	const menu = preview.getByRole('menu');
	await trigger.click();
	await expect(menu).toBeVisible();
	await trigger.click();
	await expect(menu).toBeHidden();
	await trigger.press('ArrowDown');
	await page.keyboard.press('Shift+Tab');
	await expect(menu).toBeHidden();
	await trigger.press('ArrowDown');
	await expect(menu.getByRole('menuitem').first()).toBeFocused();
	await page.keyboard.press('ArrowUp');
	await expect(menu.getByRole('menuitem').last()).toBeFocused();
	await page.keyboard.press('Home');
	await expect(menu.getByRole('menuitem').first()).toBeFocused();
	await page.getByRole('heading', { level: 1 }).click();
	await expect(trigger).toHaveAttribute('aria-expanded', 'false');
	await trigger.click();
	await menu.getByRole('menuitem', { name: 'Spasi' }).click();
	await expect(page).toHaveURL(/\/docs\/spacing\/?$/);
});

test('preview panels share Button styling and a copy action at both widths', async ({ page }) => {
	for (const slug of ['button', 'badge', 'select', 'hero-section', 'blur-text']) {
		await page.goto('/docs/components/' + slug);
		const panel = page.locator('#panel-preview .preview-panel');
		await expect(panel).toHaveCSS('background-color', 'rgb(248, 248, 248)');
		await expect(panel).toHaveCSS('border-radius', '4px');
		await expect(panel.getByRole('button', { name: 'Copy for AI' })).toBeVisible();
		for (const width of [1440, 375]) {
			await page.setViewportSize({ width, height: 900 });
			await expect(panel).toHaveCSS('padding-left', width === 375 ? '16px' : '24px');
			expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth), slug).toBe(true);
		}
	}
});

test('Dropdown previews expose variants, sizes, states and reversible file actions', async ({
	page
}) => {
	await page.goto('/docs/components/dropdown', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	await expect(preview.getByRole('group', { name: 'Variant' }).getByRole('button')).toHaveCount(4);
	const sizes = preview.getByRole('group', { name: 'Size' }).getByRole('button');
	for (const [i, h] of [32, 40, 48].entries())
		await expect(sizes.nth(i)).toHaveCSS('height', h + 'px');
	await expect(preview.getByRole('button', { name: 'Ekspor' })).toBeDisabled();
	await preview.getByRole('button', { name: 'Dokumentasi' }).click();
	await expect(preview.getByRole('menuitem', { name: 'Dropdown' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await preview.getByRole('button', { name: 'Katalog' }).click();
	await expect(preview.getByRole('menuitem', { name: 'Template' })).toBeDisabled();
	await page.keyboard.press('ArrowDown');
	await expect(preview.getByRole('menuitem', { name: 'Spasi' })).toBeFocused();
	await page.keyboard.press('Escape');
	await page.setViewportSize({ width: 375, height: 840 });
	const actions = preview.getByRole('button', { name: 'Aksi dokumen' });
	for (const [action, status] of [
		['Sematkan', 'Disematkan'],
		['Arsipkan', 'Diarsipkan'],
		['Pulihkan', 'Disematkan'],
		['Lepas sematan', 'Aktif']
	]) {
		await actions.click();
		const menu = preview.getByRole('menu');
		const box = await menu.boundingBox();
		expect(box!.x + box!.width).toBeLessThanOrEqual(375);
		await menu.getByRole('menuitem', { name: action }).click();
		await expect(preview.getByRole('status')).toHaveText(status);
		await expect(actions).toBeFocused();
	}
	await page.getByRole('tab', { name: 'Kode' }).click();
	await page.getByLabel('Framework').selectOption('Svelte');
	await expect(page.locator('#contoh pre')).toContainText('Sematkan');
});

test('Avatar previews switch photos and retain initials when images fail', async ({ page }) => {
	await page.goto('/docs/components/avatar', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	const photo = preview
		.getByRole('group', { name: 'Varian' })
		.getByRole('img', { name: 'Raka Putra' });
	await expect(photo.locator('img')).toBeVisible();
	await expect(preview.getByRole('img', { name: 'Ayu Lestari, Pergi' })).toHaveText('AL');
	const portraits = preview.getByRole('group', { name: 'Status' }).locator('img[data-loaded]');
	await expect(portraits).toHaveCount(4);
	const sizes = preview.getByRole('group', { name: 'Ukuran' }).getByRole('img');
	for (const [i, size] of [24, 32, 40, 48, 64].entries())
		await expect(sizes.nth(i)).toHaveCSS('width', size + 'px');
	const user = preview.locator('.profile .nu-avatar');
	await page.setViewportSize({ width: 375, height: 840 });
	expect(await preview.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
	await preview.getByRole('button', { name: 'Pakai inisial' }).click();
	await expect(portraits).toHaveCount(0);
	await expect(user).toHaveText('RP');
	await expect(sizes).toHaveText(['RP', 'RP', 'RP', 'RP', 'RP']);
	await expect(user.locator('img')).toHaveCount(0);
	await preview.getByRole('button', { name: 'Pakai foto' }).click();
	await expect(user.locator('img')).toBeVisible();
	await page.route('**/avatars/raka.webp', (route) => route.abort());
	await page.reload({ waitUntil: 'networkidle' });
	await expect(photo.locator('img')).toBeHidden();
	await expect(photo).toHaveText('RP');
});

test('Illustration shows all six variants on desktop and mobile', async ({ page }) => {
	await page.goto('/docs/components/illustration');
	const figures = page.locator('#pratinjau .nu-illustration');
	await expect(figures).toHaveCount(6);
	for (const width of [1440, 390]) {
		await page.setViewportSize({ width, height: 900 });
		for (const figure of await figures.all()) await expect(figure).toBeVisible();
	}
});

test('Texture previews the star pattern and ships its Svelte example', async ({ page }) => {
	await page.goto('/docs/components/texture', { waitUntil: 'networkidle' });
	const preview = page.locator('#pratinjau');
	const texture = preview.locator('.nu-texture');
	await expect(texture.locator('canvas')).toBeVisible();
	for (const [name, color] of [
		['Pasir', 'rgb(252, 245, 231)'],
		['Hutan', 'rgb(7, 59, 50)'],
		['Mint', 'rgb(239, 247, 243)']
	]) {
		await preview.getByRole('button', { name }).click();
		await expect(texture).toHaveCSS('background-color', color);
	}
	await preview.getByRole('slider').press('ArrowRight');
	await expect(preview.locator('output')).toHaveText('112 px');
	await preview.getByRole('button', { name: 'Jeda' }).click();
	await preview.getByRole('button', { name: 'Lanjutkan' }).click();
	await page.getByRole('tab', { name: 'Kode' }).click();
	await expect(page.locator('#pasang pre')).toContainText('/r/star-texture.json');
	await expect(page.locator('#contoh pre')).toContainText('StarTexture.svelte');
});

test('Texture sidebar links to five independent previews and install commands', async ({
	page
}) => {
	await page.goto('/docs/components/star-texture', { waitUntil: 'networkidle' });
	const sidebar = page.locator('.guide-layout > aside');
	await expect(sidebar.getByRole('heading', { name: 'Texture', exact: true })).toBeVisible();
	for (const [name, shape] of [
		['Honeycomb', 'hexagon'],
		['Diamond', 'diamond'],
		['Grid', 'square'],
		['Dots', 'dot'],
		['Star', 'star']
	]) {
		const link = sidebar.getByRole('link', { name: name + ' Texture', exact: true });
		await link.click();
		await expect(link).toHaveAttribute('aria-current', 'page');
		const pattern = page.locator('#pratinjau .nu-texture');
		await expect(pattern).toHaveAttribute('data-shape', shape);
		await expect(pattern.locator('canvas')).toBeVisible();
		expect(
			await pattern.evaluate((node) => {
				const panel = node.closest('#pratinjau')!;
				return node.clientWidth === panel.clientWidth && node.clientHeight === panel.clientHeight;
			})
		).toBe(true);
		await page.getByRole('tab', { name: 'Kode' }).click();
		await expect(page.locator('#pasang pre')).toContainText(
			'/r/' + name.toLowerCase() + '-texture.json'
		);
		await expect(page.locator('#contoh pre')).toContainText(name + 'Texture.svelte');
		await page.getByRole('tab', { name: 'Penggunaan' }).click();
	}
});

test('quick navigation previews only the matching texture backgrounds', async ({ page }) => {
	await page.goto('/docs/components/star-texture', { waitUntil: 'networkidle' });
	await page.keyboard.press('Control+k');
	const palette = page.getByRole('dialog', { name: 'Navigasi cepat' });
	const search = palette.getByRole('combobox');
	await search.fill('texture');
	await expect(palette.locator('.nu-texture canvas')).toHaveCount(5);
	await search.fill('dia');
	await expect(palette.locator('.nu-texture')).toHaveCount(1);
	await search.press('ArrowDown');
	await expect(
		palette.getByRole('option', { selected: true }).locator('.nu-texture')
	).toHaveAttribute('data-shape', 'diamond');
	await search.press('Enter');
	await expect(page).toHaveURL(/\/docs\/components\/diamond-texture\/$/);
});
