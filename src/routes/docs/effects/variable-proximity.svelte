<script lang="ts">
	import VariableProximity from '#lib/effects/VariableProximity.svelte';

	let area = $state<HTMLElement>();
</script>

<div
	bind:this={area}
	style="display: grid; place-items: center; height: 360px; padding: 24px; text-align: center;"
>
	<VariableProximity
		label="Arahkan kursor ke kalimat ini"
		containerRef={area}
		radius={110}
		fontSize={60}
		style="display: block; max-width: 14ch; line-height: 1.05;"
	/>
</div>
