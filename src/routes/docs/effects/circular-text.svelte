<script lang="ts">
	import CircularText from '#lib/effects/CircularText.svelte';
</script>

<div style="display: grid; place-items: center; height: 380px;">
	<CircularText
		text="SATU DATA*SEMUA LAYANAN*"
		size={240}
		fontSize={20}
		color="var(--nu-brand-700, #0f8a5b)"
		draggable
		hoverTilt={20}
	>
		<svg
			width="64"
			height="64"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="1.6"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<path d="M7 17 17 7M8 7h9v9" />
		</svg>
	</CircularText>
</div>
