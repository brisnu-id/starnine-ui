import Button from '@/lib/nu-ui/components/Button';
import Card from '@/lib/nu-ui/components/Card';

export function Example() {
	return (
		<Card
			title="Aduan saya"
			footer={
				<>
					<span>Dina Putri</span>
					<Button size="sm" variant="outline">
						Lihat detail
					</Button>
				</>
			}
		>
			Tidak bisa masuk ke Persuratan. Sedang ditinjau tim support.
		</Card>
	);
}
