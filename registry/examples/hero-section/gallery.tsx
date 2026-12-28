import HeroSection from '@/lib/nu-ui/components/HeroSection';

export function Example() {
	return (
		<HeroSection
			layout="gallery"
			heading="h2"
			eyebrow="Jurnal visual"
			title="Warna alam sepanjang hari"
			description="Dari hijau sawah di pagi hari sampai biru langit malam. Pilih gambar untuk membukanya dalam ukuran penuh."
			media={
				<>
					<a href="/hero/terasering.webp" target="_blank" rel="noopener">
						<img src="/hero/terasering.webp" alt="Sawah di kaki gunung" />
					</a>
					<a href="/effects/demo/day-landscape.webp" target="_blank" rel="noopener">
						<img src="/effects/demo/day-landscape.webp" alt="Ladang kuning di siang hari" />
					</a>
					<a href="/effects/demo/night-landscape.webp" target="_blank" rel="noopener">
						<img src="/effects/demo/night-landscape.webp" alt="Ladang di malam hari" />
					</a>
				</>
			}
		/>
	);
}
