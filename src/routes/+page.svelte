<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { Alert, Badge, Button, Card, Dialog, Field, Logo } from '#lib';
	import Alerts from './docs/examples/alert.svelte';
	import Empty from './docs/examples/empty-state.svelte';
	import Menu from './docs/examples/nav.svelte';
	import Tickets from './docs/examples/table.svelte';
	import Code from './docs/Code.svelte';
	import { categories, docs, installCommand } from './docs/docs';

	// Sample numbers for the chart example.
	const months = [
		{ name: 'Jul', total: 42 },
		{ name: 'Agu', total: 68 },
		{ name: 'Sep', total: 55 },
		{ name: 'Okt', total: 74 },
		{ name: 'Nov', total: 38 }
	];
	const most = Math.max(...months.map((month) => month.total));

	let open = $state(false);
	const install = $derived(installCommand(page.url.origin, 'button'));

	const steps = [
		['Pilih', 'Buka komponennya, atur props di panel Atur, dan lihat hasilnya langsung.'],
		['Pasang', 'Satu perintah shadcn menyalin file komponen dan gaya NU ke proyekmu.'],
		['Ubah', 'Kodenya milikmu. Ganti teks, tambah varian, atau timpa token warnanya.']
	];

	const questions = [
		[
			'Apakah harus pakai Svelte?',
			'Tidak. Komponen Svelte 5 adalah versi terlengkap, tapi setiap komponen punya contoh React, Vue, dan HTML yang memakai class CSS yang sama.'
		],
		[
			'Apakah butuh Tailwind?',
			'Tidak. Gaya NU UI adalah CSS biasa. Tailwind hanya dipakai untuk menata letak contoh di situs ini.'
		],
		[
			'Bagaimana kalau warnanya ingin diubah?',
			'Timpa token seperti --nu-primary di stylesheet aplikasimu. Gradient tetap tidak dipakai, sesuai aturan brand.'
		],
		[
			'Bisa dipakai oleh AI agent?',
			'Bisa. llms.txt mendaftar semua halaman dalam Markdown, dan NU-UI-RULES.md ikut terpasang bersama komponen.'
		]
	];
</script>

<svelte:head>
	<title>NU UI Kit</title>
</svelte:head>

