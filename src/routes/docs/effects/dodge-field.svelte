<script lang="ts">
	import DodgeField from '#lib/effects/DodgeField.svelte';

	let caught = $state(0);
</script>

<div style="width: 100%; padding: 24px;">
	<DodgeField
		fieldHeight={260}
		notice="Di layar sentuh, tombol ini diam saja."
		onCatch={() => caught++}
	/>
	<p class="nu-page-description" style="text-align: center;">Tertangkap {caught} kali</p>
</div>
