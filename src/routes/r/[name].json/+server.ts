import { error, json } from '@sveltejs/kit';
import { items } from '../registry';
import type { EntryGenerator, RequestHandler } from './$types';

// Built into static JSON files: /r/button.json, /r/all.json, ...
export const prerender = true;

export const entries: EntryGenerator = () => Object.keys(items).map((name) => ({ name }));

export const GET: RequestHandler = ({ params }) => {
	if (!Object.hasOwn(items, params.name)) error(404, 'Unknown item');
	return json(items[params.name]);
};
