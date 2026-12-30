import { resolve } from '$app/paths';
import { redirect, error, text } from '@sveltejs/kit';
import { docs, markdown } from '../../docs';
import { examplesFor } from '../../examples.server';
import { heroLayouts, heroLayout } from '../../hero';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ params, url }) => {
	if (params.name === 'chart') redirect(307, url.pathname.replace('/chart', '/area-chart'));
	if (params.name === 'texture') redirect(307, url.pathname.replace('/texture', '/star-texture'));
	const variant = params.name.replace(/^hero-section-/, '');
	const isVariant = variant !== params.name && Object.hasOwn(heroLayouts, variant);
	const name = isVariant ? 'hero-section' : params.name;
	const doc = docs.find((doc) => doc.name === name);
	if (!doc) error(404, 'Unknown component');
	const examples = await examplesFor(
		doc,
		heroLayout(isVariant ? variant : null),
		url.origin + resolve('/').replace(/\/$/, '')
	);
	return text(markdown(doc, examples, url.origin + resolve('/').replace(/\/$/, '')), {
		headers: { 'content-type': 'text/markdown; charset=utf-8' }
	});
};

export const prerender = true;

export const entries = () => [
	...docs.map(({ name }) => ({ name })),
	...Object.keys(heroLayouts).map((layout) => ({ name: 'hero-section-' + layout }))
];
