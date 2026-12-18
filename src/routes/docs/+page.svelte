<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { PageHeader } from '#lib';
	import Code from './Code.svelte';
	import Toc from './Toc.svelte';
	import { installCommand, tailwindNote } from './docs';

	const imports = `import './lib/nu-ui/styles/tokens.css';
import './lib/nu-ui/styles/components.css';`;
	const theme = `:root {
	--nu-primary: var(--nu-brand-800);
	--nu-primary-hover: var(--nu-brand-900);
}`;
</script>

<svelte:head>
	<title>Pengantar · NU UI Kit</title>
</svelte:head>

<div class="grid min-w-0 grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_10rem]">
	<main class="flex min-w-0 flex-col gap-10">
		<PageHeader
			eyebrow="Dokumentasi"
			title="Pengantar"
			description="NU UI disalin ke proyekmu dan jadi milikmu, seperti shadcn. Komponen Svelte 5, plus class CSS biasa untuk React atau HTML."
		/>

		<section class="flex flex-col gap-3" id="pasang">
			<h2 class="nu-heading text-xl">Pasang</h2>
			<p class="nu-page-description">
				Jalankan di folder proyekmu. Tidak perlu <code>components.json</code> atau Tailwind.
			</p>
			<Code code={installCommand(page.url.origin, 'all')} />
			<p class="nu-page-description">Untuk React atau HTML, pasang gaya dan aturannya saja:</p>
			<Code code={installCommand(page.url.origin, 'styles')} />
		</section>

		<section class="flex flex-col gap-3" id="pakai">
			<h2 class="nu-heading text-xl">Pakai</h2>
			<p class="nu-page-description">
				Import sekali di layout utama, urutannya penting. Lalu pasang <code>class="nu-root"</code>
				di pembungkus halaman.
			</p>
			<Code code={imports} />
			<p class="nu-page-description">{tailwindNote}</p>
			<p class="nu-page-description">
				Contoh kode memakai alias <code>#lib</code> (SvelteKit 3). Di SvelteKit 2 ganti dengan
				<code>$lib</code>, tanpa SvelteKit pakai path relatif.
			</p>
		</section>

		<section class="flex flex-col gap-3" id="tema">
			<h2 class="nu-heading text-xl">Tema</h2>
			<p class="nu-page-description">
				Timpa token di stylesheet aplikasimu yang dimuat setelah <code>tokens.css</code>. Contoh ini
				menaikkan kontras tombol supaya lolos WCAG AA:
			</p>
			<Code code={theme} />
		</section>

		<section class="flex flex-col gap-3" id="ai">
			<h2 class="nu-heading text-xl">Untuk AI agent</h2>
			<p class="nu-page-description">
				<a class="nu-link" href={resolve('/llms.txt')} data-sveltekit-reload>llms.txt</a> berisi
				daftar halaman dalam Markdown. Aturan pemakaian ada di
				<a class="nu-link" href={resolve('/docs/rules.md')} data-sveltekit-reload>rules.md</a> dan
				ikut terpasang sebagai <code>NU-UI-RULES.md</code>.
			</p>
			<Code code={`${page.url.origin}${resolve('/llms.txt')}`} />
		</section>
	</main>

	<Toc
		sections={[
			['pasang', 'Pasang'],
			['pakai', 'Pakai'],
			['tema', 'Tema'],
			['ai', 'Untuk AI agent']
		]}
	/>
</div>
