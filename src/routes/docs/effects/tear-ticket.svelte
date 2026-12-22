<script lang="ts">
	import TearTicket from '#lib/effects/TearTicket.svelte';
</script>

<div style="display: grid; place-items: center; padding: 48px 24px;">
	<TearTicket image="/effects/demo/day-landscape.webp" imageAlt="Lanskap pagi hari" scrim={false}>
		{#snippet children()}
			<div
				style="display: flex; align-items: center; justify-content: space-between; gap: 14px; height: 100%; box-sizing: border-box; padding: calc(var(--tt-body-h) * var(--tt-span) - var(--tt-inset)) 24px 0;"
			>
				<span style="font-size: 15px; font-weight: 500;">Festival Nusantara</span>
				<span style="font-size: 13px; opacity: 0.5;">14 Nov</span>
			</div>
		{/snippet}
		{#snippet stub()}
			<div style="position: relative; height: 100%; text-align: left;">
				<div style="padding: 30px 20px 0 26px;">
					<div style="font-size: 17px; font-weight: 500;">Satu orang</div>
					<div style="margin-top: 8px; font-size: 12px; line-height: 1.55; opacity: 0.55;">
						Balai Kota<br />Sampai 30 Nov
					</div>
				</div>
				<span style="position: absolute; bottom: 30px; left: 26px; font-size: 13px; opacity: 0.5;">
					No. 284619
				</span>
			</div>
		{/snippet}
	</TearTicket>
</div>
