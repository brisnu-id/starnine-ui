import { resolve } from '$app/paths';
import { redirect, error } from '@sveltejs/kit';
import { items } from '../../../r/registry';
import { docs, installCommand, markdown } from '../../docs';
import { examplesFor } from '../../examples.server';
import { highlight } from '../../highlight.server';
import { heroLayouts, type HeroLayout } from '../../hero';
import type { PageServerLoad } from './$types';

/** The same command for each package manager, in the order of the picker. */
const runners = ['npx', 'pnpm dlx', 'bunx --bun', 'yarn dlx'];

export const load: PageServerLoad = async ({ params, url }) => {
	if (params.name === 'chart') redirect(307, url.pathname.replace('/chart', '/area-chart'));
	if (params.name === 'texture') redirect(307, url.pathname.replace('/texture', '/star-texture'));
	const index = docs.findIndex((doc) => doc.name === params.name);
	if (index === -1) error(404, 'Komponen tidak ada');
	const doc = docs[index];
	const origin = url.origin + resolve('/').replace(/\/$/, '');
	const render = async (layout?: HeroLayout) => {
		const examples = await examplesFor(doc, layout, origin);
		const heroExample = layout && examples.find((example) => example.language === 'svelte');
		return {
			doc: heroExample ? { ...doc, code: heroExample.code, install: heroExample.install } : doc,
			layout,

			markdown: markdown(doc, examples, origin),
			props: doc.props ? highlight(doc.props, 'tsx') : undefined,
			dependencies: [
				...new Set(examples[0].install.flatMap((name) => items[name].dependencies ?? []))
			],
			runners,
			examples: examples.map(({ framework, language, code, install }) => ({
				framework,
				example: highlight(code, language),
				install: runners.map((runner) =>
					highlight(installCommand(origin, ...install).replace(/^npx/, runner), 'bash')
				)
			}))
		};
	};
	const layouts =
		doc.name === 'hero-section'
			? await Promise.all((Object.keys(heroLayouts) as HeroLayout[]).map(render))
			: [];
	return {
		...(layouts[0] ?? (await render())),
		layouts,
		previous: docs[index - 1],
		next: docs[index + 1]
	};
};
export const entries = () => [
	...docs.map(({ name }) => ({ name })),
	{ name: 'chart' },
	{ name: 'texture' }
];
