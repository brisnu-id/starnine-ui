import { resolve } from '$app/paths';
import { guideBlock } from './highlight.server';
import { introduction, imports, platforms, svelteKit, theme } from './guide.server';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => ({
	introduction,
	imports: guideBlock(imports, 'tsx'),
	svelteKit: { ...svelteKit, ...guideBlock(svelteKit.code, 'svelte') },
	theme: guideBlock(theme, 'css'),
	platforms: platforms(url.origin + resolve('/').replace(/\/$/, ''))
});
