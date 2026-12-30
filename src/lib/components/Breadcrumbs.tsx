'use client';

import { Fragment, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { toggleBreadcrumbs } from './breadcrumbMotion';
import Tooltip from './Tooltip';

interface Props {
	items: readonly { label: string; href?: string }[];
	label?: string;
	separator?: 'chevron' | 'slash' | 'dot';
	homeIcon?: boolean;
	highlight?: boolean;
	collapsible?: boolean;
}

export default function Breadcrumbs({
	items,
	label = 'Jejak navigasi',
	separator = 'chevron',
	homeIcon = false,
	highlight = false,
	collapsible = false
}: Props) {
	const list = useRef<HTMLOListElement>(null);
	const [expanded, setExpanded] = useState(false);
	const toggleLabel = expanded ? 'Ringkas jalur' : 'Tampilkan jalur lengkap';
	const compact = collapsible && items.length > 3;
	if (!items.length) return null;
	return (
		<nav
			className="nu-breadcrumbs"
			aria-label={label}
			data-separator={separator}
			data-highlight={highlight}
		>
			<ol ref={list}>
				{items.map((item, index) => {
					const current = index === items.length - 1;
					const hidden = compact && !expanded && index !== 0 && !current;
					return (
						<Fragment key={index}>
							<li inert={hidden}>
								{current ? (
									<span aria-current="page">{item.label}</span>
								) : item.href && homeIcon && index === 0 ? (
									<Tooltip href={item.href} text={item.label} label={item.label}>
										<svg
											width="17"
											height="17"
											viewBox="0 0 24 24"
											fill="none"
											stroke="currentColor"
											strokeWidth="1.8"
											strokeLinejoin="round"
											aria-hidden="true"
										>
											<path d="M3 10 12 3l9 7v11h-7v-7h-4v7H3z" />
										</svg>
									</Tooltip>
								) : item.href ? (
									<a href={item.href}>{item.label}</a>
								) : (
									<span>{item.label}</span>
								)}
							</li>
							{compact && index === 0 && (
								<li>
									<Tooltip
										text={toggleLabel}
										label={toggleLabel}
										expanded={expanded}
										onClick={() =>
											toggleBreadcrumbs(list.current!, () =>
												flushSync(() => setExpanded(!expanded))
											)
										}
									>
										<svg
											width="18"
											height="18"
											viewBox="0 0 24 24"
											fill="currentColor"
											aria-hidden="true"
										>
											<circle cx="5" cy="12" r="2" />
											<rect x="10" y="10" width="4" height="4" rx="2" />
											<circle cx="19" cy="12" r="2" />
										</svg>
									</Tooltip>
								</li>
							)}
						</Fragment>
					);
				})}
			</ol>
		</nav>
	);
}
