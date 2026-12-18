<script lang="ts">
	import { page } from '$app/state';
	import { Alert, Badge, Button, Card, Dialog, EmptyState, Field, PageHeader } from '#lib';

	// Sample data. Statuses are the ticket stages of Digdaya Support.
	const tickets = [
		{ title: 'Tidak bisa masuk ke Persuratan', unit: 'PCNU', status: 'Diterima', tone: 'neutral' },
		{ title: 'Tanda tangan surat gagal', unit: 'PWNU', status: 'Ditinjau', tone: 'cyan' },
		{ title: 'Data pengurus belum muncul', unit: 'MWCNU', status: 'Diteruskan', tone: 'warning' },
		{ title: 'Unggah berkas berhenti', unit: 'PBNU', status: 'Dikerjakan', tone: 'info' },
		{ title: 'Ganti email akun', unit: 'PCNU', status: 'Selesai', tone: 'success' },
		{ title: 'Aduan ganda', unit: 'PRNU', status: 'Ditutup', tone: 'danger' }
	] as const;

	let open = $state(false);
	let session = $state('pagi');
</script>

<svelte:head>
	<title>NU UI Kit</title>
</svelte:head>

<main class="mx-auto grid max-w-4xl gap-12 px-5 py-10">
	<PageHeader
		eyebrow="UI library"
		title="NU UI Kit"
		description="Komponen untuk nu.id, helpdesk, dan form.nu.id. Hijau dan putih, tanpa gradient."
	/>

	<section class="grid gap-3">
		<h2 class="nu-heading text-xl">Pasang</h2>
		<p class="nu-page-description">
			Jalankan di folder proyekmu. <code>all</code> bisa diganti nama komponen, misalnya
			<code>button</code>, atau <code>styles</code> untuk React dan HTML.
		</p>
		<pre class="nu-card overflow-x-auto p-4 text-sm"><code
				>npx shadcn@latest add {page.url.origin}/r/all.json</code
			></pre>
	</section>

	<section class="grid gap-4">
		<h2 class="nu-heading text-xl">Tombol</h2>
		<div class="nu-actions">
			<Button>Simpan</Button>
			<Button variant="outline">Batal</Button>
			<Button variant="ghost">Lewati</Button>
			<Button variant="danger">Hapus</Button>
			<Button loading>Mengirim</Button>
			<Button disabled>Nonaktif</Button>
		</div>
	</section>

	<section class="grid gap-4">
		<h2 class="nu-heading text-xl">Isian</h2>
		<div class="grid gap-4 sm:grid-cols-2">
			<Field label="Email" hint="Gunakan email yang terdaftar.">
				{#snippet children(control)}
					<input class="nu-input" type="email" placeholder="nama@mail.nu.id" {...control} />
				{/snippet}
			</Field>
			<Field label="Aplikasi">
				{#snippet children(control)}
					<select class="nu-input" {...control}>
						<option>Persuratan</option>
						<option>Kepengurusan</option>
					</select>
				{/snippet}
			</Field>
			<Field label="Judul aduan" error="Judul wajib diisi.">
				{#snippet children(control)}
					<input class="nu-input" {...control} />
				{/snippet}
			</Field>
			<Field label="Keterangan">
				{#snippet children(control)}
					<textarea class="nu-input" {...control}></textarea>
				{/snippet}
			</Field>
		</div>
	</section>

	<section class="grid gap-4">
		<h2 class="nu-heading text-xl">Pilihan</h2>
		<label class="nu-choice"><input type="checkbox" checked /> Kirim salinan ke email saya</label>
		<fieldset class="grid gap-2 sm:grid-cols-2">
			<legend class="nu-label mb-2">Pilih sesi</legend>
			<label class="nu-choice nu-choice-card">
				<input type="radio" bind:group={session} value="pagi" /> Pagi
			</label>
			<label class="nu-choice nu-choice-card">
				<input type="radio" bind:group={session} value="siang" /> Siang
			</label>
		</fieldset>
	</section>

	<section class="grid gap-4">
		<h2 class="nu-heading text-xl">Pemberitahuan</h2>
		<Alert tone="success" title="Tersimpan">Perubahan profil sudah disimpan.</Alert>
		<Alert tone="info">Tim support membalas di hari kerja.</Alert>
		<Alert tone="warning" title="Belum lengkap">Lampirkan tangkapan layar bila ada.</Alert>
		<Alert tone="danger" title="Gagal mengirim">Periksa koneksi lalu coba lagi.</Alert>
	</section>

	<section class="grid gap-4">
		<h2 class="nu-heading text-xl">Daftar tiket</h2>
		<div class="nu-card nu-table-wrap">
			<table class="nu-table">
				<thead>
					<tr><th scope="col">Aduan</th><th scope="col">Unit</th><th scope="col">Status</th></tr>
				</thead>
				<tbody>
					{#each tickets as ticket (ticket.title)}
						<tr>
							<td>{ticket.title}</td>
							<td>{ticket.unit}</td>
							<td><Badge tone={ticket.tone}>{ticket.status}</Badge></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>

	<section class="grid gap-4">
		<h2 class="nu-heading text-xl">Kartu, menu, dan keadaan kosong</h2>
		<div class="grid gap-4 sm:grid-cols-[14rem_1fr]">
			<nav class="nu-nav content-start" aria-label="Contoh menu samping">
				<a href="#top" aria-current="page">Profil</a>
				<a href="#top">Kotak surat</a>
				<a href="#top">Keamanan</a>
			</nav>
			<Card title="Aduan saya">
				{#snippet actions()}
					<Button variant="outline" onclick={() => (open = true)}>Tutup aduan</Button>
				{/snippet}
				<EmptyState title="Belum ada aduan" description="Aduan yang kamu kirim muncul di sini.">
					{#snippet actions()}
						<Button>Buat aduan</Button>
					{/snippet}
				</EmptyState>
			</Card>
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
