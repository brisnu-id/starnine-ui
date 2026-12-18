import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Dialog from './Dialog.svelte';
import Field from './Field.svelte';
import Illustration from './Illustration.svelte';

type Control = { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true };

const input = createRawSnippet<[Control]>((control) => ({
	render: () => '<input />',
	setup: (node) => {
		for (const [name, value] of Object.entries(control()))
			if (value !== undefined) node.setAttribute(name, String(value));
	}
}));

describe('Field', () => {
	it('ties the label and error to the control', async () => {
		await render(Field, { label: 'Email', error: 'Wajib diisi', children: input });
		const box = page.getByLabelText('Email');
		await expect.element(box).toHaveAttribute('aria-invalid', 'true');
		await expect.element(box).toHaveAccessibleDescription('Wajib diisi');
	});
});

describe('Dialog', () => {
	it('shows as a modal only when open', async () => {
		const body = createRawSnippet(() => ({ render: () => '<p>Isi</p>' }));
		const screen = await render(Dialog, { title: 'Tutup aduan?', children: body });
		const dialog = () => document.querySelector('dialog')!;
		expect(dialog().open).toBe(false);
		await screen.rerender({ open: true });
		await expect.element(page.getByRole('dialog', { name: 'Tutup aduan?' })).toBeVisible();
		expect(dialog().matches(':modal')).toBe(true);
		await screen.rerender({ open: false });
		await expect.poll(() => dialog().open).toBe(false);
	});
});

describe('Illustration', () => {
	it.each(['identity', 'padlock', 'plug', 'lockers', 'qr', 'laptop'] as const)(
		'draws %s under its label',
		async (name) => {
			await render(Illustration, { name, label: 'Gambar' });
			const figure = page.getByRole('img', { name: 'Gambar' });
			await expect.element(figure).toBeInTheDocument();
			expect(figure.element().querySelectorAll('svg path').length).toBeGreaterThan(5);
		}
	);
});
