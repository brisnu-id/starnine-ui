import HeroSection from '@/lib/nu-ui/components/HeroSection';

export function Example() {
	return (
		<HeroSection
			layout="split"
			heading="h2"
			eyebrow="Wisata desa"
			title="Pagi di kaki gunung"
			description="Susuri pematang sawah saat matahari terbit, lalu nikmati sarapan bersama warga desa."
			actions={
				<details>
					<summary className="nu-btn nu-btn-primary">Lihat rute →</summary>
					<p className="nu-page-description">
						06.00 Balai desa · 06.30 Terasering · 08.00 Saung sarapan
					</p>
				</details>
			}
			media={<img src="/hero/terasering.webp" alt="Saung di tengah sawah dengan latar gunung" />}
		/>
	);
}
