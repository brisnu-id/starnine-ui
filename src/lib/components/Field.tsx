'use client';

import { useId } from 'react';
import type { ReactNode } from 'react';

/** Spread onto a native input, select or textarea. */
interface Control {
	id: string;
	'aria-describedby': string | undefined;
	'aria-invalid': true | undefined;
}

interface Props {
	label: string;
	hint?: string;
	error?: string;
	children: (control: Control) => ReactNode;
}

export default function Field({ label, hint, error, children }: Props) {
	const id = useId();
	const message = error || hint;

	return (
		<div className="nu-field">
			<label className="nu-label" htmlFor={id}>
				{label}
			</label>
			{children({
				id,
				'aria-describedby': message ? `${id}-message` : undefined,
				'aria-invalid': error ? true : undefined
			})}
			{message && (
				<p id={`${id}-message`} className={error ? 'nu-error' : 'nu-hint'}>
					{message}
				</p>
			)}
		</div>
	);
}
