import '../styles/components.css';
import { createRawSnippet } from 'svelte';
import { describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import Breadcrumbs from './Breadcrumbs.svelte';
import Combobox from './Combobox.svelte';
import Select from './Select.svelte';
import Tooltip from './Tooltip.svelte';
import Dialog from './Dialog.svelte';
import Field from './Field.svelte';
import HeroSection from './HeroSection.svelte';
import Illustration from './Illustration.svelte';

type Control = { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true };

const input = createRawSnippet<[Control]>((control) => ({
	render: () => '<input />',
	setup: (node) => {
		for (const [name, value] of Object.entries(control()))
			if (value !== undefined) node.setAttribute(name, String(value));
	}
}));

describe('Tooltip', () => {
	it('links the description, flips at the top edge, and closes on Escape', async () => {
		await render(Tooltip, {
			text: 'Hanya anggota tim',
			children: createRawSnippet(() => ({ render: () => '<span>Akses</span>' }))
		});
		const button = page.getByRole('button', { name: 'Akses' });
		const trigger = button.element() as HTMLButtonElement;
		const tip = document.getElementById(trigger.getAttribute('aria-describedby')!)!;
		expect(tip.getAttribute('role')).toBe('tooltip');
		expect(tip.matches(':popover-open')).toBe(false);
		await userEvent.keyboard('{Tab}');
		await expect.element(button).toHaveFocus();
		expect(tip.matches(':popover-open')).toBe(true);
		expect(tip.dataset.side).toBe('bottom');
		await userEvent.keyboard('{Escape}');
		expect(tip.matches(':popover-open')).toBe(false);
		await expect.element(button).toHaveFocus();
	});
});

describe('Breadcrumbs', () => {
	it('expands and collapses long breadcrumbs from the keyboard', async () => {
		await render(Breadcrumbs, {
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
		});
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
	});

	it('links ancestors and marks only the final label as current, even with a URL', async () => {
		await render(Breadcrumbs, {
			items: [
				{ label: 'Beranda', href: '/' },
				{ label: 'Layanan' },
				{ label: 'Aduan', href: '/aduan' }
			]
		});
		const nav = page.getByRole('navigation', { name: 'Jejak navigasi' });
		await expect.element(nav.getByRole('link')).toHaveAttribute('href', '/');
		expect(nav.getByRole('listitem').elements()).toHaveLength(3);
		expect(nav.element().querySelectorAll('[aria-current]')).toHaveLength(1);
		await expect.element(nav.getByText('Aduan')).toHaveAttribute('aria-current', 'page');
	});

	it('omits the navigation landmark for an empty path', async () => {
		await render(Breadcrumbs, { items: [] });
		await expect.element(page.getByRole('navigation')).not.toBeInTheDocument();
	});
});

describe('Field', () => {
	it('ties the label and error to the control', async () => {
		await render(Field, { label: 'Email', error: 'Wajib diisi', children: input });
		const box = page.getByLabelText('Email');
		await expect.element(box).toHaveAttribute('aria-invalid', 'true');
		await expect.element(box).toHaveAccessibleDescription('Wajib diisi');
	});
});

describe('Select', () => {
	it('keeps disabled options visible but skips them on click and keyboard navigation', async () => {
		await render(Select, {
			'aria-label': 'Aplikasi',
			options: [
				{ value: 'a', label: 'A' },
				{ value: 'b', label: 'B', disabled: true },
				{ value: 'c', label: 'C' }
			]
		});
		const trigger = page.getByRole('combobox', { name: 'Aplikasi' });
		await trigger.click();
		const disabled = page.getByRole('option', { name: 'B' });
		await expect.element(disabled).toHaveAttribute('aria-disabled', 'true');
		disabled.element().dispatchEvent(new MouseEvent('click', { bubbles: true }));
		await expect.element(trigger).toHaveAttribute('aria-expanded', 'true');
		await userEvent.keyboard('{ArrowDown}{Enter}');
		await expect.element(trigger).toHaveTextContent('C');
	});
});

describe('Combobox', () => {
	const options = ['Jawa Barat', 'Jawa Tengah', 'Jawa Timur'].map((label) => ({
		value: label.toLowerCase(),
		label
	}));

	it('opens a search box, filters, and picks with the keyboard', async () => {
		await render(Combobox, { options, 'aria-label': 'Wilayah', name: 'wilayah' });
		const trigger = page.getByRole('button', { name: 'Wilayah' });
		await expect.element(trigger).toHaveTextContent('Pilih');
		await trigger.click();
		const search = page.getByRole('combobox', { name: 'Cari…' });
		await expect.element(search).toHaveFocus();
		await search.fill('jawa t');
		await expect.poll(() => page.getByRole('option').elements().length).toBe(2);
		await userEvent.keyboard('{ArrowDown}{Enter}');
		await expect.element(trigger).toHaveTextContent('Jawa Timur');
		await expect.element(trigger).toHaveFocus();
		await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
		expect(document.querySelector<HTMLInputElement>('input[name="wilayah"]')!.value).toBe(
			'jawa timur'
		);
	});

	it('lists options under their group, and searches group names too', async () => {
		const grouped = [
			{ value: 'aceh', label: 'Aceh', group: 'Sumatera' },
			{ value: 'bali', label: 'Bali' },
			{ value: 'riau', label: 'Riau', group: 'Sumatera' },
			{ value: 'banten', label: 'Banten', group: 'Jawa' }
		];
		await render(Combobox, { options: grouped, 'aria-label': 'Wilayah' });
		await page.getByRole('button', { name: 'Wilayah' }).click();
		const sumatera = page.getByRole('group', { name: 'Sumatera' });
		await expect.element(sumatera).toBeVisible();
		expect(
			sumatera
				.getByRole('option')
				.elements()
				.map((option) => option.textContent?.trim())
		).toEqual(['Aceh', 'Riau']);
		await page.getByRole('combobox').fill('sumatera');
		await expect.poll(() => page.getByRole('option').elements().length).toBe(2);
		// the keyboard follows the screen order: Aceh, Riau
		await userEvent.keyboard('{ArrowDown}{Enter}');
		await expect.element(page.getByRole('button', { name: 'Wilayah' })).toHaveTextContent('Riau');
	});

	it('says so when nothing matches, and Escape keeps the choice', async () => {
		await render(Combobox, { options, value: 'jawa barat', 'aria-label': 'Wilayah' });
		const trigger = page.getByRole('button', { name: 'Wilayah' });
		await trigger.click();
		await page.getByRole('combobox').fill('xyz');
		await expect.element(page.getByText('Tidak ditemukan')).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
		await expect.element(trigger).toHaveTextContent('Jawa Barat');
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

describe('HeroSection', () => {
	it('centers the main title by default and accepts actions and media in a split layout', async () => {
		const hero = await render(HeroSection, { title: 'Wisata desa' });
		await expect.element(page.getByRole('heading', { level: 1 })).toHaveTextContent('Wisata desa');
		expect(document.querySelector('.nu-hero-centered')).not.toBeNull();
		expect(document.querySelector('.nu-hero-media')).toBeNull();
		await hero.rerender({
			layout: 'split',
			heading: 'h2',
			actions: createRawSnippet(() => ({ render: () => '<button>Daftar</button>' })),
			media: createRawSnippet(() => ({ render: () => '<p>Rute</p>' }))
		});
		await expect.element(page.getByRole('heading', { level: 2 })).toBeVisible();
		await expect.element(page.getByRole('button', { name: 'Daftar' })).toBeVisible();
		expect(document.querySelector('.nu-hero-split .nu-hero-media')?.textContent).toBe('Rute');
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
