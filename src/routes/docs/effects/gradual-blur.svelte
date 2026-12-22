<script lang="ts">
	import GradualBlur from '#lib/effects/GradualBlur.svelte';

	const posts = [
		{ image: '/effects/demo/day-landscape.webp', title: 'Laporan selesai', text: 'Rekap layanan bulan ini siap diunduh.' },
		{ image: '/effects/demo/night-sky.webp', title: 'Satu data untuk semua layanan', text: 'Data warga kini tersinkron di semua kantor.' },
		{ image: '/effects/demo/day-sky.webp', title: 'Jadwal pemeliharaan', text: 'Sistem diperbarui Sabtu pukul 22.00 WIB.' },
		{ image: '/effects/demo/night-landscape.webp', title: 'Formulir baru', text: 'Pengajuan izin sekarang cukup satu langkah.' }
	];
</script>

<section style="position: relative; width: 100%; height: 420px; overflow: hidden;">
	<div style="height: 100%; overflow-y: auto; padding: 24px; box-sizing: border-box;">
		{#each posts as post (post.title)}
			<article class="nu-card" style="overflow: hidden; margin-bottom: 16px;">
				<img src={post.image} alt="" style="display: block; width: 100%; height: 160px; object-fit: cover;" />
				<div style="padding: 16px 20px;">
					<p class="nu-heading" style="margin: 0;">{post.title}</p>
					<p class="nu-page-description" style="margin-top: 4px;">{post.text}</p>
				</div>
			</article>
		{/each}
	</div>
	<GradualBlur position="bottom" height="7rem" strength={2} tint="rgb(255 255 255 / 0.5)" autoHide />
</section>
