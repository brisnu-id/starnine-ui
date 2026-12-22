import type { ReactNode } from 'react';

interface Props {
	title: string;
	eyebrow?: string;
	description?: string;
	actions?: ReactNode;
}

export default function PageHeader({ title, eyebrow, description, actions }: Props) {
	return (
		<header className="nu-page-header">
			<div>
				{eyebrow && <p className="nu-label-mono">{eyebrow}</p>}
				<h1 className="nu-page-title">{title}</h1>
				{description && <p className="nu-page-description">{description}</p>}
			</div>
			{actions && <div className="nu-actions">{actions}</div>}
		</header>
	);
}
