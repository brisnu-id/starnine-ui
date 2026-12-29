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
	variant?: 'primary' | 'accent' | 'outline' | 'ghost';
	size?: 'sm' | 'md' | 'lg';
	disabled?: boolean;
	/** Show an ellipsis and use label as its accessible name. */
	iconOnly?: boolean;
	onSelect?: (item: DropdownItem) => void;
}

export default function Dropdown({
	label,
	items,
	current,
	align = 'start',
	variant = 'outline',
	size = 'md',
	disabled = false,
	iconOnly = false,
	onSelect
}: Props) {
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
				className={[
					'nu-btn nu-dropdown-trigger',
					`nu-btn-${variant}`,
					size !== 'md' && `nu-btn-${size}`
				]
					.filter(Boolean)
					.join(' ')}
				aria-haspopup="menu"
				popoverTarget={id}
				aria-controls={id}
				aria-expanded="false"
				disabled={disabled || !items.length}
				aria-label={iconOnly ? label : undefined}
				title={iconOnly ? label : undefined}
				data-current={items.some((item) => item.href && item.href === current)}
			>
				{iconOnly ? (
					<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
						<circle cx="5" cy="12" r="2" />
						<circle cx="12" cy="12" r="2" />
						<circle cx="19" cy="12" r="2" />
					</svg>
				) : (
					<>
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
					</>
				)}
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
