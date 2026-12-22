import type { ReactNode } from 'react';

interface Props {
	title: string;
	description?: string;
	actions?: ReactNode;
}

export default function EmptyState({ title, description, actions }: Props) {
	return (
		<div className="nu-empty">
			<p className="nu-empty-title">{title}</p>
			{description && <p className="nu-empty-description">{description}</p>}
			{actions && <div className="nu-actions">{actions}</div>}
		</div>
	);
}
