'use client';

import { useEffect, useRef } from 'react';
import { laptop, lockers, plug } from '@lucasmarkes/hairline';
import { padlockShut, qrTile, settleLogo } from './illustrations.js';

const figures = {
	identity: [settleLogo, 'Ubin layanan mengelilingi logo Design System 9'],
	padlock: [padlockShut, 'Gembok terkunci'],
	plug: [plug, 'Steker dan stopkontak'],
	lockers: [lockers, 'Deretan loker dengan satu pintu terbuka'],
	qr: [qrTile, 'Kode QR yang sedang dipindai'],
	laptop: [laptop, 'Laptop terbuka']
} as const;

interface Props {
	name: 'identity' | 'padlock' | 'plug' | 'lockers' | 'qr' | 'laptop';
	/** Text for screen readers; every illustration has a default. */
	label?: string;
}

export default function Illustration({ name, label }: Props) {
	const element = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const mounted = figures[name][0](element.current!);
		return () => mounted.destroy();
	}, [name]);

	return (
		<div
			ref={element}
			className="nu-illustration"
			role="img"
			aria-label={label ?? figures[name][1]}
		/>
	);
}
