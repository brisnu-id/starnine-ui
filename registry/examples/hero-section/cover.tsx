import HeroSection from '@/lib/nu-ui/components/HeroSection';

export function Example() {
	return (
		<HeroSection
			layout="cover"
			heading="h2"
			eyebrow="Koleksi latar layar"
			title="Langit selepas senja"
			description="Bawa suasana malam yang tenang ke layar komputermu."
			actions={
				<a className="nu-btn nu-btn-outline" href="/effects/demo/night-landscape.webp" download>
					Unduh gambar ↓
				</a>
			}
			media={<img src="/effects/demo/night-landscape.webp" alt="" />}
		/>
	);
}
