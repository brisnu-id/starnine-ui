'use client';

import Dropdown from './Dropdown';
import { useId, useRef, useState, type ReactNode } from 'react';

interface Props {
	brand: ReactNode;
	items: readonly (
		| { label: string; href: string }
		| { label: string; items: readonly { label: string; href: string }[] }
	)[];
	current?: string;
	actions?: ReactNode;
	label?: string;
}

export default function Navbar({
	brand,
	items,
	current,
	actions,
	label = 'Navigasi utama'
}: Props) {
	const id = useId();
	const toggle = useRef<HTMLButtonElement>(null);
	const [open, setOpen] = useState(false);
	return (
		<nav
			className="nu-navbar"
			aria-label={label}
			onKeyDown={(event) => {
				if (event.key === 'Escape' && open) {
					setOpen(false);
					toggle.current?.focus();
				}
			}}
		>
			<div className="nu-navbar-row">
				{brand}
				<button
					type="button"
					className="nu-btn nu-btn-outline nu-navbar-toggle"
					ref={toggle}
					aria-expanded={open}
					aria-controls={id}
					onClick={() => setOpen(!open)}
				>
					<svg
						width="18"
						height="18"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="2"
						aria-hidden="true"
					>
						<path d={open ? 'M5 5l14 14M5 19L19 5' : 'M3 6h18M3 12h18M3 18h18'} />
					</svg>
					<span>Menu</span>
				</button>
				<div id={id} className="nu-navbar-panel" data-open={open}>
					<div className="nu-nav">
						{items.map((item) =>
							'items' in item ? (
								<Dropdown
									key={item.label}
									label={item.label}
									items={item.items}
									current={current}
									onSelect={() => setOpen(false)}
								/>
							) : (
								<a
									key={item.href}
									href={item.href}
									aria-current={current === item.href ? 'page' : undefined}
									onClick={() => setOpen(false)}
								>
									{item.label}
								</a>
							)
						)}
					</div>
					{actions && <div className="nu-actions">{actions}</div>}
				</div>
			</div>
		</nav>
	);
}
