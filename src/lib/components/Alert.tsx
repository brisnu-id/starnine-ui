import type { ReactNode } from 'react';

interface Props {
	tone?: 'success' | 'info' | 'warning' | 'danger';
	title?: string;
	children: ReactNode;
}

export default function Alert({ tone = 'info', title, children }: Props) {
	return (
		<div className={`nu-alert nu-alert-${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
			{title && <strong className="nu-alert-title">{title}</strong>}
			{children}
		</div>
	);
}
