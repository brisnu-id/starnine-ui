import { expect, it } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Chart from './Chart.svelte';
import ContributionChart from './ContributionChart.svelte';
import PieChart from './PieChart.svelte';

const data = [
	{ label: 'Sen', value: 30 },
	{ label: 'Sel', value: 70 }
];
const props = { label: 'Kunjungan', data, duration: 0 };

it('exposes values by keyboard and switches chart types without motion', async () => {
	const { container, rerender } = await render(Chart, props);
	const slider = container.querySelector('input')!;
	slider.focus();
	await userEvent.keyboard('{ArrowRight}');
	expect(slider.getAttribute('aria-valuetext')).toBe('Sel, 70');
	expect(container.querySelector('output')?.textContent).toContain('70');
	await userEvent.keyboard('{Escape}');
	expect(container.querySelector('output')).toBeNull();
	await rerender({ type: 'bar' });
	expect(container.querySelectorAll('rect')).toHaveLength(2);
	await rerender({ type: 'donut' });
	expect(container.querySelectorAll('path')).toHaveLength(2);
	expect(container.querySelector('.total')?.textContent).toBe('100');
});

it('handles empty, invalid and signed values', async () => {
	const { container, rerender } = await render(Chart, { ...props, data: [] });
	expect(container.textContent).toContain('Belum ada data');
	await rerender({
		type: 'bar',
		data: [{ label: 'A', value: -5 }, ...data, { label: 'B', value: NaN }]
	});
	expect(container.querySelectorAll('rect')).toHaveLength(3);
	expect(container.innerHTML).not.toContain('NaN');
	await rerender({ type: 'donut' });
	expect(container.textContent).toContain('nonnegatif');
});

it('finishes an interrupted animation on the newest data', async () => {
	const { container, rerender } = await render(Chart, { ...props, type: 'donut', duration: 100 });
	await rerender({ data: [{ label: 'Sen', value: 10 }] });
	await rerender({ data: [{ label: 'Sen', value: 43 }] });
	await expect.poll(() => container.querySelector('.total')?.textContent).toBe('43');
});

it('aggregates dates across leap day, excludes old data and counts streaks', async () => {
	const { container, rerender } = await render(ContributionChart, {
		duration: 0,
		endDate: '2024-03-01',
		data: [
			{ date: '2023-01-01', value: 99 },
			{ date: '2024-02-28', value: 1 },
			{ date: '2024-02-29', value: 3 },
			{ date: '2024-02-29', value: 4 },
			{ date: '2024-03-01', value: 2 }
		]
	});
	expect(container.querySelector('h3')?.textContent).toContain('10 kontribusi');
	expect(container.querySelector('canvas')).toBeTruthy();
	expect(container.querySelectorAll('svg path')).toHaveLength(6);
	expect(container.querySelectorAll('*').length).toBeLessThan(100);
	const input = container.querySelector('input')!;
	input.focus();
	await userEvent.keyboard('{ArrowLeft}');
	expect(input.getAttribute('aria-valuetext')).toContain('29 Feb · 7');
	input.blur();
	expect(Array.from(container.querySelectorAll('strong'), (el) => el.textContent)).toEqual([
		'7',
		'3',
		'3',
		'3'
	]);
	await rerender({ endDate: '2024-03-02', view: 'calendar' });
	expect(container.querySelectorAll('svg')).toHaveLength(1);
	expect(container.querySelectorAll('strong')[3].textContent).toBe('0');
});

it('selects pie slices through the legend and adapts to a semicircle', async () => {
	const { container, rerender } = await render(PieChart, props);
	const first = container.querySelector('button')!;
	first.click();
	await expect.poll(() => first.getAttribute('aria-pressed')).toBe('true');
	await rerender({ variant: 'semi' });
	expect(container.querySelector('svg')?.textContent).toContain('Sen');
	expect(container.querySelectorAll('path')).toHaveLength(2);
	await rerender({ data: [{ label: 'A', value: 0 }] });
	expect(container.querySelector('[role=status]')).toBeTruthy();
});
