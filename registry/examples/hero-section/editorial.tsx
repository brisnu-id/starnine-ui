import HeroSection from '@/lib/nu-ui/components/HeroSection';

export function Example() {
	return (
		<HeroSection
			layout="editorial"
			heading="h2"
			eyebrow="Catatan perjalanan · 01"
			title="Di antara petak sawah"
			description="Sebelum matahari melewati puncak gunung, jalan setapak ini sudah ramai oleh warga yang menuju ladang."
			actions={
				<details>
					<summary className="nu-btn nu-btn-outline">Baca selengkapnya</summary>
					<p className="nu-page-description">
						Dari saung, kami melihat air mengalir dari petak paling tinggi ke petak di bawahnya.
						Suaranya terdengar sampai ke jalan desa.
					</p>
				</details>
			}
			media={<img src="/hero/terasering.webp" alt="Pematang dan sawah berundak di lereng gunung" />}
		/>
	);
}
