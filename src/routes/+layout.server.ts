import { categories } from './docs/docs';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => ({
	navigationDocs: categories.flatMap(({ name, docs }) =>
		docs.map((doc) => ({ slug: doc.name, title: doc.title, category: name }))
	)
});

export const prerender = true;
export const trailingSlash = 'always';
