import { resolve } from '$app/paths';
import { text } from '@sveltejs/kit';
import { llms } from '../docs/docs';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) =>
	text(llms(url.origin + resolve('/').replace(/\/$/, '')));

export const prerender = true;
