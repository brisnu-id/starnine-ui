import HeroSection from '@/lib/nu-ui/components/HeroSection';

export function Example() {
	return (
		<HeroSection
			layout="stats"
			heading="h2"
			eyebrow="Gerakan literasi"
			title="Buku untuk tiap desa"
			description="Bersama relawan setempat, kami membuka ruang baca dan mengantar buku ke pelosok."
			media={
				<dl>
					<div>
						<dt>Buku tersalurkan</dt>
						<dd>12.480</dd>
					</div>
					<div>
						<dt>Ruang baca</dt>
						<dd>64</dd>
					</div>
					<div>
						<dt>Relawan aktif</dt>
						<dd>320</dd>
					</div>
				</dl>
			}
		/>
	);
}
