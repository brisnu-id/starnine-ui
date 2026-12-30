import Logo from '@/lib/nu-ui/components/Logo';
import Navbar from '@/lib/nu-ui/components/Navbar';

export function Example() {
	return (
		<Navbar
			brand={
				<a href="/" aria-label="Starnine UI">
					<Logo color="green" />
				</a>
			}
			items={[
				{ label: 'Beranda', href: '/' },
				{ label: 'Komponen', href: '/docs/components' },
				{
					label: 'Lainnya',
					items: [
						{ label: 'Spasi', href: '/docs/spacing' },
						{ label: 'Pedoman brand', href: '/brand' }
					]
				}
			]}
			current="/docs/components"
			actions={
				<a className="nu-btn nu-btn-primary nu-btn-sm" href="/docs">
					Panduan
				</a>
			}
		/>
	);
}
