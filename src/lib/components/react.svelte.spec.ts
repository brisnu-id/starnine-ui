import '../styles/components.css';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import Avatar from './Avatar';
import Tooltip from './Tooltip';
import Breadcrumbs from './Breadcrumbs';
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
	it('opens a tooltip on hover and dismisses it on Escape', async () => {
		const unmount = mount(
			createElement(Tooltip, {
				text: 'Salin alamat',
				children: 'Salin',
				tone: 'brand',
				delay: 0
			})
		);
		try {
			const button = page.getByRole('button', { name: 'Salin' });
			await button.hover();
			const tip = page.getByRole('tooltip');
			await expect.element(tip).toHaveTextContent('Salin alamat');
			await expect.element(tip).not.toHaveAttribute('data-motion');
			await expect.element(tip).toHaveAttribute('data-tone', 'brand');
			await userEvent.keyboard('{Escape}');
			await expect.element(tip).not.toBeInTheDocument();
		} finally {
			unmount();
		}
	});

	it('expands and collapses long breadcrumbs from the keyboard', async () => {
		const unmount = mount(
			createElement(Breadcrumbs, {
				homeIcon: true,
				separator: 'slash',
				highlight: true,
				collapsible: true,
				items: [
					{ label: 'Beranda', href: '/' },
					{ label: 'Panduan', href: '/docs' },
					{ label: 'Isian' },
					{ label: 'Form' }
				]
			})
		);
		try {
			const nav = page.getByRole('navigation', { name: 'Jejak navigasi' });
			await expect.element(nav).toHaveAttribute('data-separator', 'slash');
			await expect.element(nav).toHaveAttribute('data-highlight', 'true');
			await expect.element(nav.getByRole('link', { name: 'Beranda' })).toHaveAttribute('href', '/');
			await expect.element(nav.getByRole('link', { name: 'Panduan' })).not.toBeInTheDocument();
			const home = nav.getByRole('link', { name: 'Beranda' });
			await expect.element(home).toHaveClass('nu-btn-outline');
			const toggle = nav.getByRole('button');
			await expect.element(toggle).toHaveClass('nu-btn-outline');
			await expect.element(toggle).toHaveAccessibleName('Tampilkan jalur lengkap');
			(toggle.element() as HTMLButtonElement).focus();
			await userEvent.keyboard('{Enter}');
			await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
			await expect.element(toggle).toHaveAccessibleName('Ringkas jalur');
			await expect.element(nav.getByRole('tooltip')).toHaveTextContent('Ringkas jalur');
			await expect.element(nav.getByText('Panduan')).toHaveAttribute('href', '/docs');
			await expect.element(nav.getByText('Isian')).toBeVisible();
			await userEvent.keyboard('{Enter}');
			await expect.element(toggle).toHaveFocus();
			await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
			await expect.element(nav.getByRole('link', { name: 'Panduan' })).not.toBeInTheDocument();
		} finally {
			unmount();
		}
	});

	it('supports a custom breadcrumb label and leaves the current page out of the links', async () => {
		const unmount = mount(
			createElement(Breadcrumbs, {
				label: 'Lokasi',
				items: [
					{ label: 'Beranda', href: '/' },
					{ label: 'Aduan', href: '/aduan' }
				]
			})
		);
		try {
			const nav = page.getByRole('navigation', { name: 'Lokasi' });
			await expect.element(nav.getByRole('link')).toHaveAttribute('href', '/');
			await expect.element(nav.getByText('Aduan')).toHaveAttribute('aria-current', 'page');
		} finally {
			unmount();
		}
	});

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
