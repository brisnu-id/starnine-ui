'use client';

import { useState } from 'react';
import Combobox from '@/lib/nu-ui/components/Combobox';
import Field from '@/lib/nu-ui/components/Field';

const islands = {
	Sumatera: ['Aceh', 'Sumatera Utara', 'Riau', 'Lampung'],
	Jawa: ['DKI Jakarta', 'Jawa Barat', 'Jawa Tengah', 'DI Yogyakarta', 'Jawa Timur', 'Banten'],
	'Bali dan Nusa Tenggara': ['Bali', 'Nusa Tenggara Barat', 'Nusa Tenggara Timur']
};
const regions = Object.entries(islands).flatMap(([group, names]) =>
	names.map((name) => ({
		value: name.toLowerCase().replaceAll(' ', '-'),
		label: `PWNU ${name}`,
		group
	}))
);

export function Example() {
	const [region, setRegion] = useState('jawa-timur');

	return (
		<div className="grid gap-4 sm:grid-cols-2">
			<Field label="Wilayah" hint="Buka, lalu ketik untuk mencari.">
				{(control) => (
					<Combobox
						options={regions}
						value={region}
						onChange={setRegion}
						name="wilayah"
						{...control}
					/>
				)}
			</Field>
			<Field label="Wilayah tujuan">
				{(control) => (
					<Combobox
						options={regions}
						placeholder="Pilih wilayah"
						search="Cari wilayah…"
						{...control}
					/>
				)}
			</Field>
		</div>
	);
}
