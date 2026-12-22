<script lang="ts">
	import Counter from '#lib/effects/Counter.svelte';

	const rupiah = { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 } as const;
	let saldo = $state(2450000);
</script>

<div style="display: grid; justify-items: center; gap: 24px; padding: 64px 24px;">
	<Counter value={saldo} locale="id-ID" format={rupiah} fontSize={52} fontWeight={600} />
	<div class="nu-actions">
		<button type="button" class="nu-btn nu-btn-outline" onclick={() => (saldo += 250000)}>
			Tambah Rp250.000
		</button>
		<button
			type="button"
			class="nu-btn nu-btn-outline"
			onclick={() => (saldo = Math.max(0, saldo - 250000))}
		>
			Kurangi Rp250.000
		</button>
	</div>
</div>
