import HeroSection from '@/lib/nu-ui/components/HeroSection';
import Logo from '@/lib/nu-ui/components/Logo';

export function Example() {
	return (
		<HeroSection
			layout="centered"
			heading="h2"
			eyebrow="Star 9 UI"
			title="Mulai dari satu komponen"
			description="Pilih komponen, salin kode, lalu sesuaikan warna dan tipografi dengan identitas produkmu."
			actions={
				<>
					<a className="nu-btn nu-btn-primary" href="#pasang">
						Mulai pasang
					</a>
					<a className="nu-btn nu-btn-outline" href="#contoh">
						Lihat kode
					</a>
				</>
			}
			media={<Logo color="green" size={48} wordmark={false} />}
		/>
	);
}
