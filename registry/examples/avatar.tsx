'use client';

import { useState } from 'react';
import Avatar from '@/lib/nu-ui/components/Avatar';

export function Example() {
	const [showPhoto, setShowPhoto] = useState(true);
	const photo = '/effects/demo/person.webp';
	return (
		<div className="grid gap-6">
			<div className="nu-actions">
				<Avatar name="Raka Putra" src={photo} />
				<Avatar name="Ayu Lestari" />
				<Avatar tone="blue" />
				<Avatar name="Nisa Rahma" tone="purple" shape="square" />
			</div>
			<div className="nu-actions">
				{(['xs', 'sm', 'md', 'lg', 'xl'] as const).map((size) => (
					<Avatar key={size} name="Raka Putra" src={photo} size={size} />
				))}
			</div>
			<div className="nu-actions">
				<Avatar name="Raka Putra" status="online" />
				<Avatar name="Ayu Lestari" tone="purple" status="away" />
				<Avatar name="Dimas Ali" tone="blue" status="busy" />
				<Avatar name="Nisa Rahma" tone="neutral" status="offline" />
			</div>
			<div className="nu-avatar-group" role="group" aria-label="Anggota tim">
				<Avatar name="Raka Putra" src={photo} />
				<Avatar name="Ayu Lestari" tone="purple" />
				<Avatar name="Dimas Ali" tone="blue" />
				<Avatar name="Nisa Rahma" tone="neutral" />
			</div>
			<div className="nu-card flex flex-wrap items-center gap-3 p-3">
				<Avatar
					name="Raka Putra"
					src={showPhoto ? photo : undefined}
					size="lg"
					status="online"
					decorative
				/>
				<div className="flex-1">
					<p>Raka Putra</p>
					<p>Admin · Online</p>
				</div>
				<button
					type="button"
					className="nu-btn nu-btn-outline nu-btn-sm"
					onClick={() => setShowPhoto(!showPhoto)}
				>
					{showPhoto ? 'Pakai inisial' : 'Pakai foto'}
				</button>
			</div>
		</div>
	);
}
