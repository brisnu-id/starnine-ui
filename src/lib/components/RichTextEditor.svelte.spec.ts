import '../styles/tokens.css';
import '../styles/components.css';
import { expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
import RichTextEditor from './RichTextEditor.svelte';

async function showMore() {
	const more = page.getByRole('button', { name: 'Format lainnya' });
	if (more.query()) await more.click();
}

it('formats text and sends HTML through the named field', async () => {
	const { container } = await render(RichTextEditor, { name: 'article' });
	const box = page.getByRole('textbox', { name: 'Isi artikel' });
	await box.click();
	await page.getByRole('button', { name: 'Tebal' }).click();
	await userEvent.keyboard('Halo');
	const field = container.querySelector<HTMLInputElement>('input[name=article]')!;
	await expect.poll(() => field.value).toBe('<p><strong>Halo</strong></p>');
	await page.getByRole('button', { name: 'Urungkan' }).click();
	await expect.poll(() => field.value).toBe('');
});
it('syncs external HTML and locks editing', async () => {
	const { rerender, container } = await render(RichTextEditor, {
		value: '<p>Awal</p>',
		name: 'article'
	});
	const box = page.getByRole('textbox');
	await expect.element(box).toHaveTextContent('Awal');
	await rerender({ value: '<p>Baru</p>', readonly: true });
	await expect.element(box).toHaveTextContent('Baru');
	await expect.element(box).toHaveAttribute('contenteditable', 'false');
	await rerender({ disabled: true });
	expect(container.querySelector('input')?.disabled).toBe(true);
});

it('inserts a link after validating the address', async () => {
	const { container } = await render(RichTextEditor, { name: 'article' });
	await showMore();
	await page.getByRole('button', { name: 'Tautan' }).click();
	const address = page.getByLabelText('Alamat tautan');
	await address.fill('bukan alamat');
	await page.getByRole('button', { name: 'Terapkan' }).click();
	expect(container.querySelector('a')).toBeNull();
	await address.fill('https://nu.id');
	await userEvent.keyboard('{Enter}');
	await expect.element(page.getByRole('link')).toHaveAttribute('href', 'https://nu.id');
});

it('uses Select to change headings and tracks the cursor', async () => {
	const { container } = await render(RichTextEditor, { value: '<h2>Judul awal</h2><p>Isi</p>' });
	const style = page.getByRole('combobox', { name: 'Gaya teks' });
	await expect.element(style).toHaveTextContent('Judul 2');
	await style.click();
	await page.getByRole('option', { name: 'Judul 1' }).click();
	await expect.poll(() => container.querySelector('h1')?.textContent).toBe('Judul awal');
	await page.getByText('Isi', { exact: true }).click();
	await expect.element(style).toHaveTextContent('Paragraf');
});

it('preserves the selection across typography, color and paragraph commands', async () => {
	const { container } = await render(RichTextEditor, { value: '<p>Catatan</p>', name: 'body' });
	await page.getByText('Catatan').dblClick();
	async function pick(name: string, option: string) {
		await page.getByRole('combobox', { name }).click();
		await page.getByRole('option', { name: option, exact: true }).click();
	}
	await page.getByRole('button', { name: 'Jenis huruf' }).click();
	await page.getByRole('combobox', { name: 'Cari Google Fonts…' }).fill('popp');
	await page.getByRole('option', { name: 'Poppins' }).click();
	expect(document.querySelector('link#nu-google-font-Poppins')?.getAttribute('href')).toContain(
		'fonts.googleapis.com/css2?family=Poppins'
	);
	await pick('Ukuran huruf (px)', '24');
	await page.getByRole('button', { name: 'Warna teks' }).click();
	await page.getByRole('button', { name: '#1d4ed8' }).click();
	await page.getByRole('button', { name: 'Stabilo' }).click();
	await page.getByRole('button', { name: '#fef08a' }).click();
	await showMore();
	await page.getByRole('button', { name: 'Rata tengah' }).click();
	await pick('Spasi baris', '1.5');
	const field = container.querySelector<HTMLInputElement>('input[name=body]')!;
	for (const style of [
		'font-family: Poppins',
		'font-size: 24px',
		'color:',
		'background-color:',
		'line-height: 1.5',
		'text-align: center'
	])
		expect(field.value).toContain(style);
	await page.getByRole('button', { name: 'Hapus format' }).click();
	await expect.poll(() => field.value).toBe('<p>Catatan</p>');
});

it('loads Google fonts in saved HTML once and ignores unknown families', async () => {
	const { rerender } = await render(RichTextEditor, {
		readonly: true,
		value: '<p><span style="font-family: Lato">Baca</span></p>'
	});
	const links = () =>
		Array.from(document.querySelectorAll<HTMLLinkElement>('link[id^="nu-google-font-"]')).map(
			(link) => link.id
		);
	expect(links()).toContain('nu-google-font-Lato');
	await rerender({
		value:
			'<p><span style="font-family: Lato">Lagi</span><span style="font-family: Unknown">!</span><span style="font-family: Roboto">Teks</span></p>'
	});
	expect(links().filter((id) => id === 'nu-google-font-Lato')).toHaveLength(1);
	expect(links()).toContain('nu-google-font-Roboto');
	expect(links()).not.toContain('nu-google-font-Unknown');
});

function clipboardImage() {
	const canvas = document.createElement('canvas');
	canvas.width = 160;
	canvas.height = 80;
	const png = atob(canvas.toDataURL().split(',')[1]);
	const data = new DataTransfer();
	data.items.add(
		new File([Uint8Array.from(png, (c) => c.charCodeAt(0))], 'foto.png', { type: 'image/png' })
	);
	return new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
}
it('pastes an image, persists its size and alignment, and restores it in read-only mode', async () => {
	const { container, rerender } = await render(RichTextEditor, { name: 'article' });
	const box = page.getByRole('textbox', { name: 'Isi artikel' });
	await box.click();
	box.element().dispatchEvent(clipboardImage());
	const photo = page.getByRole('img', { name: 'foto' });
	await expect.element(photo).toBeVisible();
	await photo.click();
	await page.getByRole('button', { name: '50%' }).click();
	await page.getByRole('button', { name: 'Rata kanan' }).click();
	const input = container.querySelector<HTMLInputElement>('input[name=article]')!;
	const html = input.value;
	expect(html).toContain('data:image/png;base64,');
	expect(html).toContain('data-align="right"');
	expect(html).toMatch(/width="[1-9]\d*"/);
	expect(container.querySelectorAll('[data-resize-handle]')).toHaveLength(4);
	await page.getByRole('button', { name: 'Hapus gambar' }).click();
	await expect.element(photo).not.toBeInTheDocument();
	await rerender({ value: html, readonly: true });
	await expect.element(photo).toHaveAttribute('data-align', 'right');
	await expect.element(photo).toHaveStyle({ width: html.match(/width="(\d+)"/)![1] + 'px' });
	box.element().dispatchEvent(clipboardImage());
	expect(input.value).toBe(html);
});
