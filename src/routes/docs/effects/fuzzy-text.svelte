<script lang="ts">
	import FuzzyText from '#lib/effects/FuzzyText.svelte';
</script>

<div
	style="display: grid; justify-items: center; gap: 4px; padding: 48px 24px; color: var(--nu-ink, #0a0a0a);"
>
	<FuzzyText text="404" fontSize={140} intro />
	<FuzzyText text="Halaman tidak ditemukan" fontSize={36} fontWeight={700} fuzzRange={10} />
</div>
