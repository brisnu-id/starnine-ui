import HeroSection from '@/lib/nu-ui/components/HeroSection';

export function Example() {
	return (
		<HeroSection
			layout="showcase"
			heading="h2"
			eyebrow="Analitik produk"
			title="Kenali pengunjungmu"
			description="Pantau jumlah kunjungan, sumber trafik, dan konversi dari satu dasbor."
			actions={
				<a
					className="nu-btn nu-btn-primary"
					href="/showcase/analytics.webp"
					target="_blank"
					rel="noopener"
				>
					Perbesar dasbor ↗
				</a>
			}
			media={
				<img
					src="/showcase/analytics.webp"
					alt="Dasbor dengan grafik kunjungan dan ringkasan konversi"
					width="2260"
					height="1010"
				/>
			}
		/>
	);
}
