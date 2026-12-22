<script lang="ts">
	import { resolve } from '$app/paths';
	import { PageHeader } from '#lib';
	import Code from './Code.svelte';
	import Toc from './Toc.svelte';
	import { tailwindNote } from './docs';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Pengantar · Design System 9</title>
</svelte:head>

<div class="min-w-0">
	<main data-reveal class="flex min-w-0 flex-col gap-10">
		<PageHeader
			eyebrow="Dokumentasi"
			title="Pengantar"
			description="NU UI disalin ke proyekmu dan jadi milikmu, seperti shadcn. Komponen untuk React, SwiftUI, dan Jetpack Compose."
		/>

		<section data-reveal class="flex flex-col gap-3" id="pasang">
			<h2 class="nu-heading text-xl">Pasang</h2>
			<p class="nu-page-description">
				Jalankan di folder proyekmu. Tidak perlu <code>components.json</code> atau Tailwind.
			</p>
			<p class="nu-page-description">React:</p>
			<Code {...data.react} />
			<p class="nu-page-description">
				SwiftUI (iOS 16+, macOS 13+). File masuk ke <code>NuUI/</code>, tambahkan ke target di
				Xcode:
			</p>
			<Code {...data.swift} />
			<p class="nu-page-description">
				Jetpack Compose (Material 3). File masuk ke <code>nu-ui/</code>, pindahkan ke source set
				aplikasi:
			</p>
			<Code {...data.kotlin} />
		</section>

		<section data-reveal class="flex flex-col gap-3" id="pakai">
			<h2 class="nu-heading text-xl">Pakai</h2>
			<p class="nu-page-description">
				Di React, import sekali di layout utama, urutannya penting. Lalu pasang <code>
					class="nu-root"
				</code>
				di pembungkus halaman.
			</p>
			<Code {...data.imports} />
			<p class="nu-page-description">{tailwindNote}</p>
			<p class="nu-page-description">
				Contoh React memakai alias <code>@/</code> yang menunjuk ke <code>src/</code>. Tanpa alias,
				pakai path relatif.
			</p>
		</section>

		<section data-reveal class="flex flex-col gap-3" id="tema">
			<h2 class="nu-heading text-xl">Tema</h2>
			<p class="nu-page-description">
				Timpa token di stylesheet aplikasimu yang dimuat setelah <code>tokens.css</code>. Contoh ini
				menaikkan kontras tombol supaya lolos WCAG AA:
			</p>
			<Code {...data.theme} />
		</section>

		<section data-reveal class="flex flex-col gap-3" id="ai">
			<h2 class="nu-heading text-xl">Untuk AI agent</h2>
			<p class="nu-page-description">
				<a class="nu-link" href={resolve('/llms.txt')} target="_blank" rel="noopener">llms.txt</a>
				berisi daftar halaman dalam Markdown. Aturan pemakaian ada di
				<a class="nu-link" href={resolve('/docs/rules.md')} data-sveltekit-reload>rules.md</a> dan
				ikut terpasang sebagai <code>NU-UI-RULES.md</code>.
			</p>
			<Code {...data.llms} />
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
