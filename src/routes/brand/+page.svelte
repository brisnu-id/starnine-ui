<script lang="ts">
	import { resolve } from '$app/paths';
	import { Logo } from '#lib';
	import GuideFrame from '../docs/GuideFrame.svelte';
	import GuideCode from '../docs/GuideCode.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	const sections = [
		['logo', 'Logo proyekmu'],
		['warna', 'Warna'],
		['tipografi', 'Tipografi'],
		['bentuk', 'Bentuk dan tata letak'],
		['komponen', 'Komponen'],
		['rilis', 'Daftar periksa']
	];

	const logoGrounds = [
		{ label: 'Hitam di atas putih', bg: 'var(--nu-canvas)', color: 'brand' },
		{ label: 'Hijau di atas latar halus', bg: 'var(--nu-stone)', color: 'green' },
		{ label: 'Putih di atas hijau', bg: 'var(--nu-primary)', color: 'white' }
	] as const;

	const roles = [
		{
			token: '--nu-primary',
			swatch: 'var(--nu-primary)',
			use: 'Aksi utama, pilihan tercentang, cincin fokus'
		},
		{ token: '--nu-primary-hover', swatch: 'var(--nu-primary-hover)', use: 'Hover aksi utama' },
		{ token: '--nu-link', swatch: 'var(--nu-link)', use: 'Tautan di dalam teks' },
		{ token: '--nu-accent', swatch: 'var(--nu-accent)', use: 'Satu sorotan ungu per tampilan' },
		{ token: '--nu-ink', swatch: 'var(--nu-ink)', use: 'Teks utama dan judul' },
		{ token: '--nu-ink-soft', swatch: 'var(--nu-ink-soft)', use: 'Teks isi yang lebih tenang' },
		{
			token: '--nu-muted',
			swatch: 'var(--nu-muted)',
			use: 'Teks sekunder, keterangan, label kecil'
		},
		{
			token: '--nu-faint',
			swatch: 'var(--nu-faint)',
			use: 'Placeholder, bukan teks biasa'
		},
		{ token: '--nu-canvas', swatch: 'var(--nu-canvas)', use: 'Latar halaman dan kartu' },
		{
			token: '--nu-stone',
			swatch: 'var(--nu-stone)',
			use: 'Latar halus: hover, isian nonaktif, addon'
		},
		{
			token: '--nu-line-strong',
			swatch: 'var(--nu-line-strong)',
			use: 'Garis 1px kontrol; --nu-line untuk kartu dan pemisah'
		}
	];

	const scale = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900];

	const statuses = [
		{ name: 'neutral', cls: '', use: 'Belum diproses, bawaan' },
		{ name: 'success', cls: 'nu-badge-success', use: 'Berhasil, selesai' },
		{ name: 'info', cls: 'nu-badge-info', use: 'Informasi, sedang dikerjakan' },
		{ name: 'cyan', cls: 'nu-badge-cyan', use: 'Sedang ditinjau' },
		{ name: 'warning', cls: 'nu-badge-warning', use: 'Perlu perhatian, menunggu pihak lain' },
		{ name: 'danger', cls: 'nu-badge-danger', use: 'Gagal, ditolak, ditutup' },
		{ name: 'accent', cls: 'nu-badge-accent', use: 'Sorotan: "Baru", "Beta"' }
	];

	// WCAG 2 contrast ratios, computed from the hex values in tokens.css
	const contrasts = [
		{ pair: 'Ink di atas Canvas', ratio: '19,8:1', ok: true },
		{ pair: 'Ink soft di atas Canvas', ratio: '10,4:1', ok: true },
		{ pair: 'Muted di atas Canvas', ratio: '4,74:1', ok: true },
		{ pair: 'Putih di atas Accent 500', ratio: '4,86:1', ok: true },
		{ pair: 'Putih di atas Brand 800', ratio: '6,28:1', ok: true },
		{ pair: 'Brand 600 (tautan) di atas Canvas', ratio: '3,43:1', ok: false },
		{ pair: 'Putih di atas Brand 500', ratio: '2,71:1', ok: false },
		{ pair: 'Faint di atas Canvas', ratio: '2,52:1', ok: false }
	];

	const type = [
		{
			role: 'Judul',
			font: 'Sora 600',
			how: 'nu-heading, nu-page-title',
			note: 'Judul halaman 24–30px, jarak huruf -0,025em. Satu h1 per halaman.'
		},
		{
			role: 'Isi dan kontrol',
			font: 'Geist 400 / 500',
			how: 'nu-root',
			note: '400 untuk isi, 500 untuk tombol dan tautan. Tombol 14px, isian 16px.'
		},
		{
			role: 'Label kecil',
			font: 'Geist Mono 400',
			how: 'nu-label-mono',
			note: '11px, huruf besar, jarak huruf 0,14em. Untuk eyebrow dan keterangan, bukan kalimat.'
		}
	];

	const checklist = [
		'tokens.css lalu components.css sudah diimpor, dan nu-root terpasang di pembungkus halaman.',
		'Tidak ada hex di komponen: semua warna lewat var(--nu-…).',
		'Satu aksi utama hijau per tampilan, paling banyak satu aksen ungu.',
		'Gradasi hanya pada varian tombol NU.ID yang mendukungnya. Hindari glow dan bayangan tebal.',
		'Setiap isian punya label, setiap status punya teks.',
		'Aksi menghapus atau menutup memakai tombol danger dan dialog konfirmasi.',
		'Header, isi dan footer memakai nu-container sehingga tepinya sejajar.',
		'Logo proyek punya ruang kosong, tidak diubah warna atau bentuknya.'
	];
