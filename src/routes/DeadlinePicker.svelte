<script lang="ts">
	import Texture from '#lib/components/Texture.svelte';
	import DatePicker from '#lib/components/DatePicker.svelte';
</script>

<div class="stage">
	<Texture />
	<DatePicker label="Tenggat tugas" selected={new Date(2026, 11, 18)} open />
</div>

<style>
	.stage {
		display: grid;
		place-items: center;
		isolation: isolate;
		position: relative;
		overflow: hidden;
		padding: 42px 12px;
		min-width: 0;
		border-radius: 4px;
	}

	.stage :global(.sample) {
		min-height: 472px;
	}
	@media (max-width: 480px) {
		.stage {
			padding: 24px 8px;
		}
		.stage :global(.sample) {
			min-height: 460px;
		}
	}
</style>
