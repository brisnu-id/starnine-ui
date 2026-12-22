'use client';

import { useState } from 'react';
import Button from '@/lib/nu-ui/components/Button';
import Dialog from '@/lib/nu-ui/components/Dialog';

export function Example() {
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);

	return (
		<>
			<Button variant="outline" onClick={() => setOpen(true)}>
				Tutup aduan
			</Button>
			<Dialog
				open={open}
				onClose={close}
				title="Tutup aduan?"
				actions={
					<>
						<Button variant="outline" onClick={close}>
							Batal
						</Button>
						<Button variant="danger" onClick={close}>
							Tutup aduan
						</Button>
					</>
				}
			>
				<p>Aduan yang ditutup tidak dikerjakan lagi.</p>
			</Dialog>
		</>
	);
}
