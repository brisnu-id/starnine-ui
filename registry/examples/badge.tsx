import Badge from '@/lib/nu-ui/components/Badge';

export function Example() {
	return (
		<div className="nu-actions">
			<Badge>Diterima</Badge>
			<Badge tone="cyan">Ditinjau</Badge>
			<Badge tone="warning">Diteruskan</Badge>
			<Badge tone="info">Dikerjakan</Badge>
			<Badge tone="success">Selesai</Badge>
			<Badge tone="danger">Ditutup</Badge>
			<Badge tone="accent">Baru</Badge>
		</div>
	);
}
