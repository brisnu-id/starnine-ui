'use client';

import { useState } from 'react';
import Dropdown from '@/lib/nu-ui/components/Dropdown';

const links = [
	{ label: 'Panduan', href: '/docs' },
	{ label: 'Komponen', href: '/docs/components' },
	{ label: 'Spasi', href: '/docs/spacing' },
	{ label: 'Pedoman brand', href: '/brand' }
];

export function Example() {
	const [pinned, setPinned] = useState(false);
	const [archived, setArchived] = useState(false);
	return (
		<div className="grid gap-6">
			<div className="nu-actions">
				<Dropdown variant="primary" label="Panduan" items={links.slice(0, 3)} />
				<Dropdown variant="accent" label="Desain" items={links.slice(2)} />
				<Dropdown variant="outline" label="Sumber daya" items={links} />
				<Dropdown variant="ghost" label="Lainnya" items={links.slice(1)} />
			</div>
			<div className="nu-actions">
				<Dropdown
					label="Dokumentasi"
					current="/docs/components/dropdown"
					items={[
						{ label: 'Button', href: '/docs/components/button' },
						{ label: 'Dropdown', href: '/docs/components/dropdown' },
						{ label: 'Select', href: '/docs/components/select' }
					]}
				/>
				<Dropdown
					label="Katalog"
					items={[links[1], { label: 'Template', disabled: true }, links[2]]}
				/>
				<Dropdown label="Ekspor" disabled items={[{ label: 'PDF' }, { label: 'CSV' }]} />
			</div>
			<div className="nu-actions">
				{(['sm', 'md', 'lg'] as const).map((size) => (
					<Dropdown key={size} label="Menu" size={size} items={links} />
				))}
			</div>
			<div className="nu-card flex items-center gap-3 p-3">
				<div className="flex-1">
					<p>Laporan bulanan.pdf</p>
					<p role="status">{archived ? 'Diarsipkan' : pinned ? 'Disematkan' : 'Aktif'}</p>
				</div>
				<Dropdown
					label="Aksi dokumen"
					iconOnly
					size="sm"
					align="end"
					items={[
						{
							label: pinned ? 'Lepas sematan' : 'Sematkan',
							disabled: archived,
							onSelect: () => setPinned(!pinned)
						},
						{ label: archived ? 'Pulihkan' : 'Arsipkan', onSelect: () => setArchived(!archived) }
					]}
				/>
			</div>
		</div>
	);
}
