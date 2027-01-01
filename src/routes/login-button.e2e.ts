import { expect, test, type Locator } from '@playwright/test';

async function expectBrandArcs(button: Locator) {
	await expect(button).toHaveCSS('opacity', '1');
	const paths = button.locator('svg path');
	await expect(paths.first()).toHaveCSS('stroke', 'rgb(178, 17, 222)');
	await expect(paths.last()).toHaveCSS('stroke', 'rgb(25, 179, 120)');
}

test('NU.ID loops colour and monochrome examples without clicking', async ({ page }) => {
	await page.goto('/docs/components/login-button');
	const preview = page.locator('#pratinjau');
	const examples = preview
		.getByRole('group', { name: 'Loading' })
		.getByRole('button', { name: 'Continue with NU.ID', exact: true });
	await expect(examples).toHaveCount(3);
	const loading = examples.first();
	const mono = examples.nth(1);
	await expect(mono).toHaveAttribute('data-login-variant', 'accent');
	await expect(loading).toHaveAttribute('data-login-variant', 'outline');
	await expect(loading).toHaveCSS('border-radius', '4px');
	await expect(loading.locator('svg')).toBeVisible();
	await expect(loading).toHaveCSS('content', 'none', { pseudo: 'before' });
	const cap = loading.locator('svg path').first();
	await expect(loading).toBeEnabled();
	await expect(mono).toBeEnabled();
	await expect(cap).toHaveCSS('stroke-width', '10px');
	await expect(loading).toHaveAttribute('aria-busy', 'true');
	await expect(loading).toBeDisabled();
	await expect(cap).toHaveCSS('stroke-width', '9px');
	await expectBrandArcs(loading);
	await expect(mono).toBeDisabled();
	await expect(mono.locator('path').first()).toHaveCSS('stroke-opacity', '0.45');
	await expect(loading).toBeEnabled();
	await expect(mono).toBeEnabled();
	await expect(cap).toHaveCSS('stroke-width', '10px');
	await expect(loading).toHaveAttribute('aria-busy', 'true');
	await expect(
		preview.getByRole('group', { name: 'Variasi' }).locator('button:enabled')
	).toHaveCount(13);
});

test('NU.ID restores each variant after a click', async ({ page }) => {
	await page.goto('/docs/components/login-button');
	const preview = page.locator('#pratinjau');
	const buttons = preview
		.getByRole('group', { name: 'Variasi' })
		.getByRole('button', { name: 'Continue with NU.ID', exact: true });
	await expect(buttons).toHaveCount(13);
	await expect(buttons.first()).toHaveAttribute('data-login-variant', 'outline');
	for (const variant of [
		'primary',
		'outline',
		'accent',
		'ghost',
		'soft',
		'dark',
		'boxed',
		'gradient'
	]) {
		const button = buttons.and(page.locator('[data-login-variant="' + variant + '"]'));
		await expect(button).toHaveAttribute('type', 'button');
		await expect(button).toHaveAttribute('data-leading-icon', '');
		await expect(button).toHaveCSS('border-radius', '4px');
		const icon = button.locator('svg');
		const cap = icon.locator('path').first();
		if (variant === 'gradient') {
			await expect(button).toHaveCSS('background-image', /linear-gradient/);
			await expect(button).toHaveCSS('color', 'rgb(255, 255, 255)');
		}
		if (variant === 'boxed') {
			await expect(button).toHaveCSS('background-color', 'rgb(255, 255, 255)', {
				pseudo: 'before'
			});
			await expectBrandArcs(button);
		}
		await expect(cap).toHaveCSS('stroke-width', '10px');
		await button.click();
		await expect(button).toHaveAttribute('aria-busy', 'true');
		await expect(button).toBeDisabled();
		await expect(buttons.and(page.locator(':enabled'))).toHaveCount(12);
		await expect(icon).not.toHaveCSS('transform', 'none');
		await expect(cap).toHaveCSS('stroke-width', '9px');
		await expect(icon.locator('circle')).toHaveCount(0);
		if (['primary', 'accent', 'dark', 'soft', 'gradient'].includes(variant)) {
			const color = await button.evaluate((el) => getComputedStyle(el).color);
			await expect(cap).toHaveCSS('stroke', color);
			await expect(icon.locator('path').last()).toHaveCSS('stroke', color);
			await expect(cap).toHaveCSS('stroke-opacity', '0.45');
		} else {
			await expectBrandArcs(button);
		}
		await expect(button).toBeEnabled();
		await expect(cap).toHaveCSS('stroke-width', '10px');
		await expect(icon).toHaveCSS('transform', 'none');
		await expect(preview).not.toContainText('Simulasi selesai');
	}
});

