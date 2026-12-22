<script lang="ts">
	import OptionWheel from '#lib/effects/OptionWheel.svelte';

	const layanan = [
		'Kependudukan',
		'Perizinan',
		'Pajak daerah',
		'Kesehatan',
		'Pendidikan',
		'Sosial',
		'Lingkungan',
		'Transportasi'
	];
	let dipilih = $state(layanan[3]);
</script>

<div style="position: relative; width: 100%; height: 360px; background: #0a0a0a;">
	<OptionWheel
		items={layanan}
		defaultSelected={3}
		fontSize={2.5}
		inset={72}
		soundUrl="/effects/sounds/click-soft.mp3"
		onChange={(_, item) => (dipilih = item)}
	/>
	<p style="position: absolute; right: 32px; bottom: 24px; margin: 0; color: #a3eccb; font-size: 14px;">
		Dipilih: {dipilih}
	</p>
</div>
