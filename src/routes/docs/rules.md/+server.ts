import { text } from '@sveltejs/kit';
import { items } from '../../r/registry';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () =>
	text(items.rules.files[0].content, {
		headers: { 'content-type': 'text/markdown; charset=utf-8' }
	});

export const prerender = true;
