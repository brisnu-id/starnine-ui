import { redirect, error, text } from '@sveltejs/kit';
import { docs, markdown } from '../../docs';
import { examplesFor } from '../../examples.server';
import { heroLayout } from '../../hero';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, url }) => {
	if (params.name === 'chart')
		redirect(307, url.pathname.replace('/chart', '/area-chart') + url.search);
	if (params.name === 'texture')
		redirect(307, url.pathname.replace('/texture', '/star-texture') + url.search);
	const doc = docs.find((doc) => doc.name === params.name);
	if (!doc) error(404, 'Unknown component');
	const examples = await examplesFor(doc, heroLayout(url.searchParams.get('layout')), url.origin);
	return text(markdown(doc, examples, url.origin), {
		headers: { 'content-type': 'text/markdown; charset=utf-8' }
	});
};
