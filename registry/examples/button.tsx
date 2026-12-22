import Button from '@/lib/nu-ui/components/Button';

export function Example() {
	return (
		<div className="nu-actions">
			<Button>Simpan</Button>
			<Button variant="accent">Daftar</Button>
			<Button variant="outline">Batal</Button>
			<Button variant="ghost">Lewati</Button>
			<Button variant="danger">Hapus</Button>
			<Button loading>Mengirim</Button>
			<Button disabled>Nonaktif</Button>
		</div>
	);
}
