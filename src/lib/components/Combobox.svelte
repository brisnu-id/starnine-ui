<script lang="ts">
	import { tick } from 'svelte';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	interface Option {
		value: string;
		label: string;
	}

	interface Props extends Omit<HTMLButtonAttributes, 'value' | 'type'> {
		options: Option[];
		value?: string;
		/** Sent with the form, from a hidden input. */
		name?: string;
		placeholder?: string;
		/** Placeholder of the search box. */
		search?: string;
		/** Shown when nothing matches the search. */
		empty?: string;
	}

	let {
		options,
		value = $bindable(''),
		name,
		placeholder = 'Pilih',
		search = 'Cari…',
		empty = 'Tidak ditemukan',
		class: className,
		...rest
	}: Props = $props();

	const id = $props.id();
	let open = $state(false);
	let query = $state('');
	let active = $state(0);
	let trigger = $state<HTMLButtonElement>();
	let list = $state<HTMLUListElement>();

	const selected = $derived(options.find((option) => option.value === value));
	const shown = $derived(
		options.filter((option) => option.label.toLowerCase().includes(query.trim().toLowerCase()))
	);

	function show() {
		query = '';
		open = true;
		active = Math.max(0, options.indexOf(selected!));
		void tick().then(() => move(active));
	}

	function close(refocus = false) {
		open = false;
		if (refocus) trigger?.focus();
	}

	function choose(option: Option) {
		value = option.value;
		close(true);
	}

	function move(index: number) {
		active = Math.min(Math.max(index, 0), shown.length - 1);
		// scroll only the list: scrollIntoView would also move the page
		const item = list?.children[active] as HTMLElement | undefined;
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
			Escape: () => close(true),
			Tab: () => close()
		};
		if (!keys[event.key]) return;
		if (event.key !== 'Tab') event.preventDefault();
		keys[event.key]();
	}
</script>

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
		class={['nu-input', 'nu-combobox-trigger', className]}
		aria-haspopup="listbox"
		aria-expanded={open}
		aria-controls={open ? `${id}-list` : undefined}
		onclick={() => (open ? close() : show())}
		onkeydown={(event) => {
			if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
				event.preventDefault();
				show();
			}
		}}
	>
		<span class={selected ? undefined : 'nu-combobox-placeholder'}>
			{selected?.label ?? placeholder}
		</span>
	</button>
	{#if name}<input type="hidden" {name} {value} />{/if}
	{#if open}
		<div class="nu-combobox-panel">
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
			<ul class="nu-combobox-list" id="{id}-list" role="listbox" bind:this={list}>
				{#each shown as option, index (option.value)}
					<li
						class="nu-combobox-option"
						id="{id}-{index}"
						role="option"
						aria-selected={option.value === value}
						data-active={index === active || undefined}
						onmousedown={(event) => {
							// mousedown, not click, so focus stays in the search box; the keys are handled there
							event.preventDefault();
							choose(option);
						}}
						onmousemove={() => (active = index)}
					>
						{option.label}
					</li>
				{:else}
					<li class="nu-combobox-empty">{empty}</li>
				{/each}
			</ul>
		</div>
	{/if}
</div>
