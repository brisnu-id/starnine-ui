<script lang="ts">
	import PixelCard from '#lib/effects/PixelCard.svelte';

	const plans = [
		{ name: 'Dasar', price: 'Gratis', note: 'Untuk satu instansi kecil.', always: false },
		{ name: 'Terpadu', price: 'Rp 2,5 jt', note: 'Satu data untuk semua layanan.', always: true }
	];
</script>

<div style="display: flex; flex-wrap: wrap; gap: 16px; justify-content: center; padding: 40px 24px;">
	{#each plans as plan, index (plan.name)}
		<PixelCard
			trigger={plan.always ? 'always' : 'hover'}
			introDelay={index * 140}
			opacity={0.6}
			fade={0.5}
			pixelSize={3}
			gap={6}
			radius={16}
			style="width: 240px; height: 260px;"
		>
			<div
				style="display: flex; flex-direction: column; justify-content: space-between; box-sizing: border-box; width: 100%; height: 100%; padding: 24px; color: #fff; text-align: left;"
			>
				<p class="nu-heading" style="margin: 0; font-size: 15px;">{plan.name}</p>
				<div>
					<p class="nu-heading" style="margin: 0; font-size: 32px; line-height: 1;">{plan.price}</p>
					<p class="nu-page-description" style="color: rgb(255 255 255 / 0.65);">{plan.note}</p>
				</div>
			</div>
		</PixelCard>
	{/each}
</div>
