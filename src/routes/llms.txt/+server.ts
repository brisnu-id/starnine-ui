import { text } from '@sveltejs/kit';
import { llms } from '../docs/docs';
import type { RequestHandler } from './$types';

// Not prerendered: the links need the origin the site is served from.
export const GET: RequestHandler = ({ url }) => text(llms(url.origin));
