import type { ComponentProps } from 'svelte';
import type HeroSection from '#lib/components/HeroSection.svelte';

export const heroLayouts = {
	split: 'Gambar kanan',
	centered: 'Rata tengah',
	cover: 'Foto penuh',
	showcase: 'Produk',
	reverse: 'Ilustrasi kiri',
	gallery: 'Galeri',
	stats: 'Statistik',
	form: 'Formulir',
	editorial: 'Editorial',
	search: 'Pencarian',
	overlap: 'Kartu tumpuk',
	banner: 'Spanduk'
} satisfies Record<NonNullable<ComponentProps<typeof HeroSection>['layout']>, string>;

export type HeroLayout = keyof typeof heroLayouts;

export function heroLayout(value: string | null): HeroLayout {
	return value && Object.hasOwn(heroLayouts, value) ? (value as HeroLayout) : 'split';
}