test('NU.ID variants can load independently', async ({ page }) => {
	await page.goto('/docs/components/login-button');
	const variants = page.getByRole('group', { name: 'Variasi' });
	const outline = variants.locator('[data-login-variant="outline"][data-leading-icon]');
	const primary = variants.locator('[data-login-variant="primary"]');
	await outline.click();
	await expect(primary).toBeEnabled();
	await primary.click();
	await expect(variants.locator('button[aria-busy="true"]')).toHaveCount(2);
	await expect(variants.locator('button:enabled')).toHaveCount(11);
	await expect(variants.locator('button:enabled')).toHaveCount(13);
});

test('NU.ID keeps both loading arcs still with reduced motion', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/docs/components/login-button');
	const examples = page
		.getByRole('group', { name: 'Loading' })
		.getByRole('button', { name: 'Continue with NU.ID' });
	const example = examples.first();
	await expect(examples.last().locator('svg').first()).toHaveCSS('transform', 'none');
	await expect(examples.last().locator('.nu-login-border rect').first()).toHaveCSS(
		'animation-name',
		'none'
	);
	await expect(example.locator('svg')).toHaveCSS('transform', 'none');
	await expect(example.locator('path').first()).toHaveCSS('stroke-width', '9px');
	await expectBrandArcs(example);
	await expect(example.locator('path').first()).not.toHaveCSS('stroke-dasharray', 'none');
	await expect(example.locator('path').first()).toHaveCSS('transition-duration', '0s');
});

test('NU.ID rotates immediately while the original logo strokes change shape', async ({ page }) => {
	await page.goto('/docs/components/login-button');
	const button = page.locator('#pratinjau .nu-login[data-leading-icon]:enabled').first();
	const motion = await button.evaluate((el) => {
		const svg = el.querySelector('svg')!;
		const paths = Array.from(svg.querySelectorAll('path'));
		const before = paths.map((path) => getComputedStyle(path).d);
		const label = el.querySelector('span')!;
		const left = label.getBoundingClientRect().left;
		(el as HTMLButtonElement).click();
		return new Promise((resolve) => {
			requestAnimationFrame(() => {
				// Compare the same frames regardless of the browser's render speed.
				const animations = svg.getAnimations({ subtree: true });
				for (const animation of animations) animation.pause();
				function sample(ms: number) {
					for (const animation of animations) animation.currentTime = ms;
					return paths.map((path) => getComputedStyle(path).d);
				}
				const early = sample(60);
				const matrix = new DOMMatrixReadOnly(getComputedStyle(svg).transform);
				const middle = sample(250);
				const end = sample(500);
				const lengths = () =>
					paths.map((path) => parseFloat(getComputedStyle(path).strokeDasharray));
				const [purple, green] = lengths();
				const circumference = Math.PI * 43;
				const closed = [500, 655, 810, 965, 1120].every((ms) => {
					sample(ms);
					const [top, bottom] = lengths();
					return top + bottom >= circumference;
				});
				sample(1120);
				const [nextPurple, nextGreen] = lengths();
				resolve({
					rotating: matrix.b > 0,
					closed,
					tradingLength: purple > green && green > 0 && nextGreen > nextPurple && nextPurple > 0,
					morphing: paths.every(
						(path, i) =>
							path.isConnected &&
							before[i] !== early[i] &&
							early[i] !== middle[i] &&
							middle[i] !== end[i]
					),
					stable: label.getBoundingClientRect().left === left
				});
			});
		});
	});
	expect(motion).toEqual({
		rotating: true,
		closed: true,
		tradingLength: true,
		morphing: true,
		stable: true
	});
});

test('NU.ID previews three independently clickable sizes', async ({ page }) => {
	await page.goto('/docs/components/login-button');
	const sizes = page.getByRole('group', { name: 'Ukuran' }).getByRole('button');
	await expect(sizes).toHaveCount(3);
	for (const [index, height] of ['36px', '44px', '52px'].entries()) {
		await expect(sizes.nth(index)).toHaveCSS('height', height);
	}
	await expect(sizes.first()).toHaveAttribute('data-leading-icon', '');
	await sizes.first().click();
	await expect(sizes.first()).toBeDisabled();
	await expect(sizes.last()).toBeEnabled();
	await expect(page.locator('.variants button:enabled')).toHaveCount(13);
});

