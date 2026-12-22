<script lang="ts">
	import BorderGlow from '#lib/effects/BorderGlow.svelte';
</script>

<div style="display: grid; place-items: center; width: 100%; padding: 80px 24px; background: #0a0a0a;">
	<BorderGlow animated backgroundColor="#101312" borderRadius={20}>
		<div style="padding: 32px; max-width: 360px;">
			<p class="nu-heading" style="margin: 0; font-size: 1.4rem;">Dekati tepi kartu</p>
			<p class="nu-page-description">
				Arahkan kursor ke dekat bingkai dan cahaya hijau mengikuti ke mana pun Anda bergerak.
			</p>
		</div>
	</BorderGlow>
</div>
