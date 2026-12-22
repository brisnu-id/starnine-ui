import type { ReactNode } from 'react';

interface Props {
	title?: string;
	actions?: ReactNode;
	children: ReactNode;
}

export default function Card({ title, actions, children }: Props) {
	return (
		<div className="nu-card">
			{(title || actions) && (
				<div className="nu-card-header">
					{title && <h3 className="nu-card-title">{title}</h3>}
					{actions}
				</div>
			)}
			<div className="nu-card-body">{children}</div>
		</div>
	);
}
