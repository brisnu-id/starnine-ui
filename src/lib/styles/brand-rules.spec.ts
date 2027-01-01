// The brand rules for the kit: purple only as the nu.id accent palette. The logo files are exempt.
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

it('tells purples from greens, blues and greys', () => {
	expect(['#7c4dfc', '#b211de', '#f3eeff'].map(isPurple)).toEqual([true, true, true]);
	expect(['#19b378', '#075985', '#737373'].map(isPurple)).toEqual([false, false, false]);
});

describe.each(['tokens.css', 'components.css'])('%s', (file) => {
	const css = readFileSync(new URL(file, import.meta.url), 'utf8');

	it('limits gradients to the NU.ID gradient variants', () => {
		expect(css.length).toBeGreaterThan(500);
		const selectors = [...css.matchAll(/([^{}]+)\{[^{}]*?gradient\s*\(/gi)].map((match) =>
			match[1].trim()
		);
		expect(selectors).toEqual(
			file === 'components.css'
				? [
						".nu-login[data-login-variant='gradient']",
						".nu-login[data-login-variant='gradient-motion']",
						".nu-login[data-login-variant='gradient-motion']::before",
						".nu-login[data-login-variant='gradient-motion']::after"
					]
				: []
		);
	});

	it('has purple only as --nu-accent-* steps', () => {
		const stray = css.split('\n').filter((line) => {
			const purples = (line.match(/#[0-9a-f]{6}\b/gi) ?? []).filter(isPurple);
			return purples.length > 0 && !/^\s*--nu-accent-\d+:/.test(line);
		});
		expect(stray).toEqual([]);
	});
});
