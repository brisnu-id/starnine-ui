<script lang="ts">
	import ScrubField from '#lib/effects/ScrubField.svelte';
</script>

<div style="display: grid; place-items: center; min-height: 240px;">
	<ScrubField label="Lebar" suffix="px" defaultValue={320} min={0} max={640} step={4} showDirty />
</div>
