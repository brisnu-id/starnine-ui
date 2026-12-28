import HeroSection from '@/lib/nu-ui/components/HeroSection';

export function Example() {
	return (
		<HeroSection
			layout="overlap"
			heading="h2"
			eyebrow="Pameran fotografi"
			title="Sepanjang cakrawala"
			description="Satu bentang alam, dua waktu yang berbeda."
			actions={
				<a
					className="nu-btn nu-btn-primary"
					href="/effects/demo/night-landscape.webp"
					target="_blank"
					rel="noopener"
				>
					Lihat versi malam ↗
				</a>
			}
			media={
				<img
					src="/effects/demo/day-landscape.webp"
					alt="Hamparan bunga kuning di bawah langit biru"
				/>
			}
		/>
	);
}
