<script lang="ts">
	import CurvedInput from '#lib/effects/CurvedInput.svelte';

	let terdaftar = $state('');
</script>

<div style="display: grid; gap: 16px; justify-items: center; padding: 64px 24px;">
	<CurvedInput
		theme="light"
		width={440}
		bend={28}
		placeholder="nama@instansi.go.id"
		buttonText="Daftar"
		onSubmit={(value) => (terdaftar = value)}
	/>
	{#if terdaftar}
		<p class="nu-page-description">Terdaftar: {terdaftar}</p>
	{/if}
</div>
