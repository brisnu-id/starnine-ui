import type { ReactNode } from 'react';

interface Props {
	tone?: 'neutral' | 'success' | 'info' | 'cyan' | 'warning' | 'danger' | 'accent';
	children: ReactNode;
}

export default function Badge({ tone = 'neutral', children }: Props) {
	return <span className={`nu-badge nu-badge-${tone}`}>{children}</span>;
}
