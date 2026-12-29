import { expect, test } from 'vitest';
import { elevation } from './land';

test.each([
	['Kalimantan', 0, 114, true],
	['Jawa', -7.3, 110, true],
	['Sahara', 23, 10, true],
	['Brasil', -10, -52, true],
	['Antarktika', -89.9, 0, true],
	['Samudra Pasifik', 0, -150, false],
	['Samudra Hindia', -20, 80, false],
	['Kutub Utara', 90, 0, false]
])('%s', (_, lat, lon, land) => {
	expect(elevation(lat, lon) > 0).toBe(land);
});

test('longitude wraps around', () => {
	expect(elevation(0, 114 + 360)).toBe(elevation(0, 114));
	expect(elevation(0, 114 - 720)).toBe(elevation(0, 114));
});

test('Tibet is higher than the Amazon', () => {
	expect(elevation(33, 88)).toBeGreaterThan(elevation(-4, -62) + 5);
});
