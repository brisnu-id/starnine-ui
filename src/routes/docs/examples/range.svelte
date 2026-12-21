<script lang="ts">
	import Field from '#lib/components/Field.svelte';
</script>

<Field label="Prioritas aduan" hint="1 rendah, 5 mendesak.">
	{#snippet children(control)}
		<input class="nu-range" type="range" min="1" max="5" step="1" {...control} />
	{/snippet}
</Field>
