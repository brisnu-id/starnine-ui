<script lang="ts">
	import Tooltip from '#lib/components/Tooltip.svelte';

	const positions = [
		['top', 'Atas', 'M12 20V4m-7 7 7-7 7 7'],
		['right', 'Kanan', 'M4 12h16m-7-7 7 7-7 7'],
		['bottom', 'Bawah', 'M12 4v16m-7-7 7 7 7-7'],
		['left', 'Kiri', 'M20 12H4m7-7-7 7 7 7']
	] as const;
	const colors = [
		['dark', 'Gelap', '#17221e'],
		['light', 'Terang', '#ffffff'],
		['brand', 'Hijau', 'var(--nu-brand-800)'],
		['accent', 'Ungu', 'var(--nu-accent-700)']
	] as const;
</script>

<div class="grid w-full gap-6 py-2">
	<p class="text-sm text-(--nu-ink-soft)">
		Arahkan kursor, tekan Tab, atau ketuk tombol untuk mencoba. Tekan Esc untuk menutup.
	</p>
	<div>
		<h3 class="mb-3 text-sm font-semibold">Posisi</h3>
		<div class="flex flex-wrap gap-2">
			{#each positions as [side, label, path] (side)}<Tooltip
					text={`Tooltip di ${label.toLowerCase()}`}
					{side}
				>
					<svg
						aria-hidden="true"
						width="15"
						height="15"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					>
						<path d={path} />
					</svg>{label}
				</Tooltip>{/each}
		</div>
	</div>
	<div>
		<h3 class="mb-3 text-sm font-semibold">Warna</h3>
		<div class="flex flex-wrap gap-2">
			{#each colors as [tone, label, color] (tone)}<Tooltip
					{tone}
					text={`Tema ${label.toLowerCase()}`}
				>
					<span class="size-3 rounded-full border border-black/15" style:background={color}
					></span>{label}
				</Tooltip>{/each}
		</div>
	</div>

	<div
		class="flex flex-wrap items-center justify-between gap-3 rounded border border-(--nu-line) bg-white p-4"
	>
		<div class="flex items-center gap-3">
			<svg
				width="22"
				height="22"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.6"
				stroke-linejoin="round"
				class="text-(--nu-brand-800)"
				aria-hidden="true"
			>
				<path d="M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8m-8 4h6" />
			</svg>
			<div>
				<p class="text-sm font-medium">Laporan bulanan.pdf</p>
				<p class="text-xs text-(--nu-muted)">Dokumen internal</p>
			</div>
		</div>
		<Tooltip text="Hanya anggota tim yang dapat melihat dokumen ini." tone="brand" arrow={false}>
			<svg
				width="15"
				height="15"
				aria-hidden="true"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
			>
				<rect x="5" y="10" width="14" height="11" rx="2" /><path
					d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"
				/>
			</svg>Akses
		</Tooltip>
	</div>
</div>
