import HeroSection from '@/lib/nu-ui/components/HeroSection';

export function Example() {
	return (
		<HeroSection
			layout="banner"
			heading="h2"
			eyebrow="Rilis terbaru"
			title="Hero Section sudah tersedia"
			description="Pilih dari 12 layout untuk halaman depanmu."
			actions={
				<a className="nu-btn nu-btn-outline" href="#pilihan">
					Pilih layout →
				</a>
			}
		/>
	);
}
