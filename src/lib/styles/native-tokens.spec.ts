import { describe, expect, it } from 'vitest';
import tokens from './tokens.css?raw';
import swift from '../swift/NuTokens.swift?raw';
import kotlin from '../kotlin/NuTokens.kt?raw';

const css = Object.fromEntries(
	[...tokens.matchAll(/--nu-([\w-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()])
);
const resolve = (value: string): string => {
	const alias = /^var\(--nu-([\w-]+)\)$/.exec(value);
	return alias ? resolve(css[alias[1]]) : value.toLowerCase();
};
/** brand500, Brand500 and InkSoft to brand-500 and ink-soft. */
const token = (name: string) => name.replace(/(?<=[a-z])(?=[A-Z0-9])/g, '-').toLowerCase();

describe('native tokens', () => {
	it.each([
		['Swift', swift, /let (\w+) = Color\(nuHex: 0x(\w{6})\)/g],
		['Kotlin', kotlin, /val (\w+) = Color\(0xFF(\w{6})\)/g]
	])('%s colours match tokens.css', (_, source, pattern) => {
		const colours = [...source.matchAll(pattern)];
		expect(colours.length).toBeGreaterThanOrEqual(30);
		for (const [, name, hex] of colours) {
			// the danger button's red is written in components.css, not tokens.css
			const expected = token(name) === 'danger' ? '#dc2626' : resolve(css[token(name)] ?? '');
			expect(`#${hex.toLowerCase()}`, name).toBe(expected);
		}
	});
});
