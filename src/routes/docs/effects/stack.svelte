<script lang="ts">
	import Stack from '#lib/effects/Stack.svelte';
</script>

{#snippet sky()}<img src="/effects/demo/day-sky.webp" alt="Langit senja" />{/snippet}
{#snippet field()}<img src="/effects/demo/day-landscape.webp" alt="Ladang bunga kuning" />{/snippet}
{#snippet pier()}<img src="/effects/demo/day-portrait.webp" alt="Dermaga di atas laut" />{/snippet}
{#snippet night()}<img src="/effects/demo/night-landscape.webp" alt="Ladang di bawah bulan" />{/snippet}

<div style="display: grid; place-items: center; height: 420px;">
	<div style="width: 240px; height: 240px;">
		<Stack cards={[sky, field, pier, night]} sendToBackOnClick />
	</div>
</div>
