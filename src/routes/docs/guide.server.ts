import { installCommand } from './docs';
import { tailwindNote } from './tailwindNote';

export const introduction =
	'Gunakan komponen siap pakai untuk membangun antarmuka web, iOS, dan Android dengan warna, tipografi, dan pola interaksi yang konsisten.';
export const svelteKit = {
	title: 'Siapkan gaya di SvelteKit',
	filename: 'src/routes/+layout.svelte',
	description:
		'Impor gaya sekali di layout utama. Jika layout sudah ada, pertahankan isinya dan bungkus konten halaman dengan kelas nu-root.',
	code: `<script>
  import '../lib/nu-ui/styles/fonts.css';
  import '../lib/nu-ui/styles/tokens.css';
  import '../lib/nu-ui/styles/components.css';

  let { children } = $props();
</script>

<div class="nu-root">
  {@render children()}
</div>`
};
export const imports = `import './lib/nu-ui/styles/tokens.css';
import './lib/nu-ui/styles/components.css';

const app = <div className="nu-root"><App /></div>;`;
export const theme = `:root {
  --nu-primary: var(--nu-brand-800);
  --nu-primary-hover: var(--nu-brand-900);
}`;

export function platforms(origin: string) {
	return (
		[
			{
				id: 'react',
				title: 'React',
				target: 'Web',
				note: 'Tidak perlu components.json atau Tailwind. ' + tailwindNote
			},
			{
				id: 'svelte',
				title: 'SvelteKit',
				target: 'Web',
				note: 'Gunakan Svelte 5.29 atau lebih baru. Perintah ini menyalin komponen dan gaya ke src/lib/nu-ui/. Tailwind tidak diperlukan.'
			},
			{
				id: 'swift',
				title: 'SwiftUI',
				target: 'iOS',
				note: 'Untuk iOS 16+ atau macOS 13+, tambahkan berkas NuUI/ ke target aplikasi di Xcode.'
			},
			{
				id: 'kotlin',
				title: 'Jetpack Compose',
				target: 'Android',
				note: 'Untuk Material 3, pindahkan berkas nu-ui/ ke source set aplikasi.'
			}
		] as const
	).map((platform) => ({
		...platform,
		command: installCommand(origin, platform.id === 'svelte' ? 'all' : 'all-' + platform.id)
	}));
}
