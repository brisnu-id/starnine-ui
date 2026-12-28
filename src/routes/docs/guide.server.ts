import { installCommand, tailwindNote } from './docs';

export const introduction =
	'Gunakan komponen siap pakai untuk membangun antarmuka web, iOS, dan Android dengan warna, tipografi, dan pola interaksi yang konsisten.';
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
	).map((platform) => ({ ...platform, command: installCommand(origin, 'all-' + platform.id) }));
}
