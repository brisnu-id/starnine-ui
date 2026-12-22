'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { ComponentProps, KeyboardEvent } from 'react';

interface Option {
	value: string;
	label: string;
	/** Options with the same group are listed together under its name. */
	group?: string;
}

interface Props extends Omit<
	ComponentProps<'button'>,
	'value' | 'defaultValue' | 'onChange' | 'type' | 'name'
> {
	options: Option[];
	/** Pass with onChange to control the value; leave out to let the component keep it. */
	value?: string;
	defaultValue?: string;
	onChange?: (value: string) => void;
	/** Sent with the form, from a hidden input. */
	name?: string;
	placeholder?: string;
	/** Placeholder of the search box. */
	search?: string;
	/** Shown when nothing matches the search. */
	empty?: string;
}

export default function Combobox({
	options,
	value,
	defaultValue = '',
	onChange,
	name,
	placeholder = 'Pilih',
	search = 'Cari…',
	empty = 'Tidak ditemukan',
	className,
	...rest
}: Props) {
	const id = useId();
	const [own, setOwn] = useState(defaultValue);
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState('');
	const [active, setActive] = useState(0);
	const trigger = useRef<HTMLButtonElement>(null);
	const list = useRef<HTMLUListElement>(null);

	const current = value ?? own;
	const selected = options.find((option) => option.value === current);

	// matching options by group, in the order each group first appears; the search also matches group names
	const words = query.trim().toLowerCase();
	const groups = new Map<string, Option[]>();
	for (const option of options) {
		if (!`${option.label} ${option.group ?? ''}`.toLowerCase().includes(words)) continue;
		const key = option.group ?? '';
		groups.set(key, [...(groups.get(key) ?? []), option]);
	}
	/** The same options flat, in screen order, for the keyboard. */
	const shown = [...groups.values()].flat();

	// scroll only the list: scrollIntoView would also move the page
	useEffect(() => {
		const box = list.current;
		const item = document.getElementById(`${id}-${active}`);
		if (!box || !item) return;
		if (item.offsetTop < box.scrollTop) box.scrollTop = item.offsetTop - 4;
		else if (item.offsetTop + item.offsetHeight > box.scrollTop + box.clientHeight)
			box.scrollTop = item.offsetTop + item.offsetHeight - box.clientHeight + 4;
	}, [id, active, open]);

	function show() {
		setQuery('');
		const all = [...new Set(options.map((option) => option.group ?? ''))].flatMap((group) =>
			options.filter((option) => (option.group ?? '') === group)
		);
		setActive(
			Math.max(
				0,
				all.findIndex((option) => option.value === current)
			)
		);
		setOpen(true);
	}

	function close(refocus = false) {
		setOpen(false);
		if (refocus) trigger.current?.focus();
	}

	function choose(option: Option) {
		setOwn(option.value);
		onChange?.(option.value);
		close(true);
	}

	const move = (index: number) => setActive(Math.min(Math.max(index, 0), shown.length - 1));

	function onKeyDown(event: KeyboardEvent) {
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

	const item = (option: Option) => {
		const index = shown.indexOf(option);
		return (
			<li
				key={option.value}
				className="nu-combobox-option"
				id={`${id}-${index}`}
				role="option"
				aria-selected={option.value === current}
				data-active={index === active || undefined}
				onMouseDown={(event) => {
					// mousedown, not click, so focus stays in the search box; the keys are handled there
					event.preventDefault();
					choose(option);
				}}
				onMouseMove={() => setActive(index)}
			>
				{option.label}
			</li>
		);
	};

	return (
		<div
			className="nu-combobox"
			onBlur={(event) => {
				// close when focus leaves the whole widget, not when it moves inside it
				if (!event.currentTarget.contains(event.relatedTarget)) close();
			}}
		>
			<button
				{...rest}
				ref={trigger}
				type="button"
				className={['nu-input', 'nu-combobox-trigger', className].filter(Boolean).join(' ')}
				aria-haspopup="listbox"
				aria-expanded={open}
				aria-controls={open ? `${id}-list` : undefined}
				onClick={() => (open ? close() : show())}
				onKeyDown={(event) => {
					if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
						event.preventDefault();
						show();
					}
				}}
			>
				<span className={selected ? undefined : 'nu-combobox-placeholder'}>
					{selected?.label ?? placeholder}
				</span>
			</button>
			{name && <input type="hidden" name={name} value={current} />}
			{open && (
				<div className="nu-combobox-panel">
					<input
						className="nu-combobox-search"
						type="text"
						role="combobox"
						autoComplete="off"
						aria-label={search}
						aria-autocomplete="list"
						aria-expanded="true"
						aria-controls={`${id}-list`}
						aria-activedescendant={shown[active] ? `${id}-${active}` : undefined}
						placeholder={search}
						value={query}
						onChange={(event) => {
							setQuery(event.target.value);
							setActive(0);
						}}
						onKeyDown={onKeyDown}
						autoFocus
					/>
					<ul className="nu-combobox-list" id={`${id}-list`} role="listbox" ref={list}>
						{[...groups].map(([group, items], g) =>
							group ? (
								<li key={group} role="presentation">
									<ul role="group" aria-labelledby={`${id}-group-${g}`}>
										<li className="nu-combobox-group" id={`${id}-group-${g}`} role="presentation">
											{group}
										</li>
										{items.map(item)}
									</ul>
								</li>
							) : (
								items.map(item)
							)
						)}
						{!shown.length && <li className="nu-combobox-empty">{empty}</li>}
					</ul>
				</div>
			)}
		</div>
	);
}
