import { error, text } from '@sveltejs/kit';
import { docs, markdown } from '../../docs';
import { examplesFor } from '../../examples.server';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, url }) => {
	const doc = docs.find((doc) => doc.name === params.name);
	if (!doc) error(404, 'Unknown component');
	return text(markdown(doc, await examplesFor(doc), url.origin), {
		headers: { 'content-type': 'text/markdown; charset=utf-8' }
	});
};
