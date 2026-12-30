'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { tooltipBehavior } from './tooltipBehavior';

interface Props {
	text: string;
	label?: string;
	href?: string;
	expanded?: boolean;
	side?: 'top' | 'right' | 'bottom' | 'left';
	tone?: 'dark' | 'light' | 'brand' | 'accent';
	delay?: number;
	arrow?: boolean;
	onClick?: () => void;
	children: ReactNode;
}

export default function Tooltip({
	text,
	label,
	href,
	expanded,
	side = 'top',
	tone = 'dark',
	delay = 180,
	arrow = true,
	onClick,
	children
}: Props) {
	const id = useId();
	const root = useRef<HTMLSpanElement>(null);
	useEffect(() => tooltipBehavior(root.current!), []);
	return (
		<span className="nu-tooltip" data-side={side} data-delay={delay} ref={root}>
			{href ? (
				<a
					href={href}
					onClick={onClick}
					className="nu-btn nu-btn-outline nu-btn-sm"
					aria-label={label}
					aria-describedby={label === text ? undefined : id}
				>
					<span>{children}</span>
				</a>
			) : (
				<button
					type="button"
					className="nu-btn nu-btn-outline nu-btn-sm"
					aria-label={label}
					aria-describedby={label === text ? undefined : id}
					aria-expanded={expanded}
					onClick={onClick}
				>
					<span>{children}</span>
				</button>
			)}
			<span
				id={id}
				role="tooltip"
				popover="manual"
				className="nu-tooltip-content"
				data-tone={tone}
				data-arrow={arrow}
			>
				<span className="nu-tooltip-surface" aria-hidden="true">
					<span className="nu-tooltip-previous"></span>
				</span>
				<span className="nu-tooltip-label">{text}</span>
			</span>
		</span>
	);
}
