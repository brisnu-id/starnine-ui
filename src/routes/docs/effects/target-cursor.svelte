<script lang="ts">
	import TargetCursor from '#lib/effects/TargetCursor.svelte';

	let stage = $state<HTMLElement | null>(null);
</script>

<div bind:this={stage} class="stage">
	<TargetCursor container={stage} />
	<img
		class="cursor-target photo"
		src="/effects/demo/day-sky.webp"
		alt="Langit siang yang cerah"
		data-cursor-label="Lihat"
		draggable="false"
	/>
	<div class="nu-actions">
		<button type="button" class="cursor-target nu-btn nu-btn-primary" data-cursor-label="Putar">
			Putar video
		</button>
		<button
			type="button"
			class="cursor-target nu-btn nu-btn-outline"
			aria-label="Suka"
			data-cursor-label="Suka"
		>
			<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
				<path d="M12 20s-7-4.35-7-10a4 4 0 0 1 7-2.65A4 4 0 0 1 19 10c0 5.65-7 10-7 10Z" />
			</svg>
		</button>
		<button
			type="button"
			class="cursor-target nu-btn nu-btn-outline"
			aria-label="Bagikan"
			data-cursor-label="Bagikan"
		>
			<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
				<path d="M12 15V3m0 0L8 7m4-4 4 4M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
			</svg>
		</button>
	</div>
</div>

<style>
	.stage {
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 20px;
		height: 420px;
	}
	.photo {
		width: 300px;
		height: 190px;
		object-fit: cover;
		border-radius: var(--nu-radius-control, 4px);
	}
</style>
