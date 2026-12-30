import Tooltip from '@/lib/nu-ui/components/Tooltip';

const positions = [
	['top', 'Atas', 'M12 20V4m-7 7 7-7 7 7'],
	['right', 'Kanan', 'M4 12h16m-7-7 7 7-7 7'],
	['bottom', 'Bawah', 'M12 4v16m-7-7 7 7 7-7'],
	['left', 'Kiri', 'M20 12H4m7-7-7 7 7 7']
] as const;
const colors = [
	['dark', 'Gelap', '#17221e'],
	['light', 'Terang', '#ffffff'],
	['brand', 'Hijau', 'var(--nu-brand-800)'],
	['accent', 'Ungu', 'var(--nu-accent-700)']
] as const;

export function Example() {
	return (
		<div className="grid w-full gap-6 py-2">
			<p className="text-sm text-(--nu-ink-soft)">
				Arahkan kursor, tekan Tab, atau ketuk tombol untuk mencoba. Tekan Esc untuk menutup.
			</p>
			<div>
				<h3 className="mb-3 text-sm font-semibold">Posisi</h3>
				<div className="flex flex-wrap gap-2">
					{positions.map(([side, label, path]) => (
						<Tooltip key={side} text={`Tooltip di ${label.toLowerCase()}`} side={side}>
							<svg
								aria-hidden="true"
								width="15"
								height="15"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								strokeWidth="2"
								strokeLinecap="round"
								strokeLinejoin="round"
							>
								<path d={path} />
							</svg>
							{label}
						</Tooltip>
					))}
				</div>
			</div>
			<div>
				<h3 className="mb-3 text-sm font-semibold">Warna</h3>
				<div className="flex flex-wrap gap-2">
					{colors.map(([tone, label, color]) => (
						<Tooltip key={tone} tone={tone} text={`Tema ${label.toLowerCase()}`}>
							<span
								className="size-3 rounded-full border border-black/15"
								style={{ background: color }}
							></span>
							{label}
						</Tooltip>
					))}
				</div>
			</div>

			<div className="flex flex-wrap items-center justify-between gap-3 rounded border border-(--nu-line) bg-white p-4">
				<div className="flex items-center gap-3">
					<svg
						width="22"
						height="22"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.6"
						strokeLinejoin="round"
						className="text-(--nu-brand-800)"
						aria-hidden="true"
					>
						<path d="M5 2h9l5 5v15H5ZM14 2v6h5M8 12h8m-8 4h6" />
					</svg>
					<div>
						<p className="text-sm font-medium">Laporan bulanan.pdf</p>
						<p className="text-xs text-(--nu-muted)">Dokumen internal</p>
					</div>
				</div>
				<Tooltip
					text="Hanya anggota tim yang dapat melihat dokumen ini."
					tone="brand"

					arrow={false}
				>
					<svg
						width="15"
						height="15"
						aria-hidden="true"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						strokeWidth="1.8"
					>
						<rect x="5" y="10" width="14" height="11" rx="2" />
						<path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" />
					</svg>
					Akses
				</Tooltip>
			</div>
		</div>
	);
}
