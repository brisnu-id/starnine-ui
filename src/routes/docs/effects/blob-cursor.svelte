<script lang="ts">
	import BlobCursor from '#lib/effects/BlobCursor.svelte';
</script>

<div style="width: 100%; height: 420px; position: relative; background: var(--nu-stone, #f4f4f4);">
	<BlobCursor />
	<p
		style="position: absolute; bottom: 16px; left: 0; right: 0; margin: 0; text-align: center; font-size: 13px; color: var(--nu-muted, #737373); pointer-events: none;"
	>
		Gerakkan kursor, lalu klik
	</p>
</div>