</script>

<svelte:head>
	<title>Brand kit · Starnine UI</title>
</svelte:head>

<GuideFrame
	title="Pedoman brand"
	description="Panduan penggunaan logo, warna, tipografi, dan tata letak untuk menjaga konsistensi antaraplikasi."
	eyebrow={['Dokumentasi', 'Brand kit']}
	docs={data.navigationDocs}
	{sections}
>
	{#snippet navigation()}
		<a href={resolve('/docs/components')}>← &nbsp; Komponen</a>
		<a href={resolve('/docs#ai')}>Panduan AI &nbsp; →</a>
	{/snippet}
	<p class="nu-page-description mb-8">
		Pedoman resmi tersedia di <a class="nu-link" href={resolve('/docs/rules.md')}>
			NU-UI-RULES.md
		</a>. Panduan tambahan di halaman ini bersifat usulan.
	</p>
	<section id="logo" data-reveal class="grid grid-cols-1 gap-4">
		<h2>Logo proyekmu</h2>
		<p class="nu-page-description">
			Pilih varian logo yang terlihat jelas di atas latar proyekmu. Contoh ini memakai logo Starnine
			UI dengan bintang berujung sembilan.
		</p>
		<div data-reveal class="grid gap-4 sm:grid-cols-3">
			{#each logoGrounds as ground (ground.label)}
				<figure class="nu-card overflow-hidden">
					<div class="grid h-32 place-items-center" style:background={ground.bg}>
						<Logo color={ground.color} wordmark={false} size={64} />
					</div>
					<figcaption class="border-t border-(--nu-line) p-3 text-sm">{ground.label}</figcaption>
				</figure>
			{/each}
		</div>
		<GuideCode
			filename="Logo proyek"
			label="Salin kode logo"
			code={`<a href="/" class="nu-logo">
  <img src="/logo.svg" alt="" width="20" height="20" /> Nama Proyek
</a>`}
		/>
		<div data-reveal class="grid gap-4 md:grid-cols-2">
			<div class="nu-card nu-card-body text-sm leading-relaxed">
				<p class="nu-label-mono mb-2">Lakukan (usulan, bukan pedoman resmi)</p>
				<ul class="list-disc pl-5">
					<li>
						Pasang di kiri atas header, di dalam <code>nu-container</code>, menaut ke beranda.
					</li>
					<li>
						Pakai class <code>nu-logo</code>: mark 20px, nama proyek Sora 600 15px, jarak 8px.
					</li>
					<li>Sediakan tiga file: berwarna, satu warna gelap, dan putih.</li>
					<li>Beri ruang kosong di sekeliling minimal seperempat lebar mark.</li>
					<li>Ukuran mark paling kecil 16px; di bawah itu pakai favicon.</li>
					<li>
						Mark saja (tanpa nama) wajib punya <code>alt</code> atau <code>aria-label</code> nama proyek.
					</li>
				</ul>
			</div>
			<div class="nu-card nu-card-body text-sm leading-relaxed">
				<p class="nu-label-mono mb-2">Jangan</p>
				<ul class="list-disc pl-5">
					<li>Mengganti warna logo di luar tiga versi tadi.</li>
					<li>Memberi gradient, bayangan, atau garis tepi.</li>
					<li>Meregangkan, memutar, atau memotong mark.</li>
					<li>Menaruh logo berwarna di atas hijau, ungu, atau foto: pakai versi putih.</li>
					<li>Menulis nama proyek dengan font selain Sora.</li>
					<li>Memasang lebih dari satu logo dalam satu header.</li>
				</ul>
			</div>
		</div>
	</section>

	<section id="warna" data-reveal class="grid grid-cols-1 gap-4">
		<h2>Warna</h2>
		<p class="nu-page-description">
			Hijau memimpin, putih jadi latar, ungu hanya aksen. Di komponen pakai token peran, bukan hex
			dan bukan langkah palet, supaya satu timpaan di <code>:root</code> mengubah seluruh aplikasi.
		</p>
		<div class="nu-card nu-table-wrap">
			<table class="nu-table">
				<thead>
					<tr><th>Token peran</th><th>Dipakai untuk</th></tr>
				</thead>
				<tbody>
					{#each roles as role (role.token)}
						<tr>
							<td class="whitespace-nowrap">
								<span
									class="mr-2 inline-block size-4 rounded-sm border border-(--nu-line-strong) align-middle"
									style:background={role.swatch}
								></span>
								<code>{role.token}</code>
							</td>
							<td>{role.use}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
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
			Langkah palet <code>--nu-brand-50…900</code> dan <code>--nu-accent-50…900</code> hanya untuk
			kasus yang belum punya peran, misalnya latar terpilih (<code>--nu-brand-50</code>).
		</p>

		<h3 class="nu-heading mt-4 text-base">Status</h3>
		<p class="nu-page-description">
			Badge memadukan <code>--nu-&lt;status&gt;-bg</code> dan <code>-line</code> untuk latar lembut
			tanpa garis tepi. Teks memakai <code>-text</code> yang digelapkan dengan
			<code>--nu-ink</code>. Badge netral memakai latar <code>--nu-stone</code>. Sertakan nama
			status agar maknanya tetap jelas tanpa warna.
		</p>
		<div class="nu-card nu-table-wrap">
			<table class="nu-table">
				<thead>
					<tr><th>Badge</th><th>Arti</th></tr>
				</thead>
				<tbody>
					{#each statuses as status (status.name)}
						<tr>
							<td><span class="nu-badge {status.cls}">{status.name}</span></td>
							<td>{status.use}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>

		<h3 class="nu-heading mt-4 text-base">Kontras</h3>
		<div class="nu-card nu-table-wrap">
			<table class="nu-table">
				<thead>
					<tr><th>Pasangan</th><th>Rasio</th><th>WCAG AA teks (4,5:1)</th></tr>
				</thead>
				<tbody>
					{#each contrasts as contrast (contrast.pair)}
						<tr>
							<td>{contrast.pair}</td>
							<td>{contrast.ratio}</td>
							<td>
								<span class="nu-badge {contrast.ok ? 'nu-badge-success' : 'nu-badge-warning'}">
									{contrast.ok ? 'Lolos' : 'Tidak lolos'}
								</span>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="nu-page-description">
			Putih di atas hijau utama sengaja dipertahankan sebagai tampilan brand. Kalau proyekmu wajib
			lolos AA, timpa setelah <code>tokens.css</code>:
			<code>
				:root {'{'} --nu-primary: var(--nu-brand-800); --nu-primary-hover: var(--nu-brand-900); }
			</code>. Untuk teks kecil yang penting, pakai Ink di atas putih.
		</p>
	</section>

	<section id="tipografi" data-reveal class="grid grid-cols-1 gap-4">
		<h2>Tipografi</h2>
		<div class="nu-card nu-card-body grid gap-5">
			<div>
				<p class="nu-label-mono">Sora 600, judul</p>
				<p class="nu-heading text-3xl">Judul halaman yang jelas</p>
			</div>
			<div>
				<p class="nu-label-mono">Geist 400 dan 500, isi dan kontrol</p>
				<p>Kalimat isi yang pendek dan langsung ke pokoknya.</p>
			</div>
			<div>
				<p class="nu-label-mono">Geist Mono 400, label kecil</p>
				<p class="nu-label-mono">Label kecil</p>
			</div>
		</div>
		<div class="nu-card nu-table-wrap">
			<table class="nu-table">
				<thead>
					<tr><th>Peran</th><th>Font</th><th>Class</th><th>Catatan</th></tr>
				</thead>
				<tbody>
					{#each type as row (row.role)}
						<tr>
							<td>{row.role}</td>
							<td class="whitespace-nowrap">{row.font}</td>
							<td><code>{row.how}</code></td>
							<td class="min-w-64">{row.note}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
		<p class="nu-page-description">
			Font diatur lewat <code>--nu-font-heading</code>, <code>--nu-font-sans</code>, dan
			<code>--nu-font-mono</code>. Jangan menambah keluarga font keempat, dan jangan memakai Sora
			untuk paragraf.
		</p>
	</section>

	<section id="bentuk" data-reveal class="grid grid-cols-1 gap-4">
		<h2>Bentuk dan tata letak</h2>
		<div data-reveal class="grid gap-4 sm:grid-cols-3">
			<div class="nu-card nu-card-body text-sm">
				<div class="mb-3 h-11 rounded-(--nu-radius-control) border border-(--nu-line-strong)"></div>
				<p class="font-medium">Kontrol: 8px</p>
				<p class="text-(--nu-muted)">
					<code>--nu-radius-control</code> untuk tombol dan isian. Tinggi tombol minimal 44px.
				</p>
			</div>
			<div class="nu-card nu-card-body text-sm">
				<div class="mb-3 h-11 rounded-(--nu-radius-card) border border-(--nu-line-strong)"></div>
				<p class="font-medium">Kartu: 12px</p>
				<p class="text-(--nu-muted)">
					<code>--nu-radius-card</code> untuk kartu, dialog, dan pemberitahuan.
				</p>
			</div>
			<div class="nu-card nu-card-body text-sm">
				<div class="mb-3 h-11 border-b border-(--nu-line-strong)"></div>
				<p class="font-medium">Garis: 1px</p>
				<p class="text-(--nu-muted)">
					Pisahkan dengan garis tipis <code>--nu-line</code>, bukan bayangan.
				</p>
			</div>
		</div>
		<ul class="list-disc pl-5 text-sm leading-relaxed">
			<li>Hindari glow dan bayangan tebal. Gradasi pada komponen hanya untuk tombol NU.ID varian gradient dan gradient-motion.</li>
			<li>
				Wadah selalu lebih bulat dari isinya. Elemen yang menempel di dalam elemen lain memakai
				radius dalam = radius luar − jarak, dengan border ikut dihitung.
			</li>
			<li>
				Lebar halaman memakai <code>nu-container</code> (maksimal 84rem, jarak tepi 20–48px) di header,
				isi, dan footer.
			</li>
			<li>Ilustrasi memakai komponen <code>Illustration</code> dengan sorotan hijau.</li>
			<li>Ikon belum ditentukan: pilih satu set per proyek dan jangan dicampur.</li>
		</ul>
	</section>

	<section id="komponen" data-reveal class="grid grid-cols-1 gap-4">
		<h2>Komponen</h2>
		<ul class="list-disc pl-5 text-sm leading-relaxed">
			<li>
				<strong>Tombol.</strong> Satu <code>primary</code> per tampilan untuk aksi utama.
				<code>outline</code> untuk aksi kedua, <code>ghost</code> untuk aksi ringan,
				<code>accent</code> untuk satu sorotan ungu, <code>danger</code> untuk menghapus atau menutup.
			</li>
			<li>
				<strong>Isian.</strong> Selalu berlabel: pakai <code>Field</code> atau
				<code>&lt;label class="nu-label" for="…"&gt;</code>. Petunjuk di <code>nu-hint</code>,
				kesalahan di <code>nu-error</code>.
			</li>
			<li>
				<strong>Pemberitahuan.</strong> <code>Alert</code> untuk pesan di halaman,
				<code>Badge</code> untuk status singkat, <code>Dialog</code> untuk konfirmasi.
			</li>
			<li>
				<strong>Halaman kosong.</strong> <code>EmptyState</code> dengan satu kalimat dan satu aksi.
			</li>
			<li>
				<strong>Pakai yang sudah ada</strong> sebelum membuat komponen atau class baru. Komponennya
				ada untuk Svelte, React, SwiftUI, dan Jetpack Compose. Di HTML biasa pakai class
				<code>nu-*</code>.
			</li>
		</ul>
		<a class="nu-link text-sm" href={resolve('/docs/components')}>Lihat semua komponen</a>
	</section>

	<section id="rilis" data-reveal class="grid grid-cols-1 gap-4">
		<h2>Daftar periksa sebelum rilis</h2>
		<!-- the reveal e2e test reads this section's only <p>; keep it single and a direct child -->
		<p class="nu-page-description">
			Kalau semua ini terpenuhi, tampilanmu konsisten dengan proyek lain.
		</p>
		<ul class="list-disc pl-5 text-sm leading-relaxed">
			{#each checklist as item (item)}
				<li>{item}</li>
			{/each}
		</ul>
	</section>
</GuideFrame>

<style>
	section {
		scroll-margin-top: 44px;
		overflow-wrap: anywhere;
	}
	section + section {
		margin-top: 44px;
	}
	h2 {
		font-size: 28px;
		font-weight: 600;
		letter-spacing: -0.04em;
	}
	table {
		overflow-wrap: normal;
	}
</style>
