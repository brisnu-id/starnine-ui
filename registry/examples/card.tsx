import Button from '@/lib/nu-ui/components/Button';
import Card from '@/lib/nu-ui/components/Card';

export function Example() {
	return (
		<Card title="Aduan saya" actions={<Button variant="outline">Buat aduan</Button>}>
			Tidak bisa masuk ke Persuratan. Sedang ditinjau tim support.
		</Card>
	);
}
