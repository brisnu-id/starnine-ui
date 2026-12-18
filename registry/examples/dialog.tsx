'use client';

import { useRef } from 'react';

export function Example() {
	const dialog = useRef<HTMLDialogElement>(null);

	return (
		<>
			<button
				type="button"
				className="nu-btn nu-btn-outline"
				onClick={() => dialog.current?.showModal()}
			>
				Tutup aduan
			</button>

			<dialog ref={dialog} className="nu-dialog" aria-labelledby="tutup-aduan-title">
				<h2 className="nu-dialog-title" id="tutup-aduan-title">
					Tutup aduan?
				</h2>
				<p>Aduan yang ditutup tidak dikerjakan lagi.</p>
				<form method="dialog" className="nu-actions">
					<button className="nu-btn nu-btn-outline">Batal</button>
					<button className="nu-btn nu-btn-danger" value="tutup">
						Tutup aduan
					</button>
				</form>
			</dialog>
		</>
	);
}
