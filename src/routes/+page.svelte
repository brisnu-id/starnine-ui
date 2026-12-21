<script lang="ts">
	import { asset, resolve } from '$app/paths';
	import { Alert, Badge, Button, Card, Dialog, Field, Logo } from '#lib';
	import Alerts from './docs/examples/alert.svelte';
	import Empty from './docs/examples/empty-state.svelte';
	import Menu from './docs/examples/nav.svelte';
	import Tickets from './docs/examples/table.svelte';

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
</script>

<svelte:head>
	<title>Design System 9</title>
</svelte:head>

<main data-reveal class="nu-container">
	<section
		data-reveal
		class="grid grid-cols-[minmax(0,1fr)] justify-items-center gap-3 py-14 text-center lg:py-20"
	>
		<h1 class="nu-heading m-0 text-[clamp(1.5rem,4vw,3rem)] leading-[1.05] whitespace-nowrap">
			Landasan Untuk <span class="text-(--nu-link)">Design System</span>
		</h1>
		<p class="m-0 max-w-xl text-lg leading-relaxed text-(--nu-muted)">
			Komponen yang mudah dirangkai dan ramah akses. Salin kodenya, sesuaikan, dan jadikan milikmu.
		</p>
		<div class="nu-actions mt-2 justify-center gap-2">
			<a class="nu-btn nu-btn-primary px-5 py-2.5 text-base" href={resolve('/docs')}>Mulai pakai</a>
			<a class="nu-btn nu-btn-outline px-5 py-2.5 text-base" href={resolve('/docs/components')}>
				Lihat komponen
			</a>
		</div>
		<ul class="nu-label-mono m-0 mt-2 flex list-none items-center gap-4 p-0">
			{#each [['React', asset('logos/react.svg')], ['Swift', asset('logos/swift.svg')], ['Kotlin', asset('logos/kotlin.svg')]] as [name, src] (name)}
				<li class="flex items-center gap-1.5">
					<img {src} alt="" class="size-3.5" />{name}
				</li>
			{/each}
		</ul>
	</section>

	<!-- full-bleed, cut off and faded out like a preview -->
	<div
		class="relative left-1/2 h-[640px] w-screen -translate-x-1/2 overflow-hidden [mask-image:linear-gradient(to_bottom,black_55%,transparent)] px-[clamp(20px,5vw,48px)]"
	>
		<section
			data-reveal
			class="columns-1 gap-4 pb-20 *:mb-4 *:break-inside-avoid md:columns-2 lg:columns-3 lg:pb-28 xl:columns-4"
			aria-label="Contoh pemakaian"
		>
			<div class="nu-card nu-card-body grid justify-items-center gap-4 text-center">
				<Logo wordmark={false} size={48} />
				<div>
					<p class="nu-heading m-0 text-lg">Masuk dengan akun</p>
					<p class="nu-page-description">Satu akun untuk seluruh layanan digital.</p>
				</div>
				<input class="nu-input" type="email" placeholder="nama@contoh.com" aria-label="Email" />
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
	</div>
</main>

<Dialog bind:open title="Tutup aduan?">
	<p>Aduan yang ditutup tidak dikerjakan lagi.</p>
	{#snippet actions()}
		<Button variant="outline" onclick={() => (open = false)}>Batal</Button>
		<Button variant="danger" onclick={() => (open = false)}>Tutup aduan</Button>
	{/snippet}
</Dialog>

<style>
	:global(body) {
		overflow-x: clip;
	}
</style>
