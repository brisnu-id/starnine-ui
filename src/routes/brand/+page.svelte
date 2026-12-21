<script lang="ts">
	import markColor from '#lib/assets/brand/mark.svg';
	import markWhite from '#lib/assets/brand/mark-white.svg';
	import markGreen from '#lib/assets/brand/mark-green.svg';
	import markInk from '#lib/assets/brand/mark-ink.svg';
	import { Logo, PageHeader } from '#lib';

	const logos = [
		{ color: 'brand', label: 'Utama', file: markColor, name: 'nu-id-mark.svg', bg: '#ffffff' },
		{
			color: 'white',
			label: 'Di atas hijau',
			file: markWhite,
			name: 'nu-id-mark-white.svg',
			bg: '#19b378'
		},
		{
			color: 'green',
			label: 'Satu warna hijau',
			file: markGreen,
			name: 'nu-id-mark-green.svg',
			bg: '#ffffff'
		},
		{
			color: 'ink',
			label: 'Satu warna gelap',
			file: markInk,
			name: 'nu-id-mark-ink.svg',
			bg: '#ffffff'
		}
	] as const;

	const colors = [
		{ name: 'Brand 500', hex: '#19B378', use: 'Warna utama: tombol, aksen, menu aktif' },
		{ name: 'Brand 600', hex: '#149E69', use: 'Hover dan tautan' },
		{ name: 'Brand 50', hex: '#E9FBF3', use: 'Latar terpilih' },
		{ name: 'Accent 500', hex: '#7C4DFC', use: 'Aksen ungu: tombol kedua, sorotan, badge "Baru"' },
		{ name: 'Accent 50', hex: '#F3EEFF', use: 'Latar badge aksen' },
		{ name: 'Ink', hex: '#0A0A0A', use: 'Teks utama' },
		{ name: 'Muted', hex: '#737373', use: 'Teks sekunder' },
		{ name: 'Stone', hex: '#F4F4F4', use: 'Latar halus' },
		{ name: 'Canvas', hex: '#FFFFFF', use: 'Latar halaman' }
	];

	const scale = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];
</script>

<svelte:head>
	<title>Brand kit NU UI Library</title>
</svelte:head>

<main data-reveal class="nu-container grid grid-cols-1 gap-12 py-10">
	<PageHeader
		eyebrow="Brand kit"
		title="NU UI Library"
		description="Satu Akun untuk Seluruh Ekosistem Digital NU. Nama pendek: NU.ID."
	/>

	<section data-reveal class="grid gap-4">
		<h2 class="nu-heading text-xl">Logo</h2>
		<div data-reveal class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
			{#each logos as logo (logo.color)}
				<figure class="nu-card overflow-hidden">
					<div class="grid h-32 place-items-center" style:background={logo.bg}>
						<Logo color={logo.color} size={40} />
					</div>
					<figcaption
						class="flex items-center justify-between gap-3 border-t border-(--nu-line) p-3"
					>
						<span class="text-sm">{logo.label}</span>
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- asset file, not a route -->
						<a class="nu-link text-sm whitespace-nowrap" href={logo.file} download={logo.name}>
							Unduh SVG
						</a>
					</figcaption>
				</figure>
			{/each}
		</div>
		<p class="nu-page-description">
			File unduhan hanya berisi tanda (mark). Tulisan "NU UI Library" di layar memakai font Sora,
			belum ada versi outline.
		</p>
		<div class="nu-card nu-card-body text-sm leading-relaxed">
			<p class="nu-label-mono mb-2">Aturan pakai (usulan, bukan pedoman resmi)</p>
			<ul class="list-disc pl-5">
				<li>Beri ruang kosong di sekeliling logo minimal seperempat lebar mark.</li>
				<li>Ukuran mark paling kecil 16px.</li>
				<li>Jangan diubah warnanya di luar empat varian di atas.</li>
				<li>Jangan diberi gradient atau bayangan, diregangkan, atau diputar.</li>
			</ul>
		</div>
	</section>

	<section data-reveal class="grid gap-4">
		<h2 class="nu-heading text-xl">Warna</h2>
		<ul data-reveal class="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
			{#each colors as color (color.name)}
				<li class="nu-card overflow-hidden">
					<div class="h-16 border-b border-(--nu-line)" style:background={color.hex}></div>
					<div class="p-3 text-sm">
						<p class="font-medium">{color.name} <code>{color.hex}</code></p>
						<p class="text-(--nu-muted)">{color.use}</p>
					</div>
				</li>
			{/each}
		</ul>
		{#each ['brand', 'accent'] as palette (palette)}
			<div data-reveal class="grid grid-cols-5 gap-1 sm:grid-cols-10">
				{#each scale as step (step)}
					<div class="text-center">
						<div class="h-10 rounded-sm" style:background="var(--nu-{palette}-{step})"></div>
						<span class="nu-label-mono">{step}</span>
					</div>
				{/each}
			</div>
		{/each}
		<p class="nu-page-description">
			Teks putih di atas Brand 500 berkontras 2,71:1, di bawah WCAG AA (4,5:1). Ini mengikuti nu.id
			sekarang. Untuk teks kecil yang penting, pakai Ink di atas putih.
		</p>
	</section>

	<section data-reveal class="grid gap-4">
		<h2 class="nu-heading text-xl">Tipografi</h2>
		<div class="nu-card nu-card-body grid gap-5">
			<div>
				<p class="nu-label-mono">Sora 600, judul</p>
				<p class="nu-heading text-3xl">Gerbang Ekosistem Digital NU</p>
			</div>
			<div>
				<p class="nu-label-mono">Geist 400 dan 500, isi dan kontrol</p>
				<p>Satu akun untuk seluruh layanan digital Nahdlatul Ulama.</p>
			</div>
			<div>
				<p class="nu-label-mono">Geist Mono 400, label kecil</p>
				<p class="nu-label-mono">Dilindungi enkripsi</p>
			</div>
		</div>
	</section>

	<section data-reveal class="grid gap-4">
		<h2 class="nu-heading text-xl">Bentuk</h2>
		<p>
			Radius 8px untuk kontrol dan 6px untuk kartu. Garis tipis 1px. Tanpa gradient dan tanpa
			bayangan tebal. Ikon belum ditentukan.
		</p>
	</section>
</main>
