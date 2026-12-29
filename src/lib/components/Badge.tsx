import type { ReactNode } from 'react';

interface Props {
	size?: 'sm' | 'md' | 'lg';
	tone?: 'neutral' | 'success' | 'info' | 'cyan' | 'warning' | 'danger' | 'accent';
	children: ReactNode;
}

export default function Badge({ tone = 'neutral', size = 'md', children }: Props) {
	return (
		<span data-size={size} className={`nu-badge nu-badge-${tone}`}>
			{children}
		</span>
	);
}
