import type { ReactNode } from 'react';

interface Props {
	title?: string;
	actions?: ReactNode;
	footer?: ReactNode;
	children: ReactNode;
}

export default function Card({ title, actions, footer, children }: Props) {
	return (
		<div className="nu-card">
			{(title || actions) && (
				<div className="nu-card-header">
					{title && <h3 className="nu-card-title">{title}</h3>}
					{actions}
				</div>
			)}
			<div className="nu-card-body">{children}</div>
			{footer != null && <div className="nu-card-footer">{footer}</div>}
		</div>
	);
}
