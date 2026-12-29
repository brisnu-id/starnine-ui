<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	interface Option {
		value: string;
		label: string;
		/** Options with the same group are listed together under its name. */
		group?: string;
	}

	interface Props extends Omit<HTMLButtonAttributes, 'value' | 'type'> {
		options: Option[];
		value?: string;
		/** Sent with the form, from a hidden input. */
		name?: string;
		placeholder?: string;
		/** Placeholder of the search box. */
		search?: string;
		searchable?: boolean;
		/** Shown when nothing matches the search. */
		empty?: string;
	}

	let {
		options,
		value = $bindable(''),
		name,
		placeholder = 'Pilih',
		search = 'Cari…',
		searchable = true,
		empty = 'Tidak ditemukan',
		class: className,
		disabled,
		form,
		...rest
	}: Props = $props();

	const id = $props.id();
	const initialValue = untrack(() => value);
	let open = $state(false);
	let query = $state('');
	let active = $state(0);
	let trigger = $state<HTMLButtonElement>();
	let list = $state<HTMLUListElement>();

	const selected = $derived(options.find((option) => option.value === value));
	/** Matching options by group, in the order each group first appears; the search also matches group names. */
	const groups = $derived.by(() => {
		const words = searchable ? query.trim().toLowerCase() : '';
		const matching = options.filter((option) =>
			`${option.label} ${option.group ?? ''}`.toLowerCase().includes(words)
		);
		return [...Map.groupBy(matching, (option) => option.group)];
	});
	/** The same options flat, in screen order, for the keyboard. */
	const shown = $derived(groups.flatMap(([, items]) => items));

	function show() {
		query = '';
		if (!searchable) trigger?.focus();
		open = true;
		active = Math.max(0, shown.indexOf(selected!));
		void tick().then(() => move(active));
	}

	function close(refocus = false) {
		open = false;
		if (refocus) trigger?.focus();
	}

	function closeOnOutsideClick(event: MouseEvent) {
		const widget = trigger?.parentElement;
		if (!searchable && open && widget && !event.composedPath().includes(widget)) close();
	}

	function choose(option: Option) {
		value = option.value;
		close(true);
	}

	function move(index: number) {
		active = Math.min(Math.max(index, 0), shown.length - 1);
		// scroll only the list: scrollIntoView would also move the page
		const item = document.getElementById(`${id}-${active}`);
		if (list && item) {
			if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop - 4;
			else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight)
				list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight + 4;
		}
	}

	function onkeydown(event: KeyboardEvent) {
		const keys: Record<string, () => void> = {
			ArrowDown: () => move(active + 1),
			ArrowUp: () => move(active - 1),
			Home: () => move(0),
			End: () => move(shown.length - 1),
			Enter: () => shown[active] && choose(shown[active]),
			' ': () => shown[active] && choose(shown[active]),
			Escape: () => close(true),
			Tab: () => close()
		};
		if (!keys[event.key] || (searchable && event.key === ' ')) return;
		if (event.key !== 'Tab') event.preventDefault();
		keys[event.key]();
	}
</script>

<svelte:window onclick={closeOnOutsideClick} />

{#snippet item(option: Option)}
	{@const index = shown.indexOf(option)}
	<!-- svelte-ignore a11y_click_events_have_key_events (keyboard selection is handled by the focused combobox) -->
	<li
		class="nu-combobox-option"
		id="{id}-{index}"
		role="option"
		aria-selected={option.value === value}
		data-active={index === active || undefined}
		onmousedown={(event) => event.preventDefault()}
		onclick={() => choose(option)}
		onmousemove={() => (active = index)}
	>
		{option.label}
	</li>
{/snippet}

<div
	class="nu-combobox"
	onfocusout={(event) => {
		// close when focus leaves the whole widget, not when it moves inside it
		if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close();
	}}
>
	<button
		{...rest}
		bind:this={trigger}
		type="button"
		{disabled}
		{form}
		role={searchable ? undefined : 'combobox'}
		class={['nu-input', 'nu-combobox-trigger', className]}
		aria-haspopup="listbox"
		aria-expanded={open && !disabled}
		aria-activedescendant={!searchable && open && !disabled && shown[active]
			? id + '-' + active
			: undefined}
		aria-controls={open && !disabled ? `${id}-list` : undefined}
		onclick={() => (open ? close() : show())}
		onkeydown={(event) => {
			if (!searchable && open) {
				onkeydown(event);
			} else if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
				event.preventDefault();
				show();
			}
		}}
	>
		<span class={selected ? undefined : 'nu-combobox-placeholder'}>
			{selected?.label ?? placeholder}
		</span>
	</button>
	{#if name || !searchable}
		<input
			type="hidden"
			{name}
			{value}
			{disabled}
			{form}
			{@attach (input: HTMLInputElement) => {
				if (searchable) return;
				const owner = input.form;
				function reset(event: Event) {
					queueMicrotask(() => {
						if (event.defaultPrevented) return;
						value = initialValue;
						close();
					});
				}
				owner?.addEventListener('reset', reset);
				return () => owner?.removeEventListener('reset', reset);
			}}
		/>
	{/if}
	{#if open && !disabled}
		<div class="nu-combobox-panel">
			{#if searchable}
				<input
					class="nu-combobox-search"
					type="text"
					role="combobox"
					autocomplete="off"
					aria-label={search}
					aria-autocomplete="list"
					aria-expanded="true"
					aria-controls="{id}-list"
					aria-activedescendant={shown[active] ? `${id}-${active}` : undefined}
					placeholder={search}
					bind:value={query}
					oninput={() => move(0)}
					{onkeydown}
					{@attach (input: HTMLInputElement) => input.focus()}
				/>
			{/if}
			<ul
				class="nu-combobox-list"
				aria-label="Pilihan"
				id="{id}-list"
				role="listbox"
				bind:this={list}
			>
				{#each groups as [group, items], g (group)}
					{#if group}
						<li role="presentation">
							<ul role="group" aria-labelledby="{id}-group-{g}">
								<li class="nu-combobox-group" id="{id}-group-{g}" role="presentation">{group}</li>
								{#each items as option (option.value)}{@render item(option)}{/each}
							</ul>
						</li>
					{:else}
						{#each items as option (option.value)}{@render item(option)}{/each}
					{/if}
				{:else}
					<li class="nu-combobox-empty">{empty}</li>
				{/each}
			</ul>
		</div>
	{/if}
</div>
