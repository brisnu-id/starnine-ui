import Dropdown from '@/lib/nu-ui/components/Dropdown';

export function Example() {
	return (
		<Dropdown
			label="Sumber daya"
			items={[
				{ label: 'Panduan', href: '/docs' },
				{ label: 'Komponen', href: '/docs/components' },
				{ label: 'Spasi', href: '/docs/spacing' },
				{ label: 'Pedoman brand', href: '/brand' }
			]}
		/>
	);
}
