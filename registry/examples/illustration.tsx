'use client';

import { useEffect, useRef } from 'react';
import { laptop, lockers, plug } from '@lucasmarkes/hairline';
import { padlockShut, qrTile, settleLogo } from './lib/nu-ui/components/illustrations.js';

const figures = {
	identity: settleLogo,
	padlock: padlockShut,
	plug,
	lockers,
	qr: qrTile,
	laptop
};

function Illustration({ name, label }: { name: keyof typeof figures; label: string }) {
	const element = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const figure = figures[name](element.current!, { label });
		return () => figure.destroy();
	}, [name, label]);

	return <div ref={element} className="nu-illustration" role="img" aria-label={label} />;
}

export function Example() {
	return (
		<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
			<Illustration name="identity" label="Logo Design System 9" />
			<Illustration name="padlock" label="Gembok" />
			<Illustration name="plug" label="Steker" />
			<Illustration name="lockers" label="Loker" />
			<Illustration name="qr" label="Kode QR" />
			<Illustration name="laptop" label="Laptop" />
		</div>
	);
}
