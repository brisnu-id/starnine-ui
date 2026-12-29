import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import Avatar from './Avatar';
import Combobox from './Combobox';
import Dialog from './Dialog';
import Dropdown from './Dropdown';
import HeroSection from './HeroSection';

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
	it('labels an Avatar with its full name and status and shows first and last initials', async () => {
		const unmount = mount(createElement(Avatar, { name: 'Ayu Nur Lestari', status: 'busy' }));
		try {
			await expect
				.element(page.getByRole('img', { name: 'Ayu Nur Lestari, Sibuk' }))
				.toHaveTextContent('AL');
		} finally {
			unmount();
		}
	});

	it('skips disabled dropdown items and runs the selected action once', async () => {
		const actions: string[] = [];
		const unmount = mount(
			createElement(Dropdown, {
				label: 'Aksi',
				variant: 'primary',
				size: 'sm',
				iconOnly: true,
				items: [
					{ label: 'Edit', disabled: true },
					{ label: 'Salin', onSelect: () => actions.push('Salin') },
					{ label: 'Arsipkan' }
				]
			})
		);
		try {
			const trigger = page.getByRole('button', { name: 'Aksi' });
			await expect.element(trigger).toHaveClass('nu-btn-sm');
			await expect.element(trigger).toHaveClass('nu-btn-primary');
			await trigger.click();
			await expect.element(page.getByRole('menuitem', { name: 'Salin' })).toHaveFocus();
			await userEvent.keyboard('{ArrowUp}{ArrowDown}{Enter}');
			await expect.element(trigger).toHaveFocus();
			await expect.element(trigger).toHaveAttribute('aria-expanded', 'false');
			expect(actions).toEqual(['Salin']);
		} finally {
			unmount();
		}
	});

	it('renders a HeroSection with the requested heading, media and action', async () => {
		const unmount = mount(
			createElement(HeroSection, {
				layout: 'reverse',
				title: 'Wisata desa',
				heading: 'h2',
				media: createElement('p', null, 'Rute'),
				actions: createElement('button', null, 'Daftar')
			})
		);
		await expect.element(page.getByRole('heading', { level: 2 })).toHaveTextContent('Wisata desa');
		await expect.element(page.getByRole('button', { name: 'Daftar' })).toBeVisible();
		expect(document.querySelector('.nu-hero-reverse .nu-hero-media')?.textContent).toBe('Rute');
		unmount();
	});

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
