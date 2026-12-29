import { introduction, imports, platforms, svelteKit, theme } from './guide.server';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => ({
	introduction,
	imports,
	svelteKit,
	theme,
	platforms: platforms(url.origin)
});
