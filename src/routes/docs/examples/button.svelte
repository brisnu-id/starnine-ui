<script lang="ts">
	import Button from '#lib/components/Button.svelte';

	let loading = $state(false);
	let status = $state('');
	let bookmarked = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (loading) return;

		loading = true;
		status = 'Sedang menyimpan…';
		// Simulasi permintaan ke server.
		await new Promise((resolve) => setTimeout(resolve, 800));
		loading = false;
		status = 'Draf tersimpan.';
	}
</script>

<div class="grid gap-4">
	<div class="nu-card grid gap-3 p-5">
		<h3 class="nu-heading">Varian tombol</h3>
		<p class="nu-page-description">
			Gunakan <code>primary</code> untuk aksi utama, <code>accent</code> untuk sorotan,
			<code>outline</code> dan <code>ghost</code> untuk aksi sekunder, serta <code>danger</code>
			untuk aksi seperti hapus. Gunakan <code>disabled</code> saat aksi belum tersedia.
		</p>
		<div class="nu-actions">
			<Button>Simpan</Button>
			<Button variant="accent">Daftar</Button>
			<Button variant="outline">Batal</Button>
			<Button variant="ghost">Lewati</Button>
			<Button variant="danger">Hapus</Button>
			<Button disabled>Nonaktif</Button>
		</div>
	</div>

	<div class="nu-card grid gap-3 p-5">
		<h3 class="nu-heading">Kirim dan reset formulir</h3>
		<p class="nu-page-description">
			Isi judul lalu klik Simpan draf. Prop <code>loading</code> mencegah pengiriman ulang selama proses
			berlangsung.
		</p>
		<form class="grid gap-3" onsubmit={submit} onreset={() => (status = '')}>
			<label class="nu-field max-w-sm">
				<span class="nu-label">Judul draf</span>
				<input
					class="nu-input"
					name="title"
					required
					disabled={loading}
					oninput={() => (status = '')}
				/>
			</label>
			<div class="nu-actions">
				<Button type="submit" {loading}>{loading ? 'Menyimpan…' : 'Simpan draf'}</Button>
				<Button type="reset" variant="outline" disabled={loading}>Kosongkan</Button>
			</div>
			<p class="nu-page-description min-h-5" role="status">{status}</p>
		</form>
	</div>

	<div class="nu-card grid gap-3 p-5">
		<h3 class="nu-heading">Tombol ikon</h3>
		<p class="nu-page-description">
			Gunakan <code>aria-label</code> untuk nama tombol dan <code>aria-pressed</code> untuk status penanda.
		</p>
		<div class="nu-actions items-center">
			<Button
				variant={bookmarked ? 'accent' : 'outline'}
				aria-label="Tandai draf"
				aria-pressed={bookmarked}
				onclick={() => (bookmarked = !bookmarked)}
			>
				<svg
					class="size-5"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linejoin="round"
					aria-hidden="true"
				>
					<path d="M6 4h12v16l-6-4-6 4z" />
				</svg>
			</Button>
			<span class="nu-page-description">{bookmarked ? 'Ditandai' : 'Belum ditandai'}</span>
		</div>
	</div>
</div>
