import { redirect, error } from '@sveltejs/kit';
import { items } from '../../../r/registry';
import { docs, installCommand, markdown } from '../../docs';
import { examplesFor } from '../../examples.server';
import { highlight } from '../../highlight.server';
import { heroLayout } from '../../hero';
import type { PageServerLoad } from './$types';

/** The same command for each package manager, in the order of the picker. */
const runners = ['npx', 'pnpm dlx', 'bunx --bun', 'yarn dlx'];

export const load: PageServerLoad = async ({ params, url }) => {
	if (params.name === 'chart')
		redirect(307, url.pathname.replace('/chart', '/area-chart') + url.search);
	if (params.name === 'texture')
		redirect(307, url.pathname.replace('/texture', '/star-texture') + url.search);
	const index = docs.findIndex((doc) => doc.name === params.name);
	if (index === -1) error(404, 'Komponen tidak ada');
	const doc = docs[index];
	const layout =
		doc.name === 'hero-section' ? heroLayout(url.searchParams.get('layout')) : undefined;
	const examples = await examplesFor(doc, layout, url.origin);
	const heroExample = layout && examples.find((example) => example.language === 'svelte');
	return {
		doc: heroExample ? { ...doc, code: heroExample.code, install: heroExample.install } : doc,
		layout,
		previous: docs[index - 1],
		next: docs[index + 1],
		markdown: markdown(doc, examples, url.origin),
		props: doc.props ? highlight(doc.props, 'tsx') : undefined,
		dependencies: [
			...new Set(examples[0].install.flatMap((name) => items[name].dependencies ?? []))
		],
		runners,
		examples: examples.map(({ framework, language, code, install }) => ({
			framework,
			example: highlight(code, language),
			install: runners.map((runner) =>
				highlight(installCommand(url.origin, ...install).replace(/^npx/, runner), 'bash')
			)
		}))
	};
};
