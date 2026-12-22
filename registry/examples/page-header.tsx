import Button from '@/lib/nu-ui/components/Button';
import PageHeader from '@/lib/nu-ui/components/PageHeader';

export function Example() {
	return (
		<PageHeader
			eyebrow="Helpdesk"
			title="Aduan saya"
			description="Semua aduan yang pernah kamu kirim."
			actions={<Button>Buat aduan</Button>}
		/>
	);
}