<main data-reveal class="nu-container">
	<section
		data-reveal
		class="grid grid-cols-[minmax(0,1fr)] justify-items-center gap-5 py-16 text-center lg:py-20"
	>
		<a class="nu-badge nu-badge-success" href={resolve('/llms.txt')} target="_blank" rel="noopener">
			Baru: llms.txt untuk AI agent →
		</a>
		<h1
			class="nu-heading m-0 max-w-3xl text-4xl leading-[1.05] text-balance sm:text-5xl lg:text-[3.6rem]"
		>
			Satu fondasi untuk UI <span class="text-(--nu-link)">ekosistem NU</span>
		</h1>
		<p class="m-0 max-w-xl text-lg leading-relaxed text-(--nu-muted)">
			Komponen untuk nu.id, helpdesk, dan form.nu.id. Hijau dan putih dengan aksen ungu, tanpa
			gradient. Salin kodenya, ubah, jadikan milikmu.
		</p>
		<div class="nu-actions mt-3 justify-center gap-3">
			<a class="nu-btn nu-btn-primary px-6 py-3.5 text-base" href={resolve('/docs')}>Mulai pakai</a>
			<a class="nu-btn nu-btn-outline px-6 py-3.5 text-base" href={resolve('/docs/components')}>
				Lihat komponen
			</a>
		</div>
		<div class="mt-2 w-full max-w-2xl text-left"><Code code={install} /></div>
		<p class="nu-label-mono">
			{docs.length} komponen · Svelte · React · Vue · HTML
		</p>
	</section>

	<section
		data-reveal
		class="columns-1 gap-4 pb-20 *:mb-4 *:break-inside-avoid md:columns-2 lg:columns-3 lg:pb-28 xl:columns-4"
		aria-label="Contoh pemakaian"
	>
		<div class="nu-card nu-card-body grid justify-items-center gap-4 text-center">
			<Logo wordmark={false} size={48} />
			<div>
				<p class="nu-heading m-0 text-lg">Masuk dengan NU.ID</p>
				<p class="nu-page-description">Satu akun untuk seluruh layanan digital NU.</p>
			</div>
			<input class="nu-input" type="email" placeholder="nama@mail.nu.id" aria-label="Email NU.ID" />
			<Button class="w-full">Lanjutkan</Button>
		</div>

		<div class="nu-card nu-card-body grid gap-4">
			<div class="nu-actions">
				<Button>Simpan</Button>
				<Button variant="outline">Batal</Button>
				<Button variant="ghost">Lewati</Button>
			</div>
			<input class="nu-input" type="search" placeholder="Cari aduan" aria-label="Cari aduan" />
			<textarea class="nu-input" placeholder="Tulis pesan" aria-label="Pesan"></textarea>
			<div class="nu-actions">
				<Badge tone="success">Selesai</Badge>
				<Badge tone="info">Dikerjakan</Badge>
				<Badge tone="warning">Diteruskan</Badge>
			</div>
			<label class="nu-choice">
				<input type="checkbox" checked /> Kirim salinan ke email saya
			</label>
			<div class="nu-actions">
				<Button variant="outline" onclick={() => (open = true)}>Buka dialog</Button>
			</div>
		</div>

		<div class="nu-card"><Empty /></div>

		<!-- tighter cells, and no unit column once three or four columns make the card narrow -->
		<div
			class="[&_td]:px-3 lg:[&_td:nth-child(2)]:hidden [&_th]:px-3 lg:[&_th:nth-child(2)]:hidden"
		>
			<Tickets />
		</div>

		<Card title="Aduan selesai">
			<ol class="flex h-48 items-end gap-3">
				{#each months as month (month.name)}
					<li class="grid h-full flex-1 grid-rows-[1fr_auto] items-end gap-2 text-center">
						<div
							class="rounded-(--nu-radius-control) bg-(--nu-brand-500)"
							style:height="{(month.total / most) * 100}%"
							aria-hidden="true"
						></div>
						<span class="text-xs text-(--nu-muted)">
							{month.name}<span class="sr-only">: {month.total} aduan</span>
						</span>
					</li>
				{/each}
			</ol>
			<dl class="my-4 grid grid-cols-2 gap-3">
				<div class="rounded-(--nu-radius-control) bg-(--nu-stone) p-3">
					<dt class="nu-label-mono">Balasan</dt>
					<dd class="nu-heading">2 jam</dd>
				</div>
				<div class="rounded-(--nu-radius-control) bg-(--nu-stone) p-3">
					<dt class="nu-label-mono">Selesai</dt>
					<dd class="nu-heading">92%</dd>
				</div>
			</dl>
			<Button class="w-full">Lihat laporan</Button>
		</Card>

		<Card title="Pemberitahuan"><Alerts /></Card>

		<Card title="Buat aduan">
			<div class="grid gap-4">
				<Field label="Judul">
					{#snippet children(control)}
						<input class="nu-input" placeholder="Tidak bisa masuk" {...control} />
					{/snippet}
				</Field>
				<Field label="Aplikasi" hint="Pilih yang bermasalah.">
					{#snippet children(control)}
						<select class="nu-input" {...control}>
							<option>Persuratan</option>
							<option>Kepengurusan</option>
						</select>
					{/snippet}
				</Field>
				<Button>Kirim aduan</Button>
				<Button variant="outline">Batal</Button>
			</div>
		</Card>

		<Card title="Menu akun"><Menu /></Card>

		<div>
			<Alert tone="info" title="Butuh bantuan?">Tim support membalas di hari kerja.</Alert>
		</div>
	</section>

	<section
		data-reveal
		class="grid gap-8 border-t border-(--nu-line) py-20"
		aria-labelledby="kategori"
	>
		<div class="grid gap-2">
			<p class="nu-label-mono">Koleksi</p>
			<h2 class="nu-heading m-0 text-3xl" id="kategori">Semua yang dibutuhkan layanan NU</h2>
		</div>
		<ul class="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
			{#each categories as category (category.name)}
				<li class="nu-card nu-card-body grid content-start gap-3">
					<p class="nu-heading m-0 text-lg">{category.name}</p>
					<ul class="grid gap-1.5 text-sm">
						{#each category.docs as doc (doc.name)}
							<li>
								<a class="nu-link" href={resolve('/docs/components/[name]', { name: doc.name })}>
									{doc.title}
								</a>
							</li>
						{/each}
					</ul>
				</li>
			{/each}
		</ul>
	</section>

	<section data-reveal class="grid gap-8 border-t border-(--nu-line) py-20" aria-labelledby="cara">
		<div class="grid gap-2">
			<p class="nu-label-mono">Cara kerja</p>
			<h2 class="nu-heading m-0 text-3xl" id="cara">Atur, pasang, jadikan milikmu</h2>
		</div>
		<ol class="grid gap-4 md:grid-cols-3">
			{#each steps as [title, text], index (title)}
				<li class="nu-card nu-card-body grid content-start gap-2">
					<span class="font-mono text-sm text-(--nu-link)">0{index + 1}</span>
					<p class="nu-heading m-0 text-lg">{title}</p>
					<p class="nu-page-description m-0">{text}</p>
				</li>
			{/each}
		</ol>
	</section>

	<section
		data-reveal
		class="grid gap-8 border-t border-(--nu-line) py-20 lg:grid-cols-[1fr_2fr]"
		aria-labelledby="tanya"
	>
		<div class="grid content-start gap-2">
			<p class="nu-label-mono">Tanya jawab</p>
			<h2 class="nu-heading m-0 text-3xl" id="tanya">Yang sering ditanyakan</h2>
		</div>
		<div class="divide-y divide-(--nu-line) border-y border-(--nu-line)">
			{#each questions as [question, answer] (question)}
				<details class="group py-4">
					<summary class="nu-heading flex cursor-pointer list-none justify-between gap-4">
						{question}
						<span class="text-(--nu-muted) group-open:rotate-45" aria-hidden="true">+</span>
					</summary>
					<p class="nu-page-description mt-3">{answer}</p>
				</details>
			{/each}
		</div>
	</section>

	<section
		data-reveal
		class="mb-20 grid justify-items-center gap-5 rounded-(--nu-radius-card) bg-(--nu-brand-900) px-6 py-16 text-center text-white"
	>
		<h2 class="nu-heading m-0 max-w-2xl text-3xl text-balance">
			Mulai bangun layanan NU berikutnya
		</h2>
		<p class="m-0 max-w-lg text-white/75">Pasang semuanya sekaligus, atau satu per satu.</p>
		<div class="nu-actions justify-center gap-3">
			<a class="nu-btn nu-btn-primary px-6 py-3.5 text-base" href={resolve('/docs')}>Mulai pakai</a>
			<a
				class="nu-btn nu-btn-outline border-white/30 bg-transparent px-6 py-3.5 text-base text-white"
				href={resolve('/docs/components')}
			>
				Lihat komponen
			</a>
		</div>
	</section>
</main>

<Dialog bind:open title="Tutup aduan?">
	<p>Aduan yang ditutup tidak dikerjakan lagi.</p>
	{#snippet actions()}
		<Button variant="outline" onclick={() => (open = false)}>Batal</Button>
		<Button variant="danger" onclick={() => (open = false)}>Tutup aduan</Button>
	{/snippet}
</Dialog>
