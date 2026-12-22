<script lang="ts">
	import GlassSurface from '#lib/effects/GlassSurface.svelte';

	// browsers without SVG backdrop filters refract this image with WebGL instead
	let backdrop = $state<HTMLImageElement>();
</script>

<div style="position: relative; width: 100%; height: 340px; overflow: hidden;">
	<img
		bind:this={backdrop}
		src="/effects/demo/day-sky.webp"
		alt=""
		style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover;"
	/>
	<div style="position: relative; display: grid; place-items: center; height: 100%;">
		<GlassSurface width={280} height={96} borderRadius={32} {backdrop}>
			<span style="font-weight: 600; color: #fff; text-shadow: 0 1px 8px rgb(10 10 10 / 0.35);">
				Laporan selesai
			</span>
		</GlassSurface>
	</div>
</div>
