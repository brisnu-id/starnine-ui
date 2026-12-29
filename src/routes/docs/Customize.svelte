<script lang="ts">
	import Button from '#lib/components/Button.svelte';
	import Select from '#lib/components/Select.svelte';
	import Code from './Code.svelte';
	import type { Playground, Values } from './playground';

	let {
		playground,
		values = $bindable(),
		showCode = true
	}: { playground: Playground; values: Values; showCode?: boolean } = $props();

	const id = $props.id();
	const changed = $derived(JSON.stringify(values) !== JSON.stringify(playground.values));
</script>

<section class="nu-card" aria-labelledby="{id}-title">
	<div class="nu-card-header">
		<h2 class="nu-card-title" id="{id}-title">Atur</h2>
		<Button variant="ghost" disabled={!changed} onclick={() => (values = { ...playground.values })}>
			Kembalikan
		</Button>
	</div>
	<div class="nu-card-body grid grid-cols-[minmax(0,1fr)] gap-6">
		<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			{#each playground.controls as control (control.prop)}
				{@const inputId = `${id}-${control.prop}`}
				{#if control.type === 'switch'}
					<label class="nu-choice nu-choice-card self-end">
						<input
							type="checkbox"
							bind:checked={
								() => Boolean(values[control.prop]), (checked) => (values[control.prop] = checked)
							}
						/>
						{control.label}
					</label>
				{:else}
					<div class="nu-field">
						<label class="nu-label flex justify-between" for={inputId}>
							{control.label}
							{#if control.type === 'range'}
								<span class="font-mono text-(--nu-muted)">
									{values[control.prop]}{control.unit}
								</span>
							{/if}
						</label>
						{#if control.type === 'select'}
							<Select
								--nu-select-width="100%"
								id={inputId}
								options={control.options.map((option) => ({ value: option, label: option }))}
								bind:value={
									() => String(values[control.prop]), (value) => (values[control.prop] = value)
								}
							/>
						{:else if control.type === 'range'}
							<input
								class="h-11 accent-(--nu-primary)"
								type="range"
								id={inputId}
								min={control.min}
								max={control.max}
								step={control.step}
								bind:value={values[control.prop]}
							/>
						{:else}
							<input class="nu-input" id={inputId} bind:value={values[control.prop]} />
						{/if}
					</div>
				{/if}
			{/each}
		</div>
		{#if showCode}
			<Code code={playground.code(values)} />
		{/if}
	</div>
</section>
