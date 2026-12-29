'use client';

import { useId, useEffect, useRef } from 'react';
import { dropdownMenu } from './dropdownMenu';

interface DropdownItem {
	label: string;
	href?: string;
	disabled?: boolean;
	onSelect?: () => void;
}

interface Props {
	label: string;
	items: readonly DropdownItem[];
	current?: string;
	align?: 'start' | 'end';
	onSelect?: (item: DropdownItem) => void;
}

export default function Dropdown({ label, items, current, align = 'start', onSelect }: Props) {
	const id = useId();
	const root = useRef<HTMLDivElement>(null);
	useEffect(() => dropdownMenu(root.current!), []);
	function select(item: DropdownItem) {
		item.onSelect?.();
		onSelect?.(item);
	}
	return (
		<div className="nu-dropdown" data-align={align} ref={root}>
			<button
				type="button"
				className="nu-btn nu-btn-outline nu-dropdown-trigger"
				aria-haspopup="menu"
				popoverTarget={id}
				aria-controls={id}
				aria-expanded="false"
				disabled={!items.length}
				data-current={items.some((item) => item.href && item.href === current)}
			>
				<span>{label}</span>
				<svg
					aria-hidden="true"
					width="16"
					height="16"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					strokeWidth="2"
					strokeLinecap="round"
					strokeLinejoin="round"
				>
					<path d="m6 9 6 6 6-6" />
				</svg>
			</button>
			<div
				id={id}
				className="nu-dropdown-menu"
				role="menu"
				aria-label={label}
				tabIndex={-1}
				popover="auto"
			>
				{items.map((item) =>
					item.href && !item.disabled ? (
						<a
							key={item.href}
							href={item.href}
							role="menuitem"
							tabIndex={-1}
							aria-current={item.href === current ? 'page' : undefined}
							onClick={() => select(item)}
						>
							{item.label}
						</a>
					) : (
						<button
							key={item.label}
							type="button"
							role="menuitem"
							tabIndex={-1}
							disabled={item.disabled}
							onClick={() => select(item)}
						>
							{item.label}
						</button>
					)
				)}
			</div>
		</div>
	);
}
