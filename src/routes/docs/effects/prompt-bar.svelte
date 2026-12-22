<script lang="ts">
	import PromptBar from '#lib/effects/PromptBar.svelte';

	let busy = $state(false);

	function send() {
		busy = true;
		setTimeout(() => (busy = false), 2400);
	}
</script>

<div
	style="display: flex; align-items: flex-end; justify-content: center; height: 400px; padding: 0 16px 32px; box-sizing: border-box;"
>
	<PromptBar
		{busy}
		onSend={send}
		onStop={() => (busy = false)}
		onAttach={() => 'laporan-bulanan.pdf'}
		onDictate={() =>
			new Promise<string>((resolve) =>
				setTimeout(() => resolve('Bandingkan penjualan dua kuartal terakhir'), 1800)
			)}
	/>
</div>
