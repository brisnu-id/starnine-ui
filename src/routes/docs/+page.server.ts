import { introduction, imports, platforms, theme } from './guide.server';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => ({
	introduction,
	imports,
	theme,
	platforms: platforms(url.origin)
});
