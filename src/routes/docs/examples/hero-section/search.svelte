<script lang="ts">
	import HeroSection from '#lib/components/HeroSection.svelte';

	const topics = ['Mengubah kata sandi', 'Mengganti alamat email', 'Mengatur notifikasi email'];
	let query = $state('');
	const results = $derived(
		topics.filter((topic) => topic.toLowerCase().includes(query.trim().toLowerCase()))
	);
</script>

<HeroSection layout="search" heading="h2" eyebrow="Pusat bantuan" title="Apa yang ingin kamu cari?">
	{#snippet media()}
		<label class="nu-field">
			<span class="nu-label">Cari panduan</span>
			<input class="nu-input" type="search" placeholder="Coba ketik email" bind:value={query} />
		</label>
		<div role="status" class="nu-page-description">
			{#if query.trim()}
				{#each results as topic (topic)}
					<p>{topic}</p>
				{:else}
					Tidak ada panduan yang cocok.
				{/each}
			{:else}
				Topik populer · Kata sandi, email, notifikasi
			{/if}
		</div>
	{/snippet}
</HeroSection>
