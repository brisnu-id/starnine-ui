<script lang="ts">
	import HeroSection from '#lib/components/HeroSection.svelte';

	let submitted = $state(false);
</script>

<HeroSection
	layout="form"
	heading="h2"
	eyebrow="Buletin mingguan"
	title="Bacaan untuk akhir pekan"
	description="Setiap Jumat, terima tiga artikel pilihan seputar desain dan pengembangan web."
>
	{#snippet media()}
		{#if submitted}
			<div class="nu-field">
				<p role="status">Simulasi selesai. Alamat email tidak disimpan.</p>
				<button class="nu-btn nu-btn-outline" onclick={() => (submitted = false)}>Coba lagi</button>
			</div>
		{:else}
			<form
				class="nu-form"
				onsubmit={(event) => {
					event.preventDefault();
					// Hubungkan layanan buletin di sini.
					submitted = true;
				}}
			>
				<label class="nu-field">
					<span class="nu-label">Alamat email</span>
					<input
						class="nu-input"
						type="email"
						name="email"
						autocomplete="email"
						placeholder="nama@contoh.id"
						required
					/>
				</label>
				<button class="nu-btn nu-btn-primary" type="submit">Berlangganan</button>
			</form>
		{/if}
	{/snippet}
</HeroSection>
