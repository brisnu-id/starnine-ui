'use client';

import { useState } from 'react';
import HeroSection from '@/lib/nu-ui/components/HeroSection';

export function Example() {
	const [submitted, setSubmitted] = useState(false);
	return (
		<HeroSection
			layout="form"
			heading="h2"
			eyebrow="Buletin mingguan"
			title="Bacaan untuk akhir pekan"
			description="Setiap Jumat, terima tiga artikel pilihan seputar desain dan pengembangan web."
			media={
				submitted ? (
					<div className="nu-field">
						<p role="status">Simulasi selesai. Alamat email tidak disimpan.</p>
						<button className="nu-btn nu-btn-outline" onClick={() => setSubmitted(false)}>
							Coba lagi
						</button>
					</div>
				) : (
					<form
						className="nu-form"
						onSubmit={(event) => {
							event.preventDefault();
							// Hubungkan layanan buletin di sini.
							setSubmitted(true);
						}}
					>
						<label className="nu-field">
							<span className="nu-label">Alamat email</span>
							<input
								className="nu-input"
								type="email"
								name="email"
								autoComplete="email"
								placeholder="nama@contoh.id"
								required
							/>
						</label>
						<button className="nu-btn nu-btn-primary" type="submit">
							Berlangganan
						</button>
					</form>
				)
			}
		/>
	);
}
