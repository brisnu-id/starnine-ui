<script lang="ts">
	import type { Component } from 'svelte';
	import { browser } from '$app/env';
	import { resolve } from '$app/paths';
	import { PageHeader } from '#lib';
	import Code from '../../Code.svelte';
	import CopyButton from '../../CopyButton.svelte';
	import Customize from '../../Customize.svelte';
	import Playground from '../../Playground.svelte';
	import { categories, tailwindNote } from '../../docs';
	import { playgrounds } from '../../playground';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// logos from svgl.app; the button text names them, so they are decorative
	const icons = import.meta.glob<string>('../../icons/*.svg', {
		query: '?url',
		import: 'default',
		eager: true
	});
	const previews = import.meta.glob<Component>('../../examples/*.svelte', {
		import: 'default',
		eager: true
	});
	// lazy: effects pull in three, gsap and friends, and only run in the browser
	const effects = import.meta.glob<Component>('../../effects/*.svelte', { import: 'default' });

	// one set of values per component, so they survive moving between pages
	const settings = $state(
		Object.fromEntries(
			Object.entries(playgrounds).map(([name, { values }]) => [name, { ...values }])
		)
	);

	const doc = $derived(data.doc);
	const Preview = $derived(previews[`../../examples/${doc.name}.svelte`]);
	const playground = $derived(playgrounds[doc.name]);
	const category = $derived(
		categories.find((item) => item.docs.some(({ name }) => name === doc.name))?.name
	);

	// kept while moving between components: the page itself stays mounted
	let tab = $state<'preview' | 'code'>('preview');
	let framework = $state('React');
	let runner = $state(0);
	let replay = $state(0);
	// not every page has every framework (effects are Svelte only, Illustration is React only)
	const current = $derived(
		data.examples.find((item) => item.framework === framework) ?? data.examples[0]
	);

	const tabs = [
		['preview', 'Pratinjau'],
		['code', 'Kode']
	] as const;

	function onTabKey(event: KeyboardEvent) {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		event.preventDefault();
		tab = tab === 'preview' ? 'code' : 'preview';
		document.getElementById(`tab-${tab}`)?.focus();
	}
</script>

<svelte:head>
	<title>{doc.title} · Design System 9</title>
</svelte:head>

