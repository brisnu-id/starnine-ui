// The two brand rules for the kit: no gradient, no purple. The logo files are exempt.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

function isPurple(hex: string) {
	const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
	const max = Math.max(r, g, b);
	const delta = max - Math.min(r, g, b);
	if (max === 0 || delta / max < 0.05) return false; // greys
	const sector =
		max === r ? ((g - b) / delta + 6) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
	return sector * 60 > 245 && sector * 60 < 330;
}

it('tells the removed purples from greens, blues and greys', () => {
	expect(['#7c4dfc', '#b211de', '#f3eeff'].map(isPurple)).toEqual([true, true, true]);
	expect(['#19b378', '#075985', '#737373'].map(isPurple)).toEqual([false, false, false]);
});

describe.each(['tokens.css', 'components.css'])('%s', (file) => {
	const css = readFileSync(new URL(file, import.meta.url), 'utf8');

	it('has no gradient', () => {
		expect(css.length).toBeGreaterThan(500);
		expect(css).not.toMatch(/gradient\s*\(/i);
	});

	it('has no purple', () => {
		expect((css.match(/#[0-9a-f]{6}\b/gi) ?? []).filter(isPurple)).toEqual([]);
	});
});
