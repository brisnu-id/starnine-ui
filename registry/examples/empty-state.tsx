import Button from '@/lib/nu-ui/components/Button';
import EmptyState from '@/lib/nu-ui/components/EmptyState';

export function Example() {
	return (
		<EmptyState
			title="Belum ada aduan"
			description="Aduan yang kamu kirim muncul di sini."
			actions={<Button>Buat aduan</Button>}
		/>
	);
}
