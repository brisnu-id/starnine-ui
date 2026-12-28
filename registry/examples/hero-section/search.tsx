'use client';

import { useState } from 'react';
import HeroSection from '@/lib/nu-ui/components/HeroSection';

export function Example() {
	const topics = ['Mengubah kata sandi', 'Mengganti alamat email', 'Mengatur notifikasi email'];
	const [query, setQuery] = useState('');
	const results = topics.filter((topic) =>
		topic.toLowerCase().includes(query.trim().toLowerCase())
	);
	return (
		<HeroSection
			layout="search"
			heading="h2"
			eyebrow="Pusat bantuan"
			title="Apa yang ingin kamu cari?"
			media={
				<>
					<label className="nu-field">
						<span className="nu-label">Cari panduan</span>
						<input
							className="nu-input"
							type="search"
							placeholder="Coba ketik email"
							value={query}
							onChange={(event) => setQuery(event.target.value)}
						/>
					</label>
					<div role="status" className="nu-page-description">
						{!query.trim()
							? 'Topik populer · Kata sandi, email, notifikasi'
							: results.length
								? results.map((topic) => <p key={topic}>{topic}</p>)
								: 'Tidak ada panduan yang cocok.'}
					</div>
				</>
			}
		/>
	);
}
