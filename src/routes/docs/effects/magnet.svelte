<script lang="ts">
	import Magnet from '#lib/effects/Magnet.svelte';
</script>

<div class="nu-actions" style="justify-content: center; align-items: center; gap: 16px; height: 360px;">
	<Magnet maxOffset={10} tilt={6}>
		<button type="button" class="nu-btn nu-btn-primary">Mulai sekarang</button>
	</Magnet>
	<Magnet maxOffset={10} tilt={6}>
		<button type="button" class="nu-btn nu-btn-outline">Lihat dokumentasi</button>
	</Magnet>
</div>
