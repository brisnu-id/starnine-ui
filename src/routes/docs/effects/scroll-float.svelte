<script lang="ts">
	import ScrollFloat from '#lib/effects/ScrollFloat.svelte';

	// null until mounted: ScrollFloat waits for its scroller instead of using the page
	let scroller = $state<HTMLDivElement | null>(null);
</script>

<div bind:this={scroller} style="width: 100%; height: 380px; overflow-y: auto; text-align: center;">
	<div style="padding: 110px 24px 320px;">
		<ScrollFloat scrollContainerRef={scroller}>Satu data</ScrollFloat>
		<p class="nu-page-description" style="margin-bottom: 220px;">Gulir di dalam kotak ini</p>
		<ScrollFloat scrollContainerRef={scroller}>semua layanan</ScrollFloat>
	</div>
</div>
