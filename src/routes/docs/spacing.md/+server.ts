import { text } from '@sveltejs/kit';
import { spacingMarkdown } from '../spacing/scale';

export function GET() {
	return text(spacingMarkdown, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
}

export const prerender = true;
