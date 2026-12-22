import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import Combobox from './Combobox';
import Dialog from './Dialog';

function mount(node: React.ReactNode) {
	const container = document.body.appendChild(document.createElement('div'));
	const root = createRoot(container);
	root.render(node);
	return () => {
		root.unmount();
		container.remove();
	};
}

describe('React components', () => {
	it('searches and picks a Combobox option with the keyboard', async () => {
		const picked: string[] = [];
		const unmount = mount(
			createElement(Combobox, {
				options: [
					{ value: 'aceh', label: 'Aceh', group: 'Sumatera' },
					{ value: 'bali', label: 'Bali', group: 'Bali' },
					{ value: 'banten', label: 'Banten', group: 'Jawa' }
				],
				onChange: (value: string) => picked.push(value)
			})
		);
		await page.getByRole('button', { name: 'Pilih' }).click();
		await page.getByRole('combobox').fill('ba');
		await userEvent.keyboard('{ArrowDown}{Enter}');
		await expect.element(page.getByRole('button', { name: 'Banten' })).toHaveFocus();
		expect(picked).toEqual(['banten']);
		unmount();
	});

	it('reports Escape on the Dialog so the caller can close it', async () => {
		let closed = 0;
		const unmount = mount(
			createElement(Dialog, {
				open: true,
				title: 'Tutup aduan?',
				onClose: () => closed++,
				children: createElement('button', null, 'Batal')
			})
		);
		await expect.element(page.getByRole('dialog')).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await expect.poll(() => closed).toBe(1);
		unmount();
	});
});
