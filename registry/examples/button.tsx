import { useState, type FormEvent } from 'react';
import Button from '@/lib/nu-ui/components/Button';

export function Example() {
	const [loading, setLoading] = useState(false);
	const [status, setStatus] = useState('');
	const [bookmarked, setBookmarked] = useState(false);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (loading) return;

		setLoading(true);
		setStatus('Sedang menyimpan…');
		// Simulasi permintaan ke server.
		await new Promise((resolve) => setTimeout(resolve, 800));
		setLoading(false);
		setStatus('Draf tersimpan.');
	}

	return (
		<div className="grid gap-4">
			<div className="nu-actions">
				<Button>Simpan</Button>
				<Button variant="accent">Daftar</Button>
				<Button variant="outline">Batal</Button>
				<Button variant="ghost">Lewati</Button>
				<Button variant="danger">Hapus</Button>
				<Button disabled>Nonaktif</Button>
			</div>

			<form className="grid gap-3" onSubmit={submit} onReset={() => setStatus('')}>
				<label className="nu-field max-w-sm">
					<span className="nu-label">Judul draf</span>
					<input
						className="nu-input"
						name="title"
						required
						disabled={loading}
						onChange={() => setStatus('')}
					/>
				</label>
				<div className="nu-actions">
					<Button type="submit" loading={loading}>
						{loading ? 'Menyimpan…' : 'Simpan draf'}
					</Button>
					<Button type="reset" variant="outline" disabled={loading}>
						Kosongkan
					</Button>
				</div>
				<p className="nu-page-description min-h-5" role="status">
					{status}
				</p>
			</form>

			<div className="nu-actions items-center">
				<Button
					variant={bookmarked ? 'accent' : 'outline'}
					aria-label="Tandai draf"
					aria-pressed={bookmarked}
					onClick={() => setBookmarked(!bookmarked)}
				>
					<svg
						className="size-5"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="2"
						strokeLinejoin="round"
						aria-hidden="true"
					>
						<path d="M6 4h12v16l-6-4-6 4z" />
					</svg>
				</Button>
				<span className="nu-page-description">{bookmarked ? 'Ditandai' : 'Belum ditandai'}</span>
			</div>
		</div>
	);
}
