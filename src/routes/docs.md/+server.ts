import { text } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import { introduction, imports, platforms, svelteKit, theme } from '../docs/guide.server';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ url }) => {
	const block = (lang: string, code: string) => ['```' + lang, code, '```'].join('\n');
	return text(
		[
			'# Mulai dengan Starnine UI',
			introduction,
			'## Instalasi',
			...platforms(url.origin + resolve('/').replace(/\/$/, '')).flatMap((p) => [
				'### ' + p.title,
				block('bash', p.command),
				p.note
			]),
			'## Siapkan gaya di React',
			'Impor kedua berkas CSS di main.tsx, lalu bungkus aplikasi dengan kelas nu-root.',
			block('tsx', imports),
			'## ' + svelteKit.title,
			svelteKit.description,
			'`' + svelteKit.filename + '`',
			block('svelte', svelteKit.code),
			'## Tema',
			'Muat penyesuaian tema setelah tokens.css.',
			block('css', theme),
			'## Referensi untuk AI',
			`[Indeks dokumentasi](${url.origin}${resolve('/llms.txt')})`,
			`[Aturan implementasi](${url.origin}${resolve('/docs/rules.md')})`
		].join('\n\n'),
		{ headers: { 'content-type': 'text/markdown; charset=utf-8' } }
	);
};

export const prerender = true;
