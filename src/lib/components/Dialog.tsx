'use client';

import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';

interface Props {
	open: boolean;
	/** Called when the dialog closes itself (Escape) so the caller can set `open` to false. */
	onClose: () => void;
	title: string;
	actions?: ReactNode;
	children: ReactNode;
}

// Native dialog: focus trap and Escape come from the browser.
export default function Dialog({ open, onClose, title, actions, children }: Props) {
	const id = useId();
	const dialog = useRef<HTMLDialogElement>(null);

	useEffect(() => {
		if (open) dialog.current?.showModal();
		else dialog.current?.close();
	}, [open]);

	return (
		<dialog ref={dialog} className="nu-dialog" aria-labelledby={`${id}-title`} onClose={onClose}>
			<h2 className="nu-dialog-title" id={`${id}-title`}>
				{title}
			</h2>
			{children}
			{actions && <div className="nu-actions">{actions}</div>}
		</dialog>
	);
}
