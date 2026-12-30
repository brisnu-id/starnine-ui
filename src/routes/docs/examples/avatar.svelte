<script lang="ts">
	import Avatar from '#lib/components/Avatar.svelte';

	const photo = '/avatars/raka.webp';
	const sizes = { xs: 24, sm: 32, md: 40, lg: 48, xl: 64 } as const;
	const team = [
		['online', 'Online', 'Raka Putra', 'neutral', photo],
		['away', 'Pergi', 'Ayu Lestari', 'purple', '/avatars/ayu.webp'],
		['busy', 'Sibuk', 'Dimas Ali', 'blue', '/avatars/dimas.webp'],
		['offline', 'Offline', 'Nisa Rahma', 'neutral', '/avatars/nisa.webp']
	] as const;
	let showPhoto = $state(true);
</script>

<div class="avatar-examples">
	<div class="nu-card">
		<div class="profile">
			<Avatar
				name="Raka Putra"
				src={showPhoto ? photo : undefined}
				size="xl"
				status="online"
				decorative
			/>
			<div class="flex-1">
				<p class="text-base font-semibold whitespace-nowrap">Raka Putra</p>
				<p class="text-sm text-(--nu-muted)">Admin · Online</p>
			</div>
			<button
				type="button"
				class="nu-btn nu-btn-outline nu-btn-sm"
				onclick={() => (showPhoto = !showPhoto)}
			>
				{showPhoto ? 'Pakai inisial' : 'Pakai foto'}
			</button>
		</div>
		<div class="examples">
			<div>
				<h2>Varian</h2>
				<div role="group" aria-label="Varian" class="samples">
					{#each ['Foto', 'Inisial', 'Ikon', 'Persegi'] as variant (variant)}
						<div class="sample">
							{#if variant === 'Foto'}<Avatar name="Raka Putra" src={photo} />
							{:else if variant === 'Inisial'}<Avatar name="Ayu Lestari" />
							{:else if variant === 'Ikon'}<Avatar tone="blue" />
							{:else}<Avatar name="Nisa Rahma" shape="square" tone="purple" />{/if}
							<span class="caption">{variant}</span>
						</div>
					{/each}
				</div>
			</div>
			<div>
				<h2>Ukuran</h2>
				<div role="group" aria-label="Ukuran" class="samples sizes">
					{#each Object.keys(sizes) as key (key)}
						{@const size = key as keyof typeof sizes}
						<div class="sample">
							<Avatar name="Raka Putra" src={showPhoto ? photo : undefined} {size} />
							<span class="caption">{size}<small>{sizes[size]}px</small></span>
						</div>
					{/each}
				</div>
			</div>
			<div>
				<h2>Status</h2>
				<div role="group" aria-label="Status" class="samples">
					{#each team as [status, label, name, tone, src] (status)}
						<div class="sample">
							<Avatar {name} {tone} {status} src={showPhoto ? src : undefined} />
							<span class="caption">{label}</span>
						</div>
					{/each}
				</div>
			</div>
			<div>
				<h2>Grup</h2>
				<div class="samples groups">
					{#each [team.length, 2] as limit (limit)}
						<div class="sample">
							<div
								class="nu-avatar-group"
								role="group"
								aria-label={limit === team.length ? 'Anggota tim' : 'Ringkasan tim'}
							>
								{#each team.slice(0, limit) as [, , name, tone, src] (name)}
									<Avatar {name} {tone} src={showPhoto ? src : undefined} />
								{/each}
								{#if limit < team.length}
									<span
										class="nu-avatar"
										data-tone="neutral"
										role="img"
										aria-label={team.length - limit + ' anggota lainnya'}
									>
										+{team.length - limit}
									</span>
								{/if}
							</div>
							<span class="caption">
								{limit === team.length ? 'Lengkap' : 'Ringkas'}
							</span>
						</div>
					{/each}
				</div>
			</div>
		</div>
	</div>
</div>

<style>
	.avatar-examples {
		width: 100%;
		container-type: inline-size;
		padding-top: 8px;
	}
	.nu-card {
		border-color: var(--nu-line);
	}
	.profile {
		display: flex;
		gap: 16px;
		align-items: center;
		padding: 20px 24px;
	}
	.profile button {
		min-width: 110px;
	}
	.examples {
		display: grid;
		grid-template-columns: 1fr 1fr;
	}
	.examples > div {
		min-width: 0;
		padding: 18px 20px 20px;
		border-top: 1px solid var(--nu-line);
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	.examples > div:nth-child(even) {
		border-left: 1px solid var(--nu-line);
	}
	h2 {
		font: 600 14px/20px var(--nu-font-sans);
	}
	.samples {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		align-items: center;
		flex: 1;
	}
	.sample {
		display: grid;
		justify-items: center;
		gap: 10px;
	}
	.caption {
		color: var(--nu-ink-soft);
		text-align: center;
		font: 400 12px/16px var(--nu-font-sans);
	}
	.sizes {
		grid-template-columns: repeat(5, auto);
		align-items: end;
		justify-content: space-around;
	}
	.sizes .caption {
		font-weight: 500;
		text-transform: uppercase;
	}
	small {
		display: block;
		color: var(--nu-muted);
		font: 400 11px/16px var(--nu-font-mono);
		text-transform: none;
	}
	.groups {
		grid-template-columns: auto auto;
		justify-content: space-around;
		gap: 8px;
	}
	@container (max-width:620px) {
		.examples {
			grid-template-columns: 1fr;
		}
		.examples > div:nth-child(even) {
			border-left: 0;
		}
		.examples > div,
		.profile {
			padding: 16px;
		}
		.profile {
			gap: 12px;
		}
	}
	@container (max-width:340px) {
		.profile {
			display: grid;
			grid-template-columns: auto 1fr;
		}
		.profile button {
			grid-column: 1/-1;
		}
		.examples > div {
			padding-inline: 10px;
		}
		.groups {
			display: flex;
			flex-wrap: wrap;
		}
	}
</style>