test('NU.ID coloured outlines keep the two-colour logo while loading', async ({ page }) => {
	await page.goto('/docs/components/login-button');
	for (const [variant, color] of [
		['outline-green', 'rgb(25, 179, 120)'],
		['outline-purple', 'rgb(106, 53, 238)']
	]) {
		const button = page.locator(`[data-login-variant="${variant}"][data-leading-icon]`);
		await expect(button).toHaveCSS('border-color', color);
		await expectBrandArcs(button);
		await button.click();
		await expect(button).toBeDisabled();
		await expect(button.locator('path').first()).toHaveCSS('stroke-width', '9px');
		await expectBrandArcs(button);
	}
});

test('NU.ID animates only the outline-motion border while busy', async ({ page }) => {
	await page.goto('/docs/components/login-button');
	const group = page.getByRole('group', { name: 'Variasi' });
	const button = group.locator('[data-login-variant="outline-motion"][data-leading-icon]');
	const border = button.locator('.nu-login-border');
	await expect(border).toHaveCSS('opacity', '0');
	await button.click();
	await expect(border).toHaveCSS('opacity', '1');
	await expect(border.locator('rect').last()).toHaveCSS('animation-play-state', 'running');
	await expectBrandArcs(button);
	await expect(group.locator('.nu-login-border')).toHaveCount(1);
	await expect(border).toHaveCSS('opacity', '0');
});

test('NU.ID draws both outline strokes before the border starts its full loop', async ({
	page
}) => {
	await page.goto('/docs/components/login-button');
	const button = page.locator('.variants [data-login-variant="outline-motion"][data-leading-icon]');
	const result = await button.evaluate(async (el) => {
		const border = el.querySelector('.nu-login-border')!;
		const width = el.getBoundingClientRect().width;
		(el as HTMLButtonElement).click();
		await new Promise(requestAnimationFrame);
		const effects = border.getAnimations({ subtree: true });
		effects.forEach((effect) => effect.pause());
		function sample(ms: number) {
			effects.forEach((effect) => (effect.currentTime = ms));
			return [...border.querySelectorAll('rect')].map((rect) =>
				parseFloat(getComputedStyle(rect).strokeDasharray)
			);
		}
		const early = sample(100),
			middle = sample(300),
			full = sample(680);
		return {
			growing: early.every((value, i) => value > 0 && value < middle[i]),
			covered: full[0] + full[1] >= 100,
			stable: width === el.getBoundingClientRect().width
		};
	});
	expect(result).toEqual({ growing: true, covered: true, stable: true });
});

test('NU.ID gradient-motion loops at rest and respects reduced motion', async ({ page }) => {
	await page.goto('/docs/components/login-button');
	const button = page.locator(
		'.variants [data-login-variant="gradient-motion"][data-leading-icon]'
	);
	await expect(button).toHaveCSS('animation-name', 'nu-login-flow', { pseudo: 'before' });
	await expect(button).toHaveCSS('animation-iteration-count', 'infinite', { pseudo: 'before' });
	await expect(button).toHaveCSS('animation-name', 'nu-login-shine', { pseudo: 'after' });
	await button.hover();
	await expect(button).toHaveCSS('scale', '1.18', { pseudo: 'before' });
	await button.click();
	await expect(button).toBeDisabled();
	await expect(button.locator('path').first()).toHaveCSS('stroke-opacity', '0.45');
	await expect(button).toBeEnabled();
	await page.emulateMedia({ reducedMotion: 'reduce' });
	for (const pseudo of ['before', 'after'] as const)
		await expect(button).toHaveCSS('animation-name', 'none', { pseudo });
});

test('NU.ID star-motion uses Star Texture and stops drifting for reduced motion', async ({
	page
}) => {
	await page.goto('/docs/components/login-button');
	const button = page.locator('.variants [data-login-variant="star-motion"][data-leading-icon]');
	const stars = button.locator('.nu-texture[data-shape=star]');
	await expect(stars.locator('canvas')).toBeVisible();
	await expect(stars).toHaveCSS('animation-name', 'nu-login-stars');
	await button.click();
	await expect(button).toBeDisabled();
	await expect(button.locator('path').first()).toHaveCSS('stroke-opacity', '0.45');
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await expect(stars).toHaveCSS('animation-name', 'none');
});