{#snippet toggle(
	label: string,
	options: readonly string[],
	selected: number,
	pick: (index: number) => void
)}
	<div class="flex flex-wrap gap-1" role="group" aria-label={label}>
		{#each options as option, index (option)}
			<button
				type="button"
				class="nu-btn nu-btn-ghost min-h-9 px-3 py-1.5 aria-pressed:bg-(--nu-stone) aria-pressed:text-(--nu-ink)"
				aria-pressed={index === selected}
				onclick={() => pick(index)}
			>
				<img
					class="size-4"
					src={icons[`../../icons/${option.split(' ')[0].toLowerCase()}.svg`]}
					alt=""
				/>
				{option}
			</button>
		{/each}
	</div>
{/snippet}

<!-- keyed so each component animates in and no example's state carries over -->
{#key doc.name}
	<main data-reveal class="flex min-w-0 flex-col gap-8">
		<PageHeader eyebrow={category} title={doc.title} description={doc.description}>
			{#snippet actions()}
				<CopyButton text={data.markdown} label="Salin halaman" />
				<a
					class="nu-btn nu-btn-outline"
					href={resolve('/docs/components/[name].md', { name: doc.name })}
					data-sveltekit-reload
				>
					.md
				</a>
			{/snippet}
		</PageHeader>

		<div class="flex flex-col gap-6">
			<div class="relative flex border-b border-(--nu-line)" role="tablist" aria-label="Tampilan">
				<!-- one underline that slides to the selected tab; the tabs share a width for that -->
				<span
					class={[
						'absolute bottom-0 left-0 h-0.5 w-28 bg-(--nu-primary) transition-transform duration-300 ease-out motion-reduce:transition-none',
						tab === 'code' && 'translate-x-full'
					]}
					aria-hidden="true"
				></span>
				{#each tabs as [id, label] (id)}
					<button
						type="button"
						role="tab"
						id="tab-{id}"
						class="w-28 py-2.5 text-sm font-medium text-(--nu-muted) transition-colors hover:text-(--nu-ink) aria-selected:text-(--nu-ink)"
						aria-selected={tab === id}
						aria-controls="panel-{id}"
						tabindex={tab === id ? 0 : -1}
						onclick={() => (tab = id)}
						onkeydown={onTabKey}
					>
						{label}
					</button>
				{/each}
			</div>

			<div
				class="switch-in flex flex-col gap-8"
				role="tabpanel"
				id="panel-preview"
				aria-labelledby="tab-preview"
				hidden={tab !== 'preview'}
			>
				<div
					class={[
						'nu-card relative grid min-h-80 place-items-center',
						doc.effect ? 'overflow-hidden' : 'overflow-x-clip px-6 py-14'
					]}
				>
					<button
						type="button"
						class="nu-btn nu-btn-ghost absolute top-2 right-2 z-10 min-h-9 px-3 py-1.5"
						onclick={() => replay++}
					>
						Ulangi
					</button>
					{#key replay}
						<div class="switch-in flex w-full justify-center">
							{#if doc.effect}
								<!-- not on the server: the import would load the effect's libraries there -->
								{#if browser}
									{#await effects[`../../effects/${doc.name}.svelte`]() then Effect}
										<Effect />
									{/await}
								{/if}
							{:else if playground}
								<Playground name={doc.name} values={settings[doc.name]} />
							{:else}
								<Preview />
							{/if}
						</div>
					{/key}
				</div>

				{#if playground}
					<Customize {playground} bind:values={settings[doc.name]} />
				{/if}

				{#if doc.name === 'button'}
					<section class="flex flex-col gap-3" id="contoh-penggunaan">
						<h2 class="nu-heading text-xl">Contoh penggunaan</h2>
						<Preview />
					</section>
				{/if}

				{#if data.props}
					<section class="flex flex-col gap-3" id="props">
						<h2 class="nu-heading text-xl">Props</h2>
						<Code {...data.props} />
					</section>
				{/if}

				<section class="flex flex-col gap-3" id="dependensi">
					<h2 class="nu-heading text-xl">Dependensi</h2>
					{#if data.dependencies.length}
						<ul class="nu-actions">
							{#each data.dependencies as dependency (dependency)}
								<li class="nu-badge font-mono">{dependency}</li>
							{/each}
						</ul>
					{:else}
						<p class="nu-page-description">Tidak ada. Cukup file komponen dan gaya NU UI.</p>
					{/if}
				</section>
			</div>

			<div
				class="switch-in flex flex-col gap-8"
				role="tabpanel"
				id="panel-code"
				aria-labelledby="tab-code"
				hidden={tab !== 'code'}
			>
				{@render toggle(
					'Framework',
					data.examples.map((item) => item.framework),
					data.examples.indexOf(current),
					(index) => (framework = data.examples[index].framework)
				)}

				<section class="flex flex-col gap-3" id="pasang">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<h2 class="nu-heading text-xl">Pasang</h2>
						{@render toggle('Package manager', data.runners, runner, (index) => (runner = index))}
					</div>
					{#key current.install[runner]}
						<div class="switch-in"><Code {...current.install[runner]} /></div>
					{/key}
				</section>

				<section class="flex flex-col gap-3" id="contoh">
					<h2 class="nu-heading text-xl">Contoh</h2>
					{#if playground && doc.name !== 'button'}
						<div class="nu-card p-6"><Preview /></div>
					{/if}
					{#key current.framework}
						<div class="switch-in"><Code {...current.example} /></div>
					{/key}
					{#if current.framework === 'React' || current.framework === 'Svelte'}
						<p class="nu-page-description">{tailwindNote}</p>
					{/if}
				</section>

				{#if doc.classes}
					<section class="flex flex-col gap-3" id="class">
						<h2 class="nu-heading text-xl">Class CSS</h2>
						<p class="nu-page-description">Untuk React dan HTML biasa.</p>
						<p class="m-0 font-mono text-sm leading-relaxed">{doc.classes}</p>
					</section>
				{/if}
			</div>
		</div>

		<nav class="grid gap-3 sm:grid-cols-2" aria-label="Komponen lain">
			{#if data.previous}
				<a
					class="nu-card p-4 hover:border-(--nu-brand-500)"
					href={resolve('/docs/components/[name]', { name: data.previous.name })}
				>
					<span class="nu-label-mono block">Sebelumnya</span>
					<span class="nu-heading">← {data.previous.title}</span>
				</a>
			{/if}
			{#if data.next}
				<a
					class="nu-card p-4 text-right hover:border-(--nu-brand-500) sm:col-start-2"
					href={resolve('/docs/components/[name]', { name: data.next.name })}
				>
					<span class="nu-label-mono block">Berikutnya</span>
					<span class="nu-heading">{data.next.title} →</span>
				</a>
			{/if}
		</nav>
	</main>
{/key}
