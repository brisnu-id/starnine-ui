import HeroSection from '@/lib/nu-ui/components/HeroSection';
import Illustration from '@/lib/nu-ui/components/Illustration';

export function Example() {
	return (
		<HeroSection
			layout="reverse"
			heading="h2"
			eyebrow="Kelas daring"
			title="Belajar bikin situs pertamamu"
			description="Bangun halaman pribadi mulai dari sketsa hingga siap terbit dalam tiga pertemuan."
			actions={
				<details>
					<summary className="nu-btn nu-btn-primary">Lihat materi</summary>
					<ol className="nu-page-description">
						<li>01 · Membuat sketsa halaman</li>
						<li>02 · Menulis HTML dan CSS</li>
						<li>03 · Menerbitkan situs</li>
					</ol>
				</details>
			}
			media={<Illustration name="laptop" />}
		/>
	);
}
