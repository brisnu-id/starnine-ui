import { error } from '@sveltejs/kit';
import { docs, installCommand, markdown } from '../../docs';
import { examplesFor } from '../../examples.server';
import { highlight } from '../../highlight.server';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, url }) => {
	const index = docs.findIndex((doc) => doc.name === params.name);
	if (index === -1) error(404, 'Komponen tidak ada');
	const doc = docs[index];
	const examples = await examplesFor(doc);
	return {
		doc,
		previous: docs[index - 1],
		next: docs[index + 1],
		markdown: markdown(doc, examples, url.origin),
		props: doc.props ? highlight(doc.props, 'tsx') : undefined,
		examples: examples.map(({ framework, language, code, install }) => ({
			framework,
			example: highlight(code, language),
			install: highlight(installCommand(url.origin, ...install), 'bash')
		}))
	};
};
