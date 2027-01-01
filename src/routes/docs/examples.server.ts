// Each example in React, SwiftUI and Compose, hand-written in /registry/examples. The CSS-only
// patterns have no React file there: theirs comes from what the Svelte preview renders.
import type { Component } from 'svelte';
import { render } from 'svelte/server';
import * as babel from 'prettier/plugins/babel';
import * as estree from 'prettier/plugins/estree';
import * as htmlPlugin from 'prettier/plugins/html';
import { format } from 'prettier/standalone';
import {
	installed,
	nativeInstalls,
	reactInstalls,
	svelteInstalls,
	type Doc,
	type Example
} from './docs';
import type { HeroLayout } from './hero';

const components = import.meta.glob<Component>('./examples/*.svelte', {
	import: 'default',
	eager: true
});
const written = import.meta.glob<string>(
	[
		'/registry/examples/*',
		'/registry/examples/hero-section/*.tsx',
		'/src/routes/docs/examples/hero-section/*.svelte'
	],
	{
		query: '?raw',
		import: 'default',
		eager: true
	}
);

const pretty = async (code: string, parser: 'html' | 'babel') =>
	(
		await format(code, {
			parser,
			plugins: [babel, estree as never, htmlPlugin],
			useTabs: true,
			singleQuote: parser === 'babel',
			printWidth: 100,
			htmlWhitespaceSensitivity: 'ignore'
		})
	).trim();

const toHtml = (component: Component) =>
	render(component, { idPrefix: 'field' })
		.body.replace(/<!--.*?-->/g, '')
		.replaceAll('=""', '');

/** Covers the attributes our examples use, not all of HTML. */
const toJsx = (html: string) =>
	html
		.replace(/<!--(.*?)-->/g, '{/*$1*/}')
		.replace(/(\s)class=/g, '$1className=')
		.replace(/(\s)for=/g, '$1htmlFor=')
		.replace(/(\s)inputmode=/g, '$1inputMode=')
		.replace(/(\s)checked(?=[\s/>])/g, '$1defaultChecked');

async function build(doc: Doc, layout: HeroLayout = 'split', origin = ''): Promise<Example[]> {
	if (doc.svelteOnly)
		return [{ framework: 'Svelte', language: 'svelte', code: doc.code, install: doc.install }];
	const own = (extension: string) => written[`/registry/examples/${doc.name}.${extension}`]?.trim();
	const hero = doc.name === 'hero-section';
	const alternate = hero && layout !== 'split';
	let react = alternate
		? written[`/registry/examples/hero-section/${layout}.tsx`].trim()
		: own('tsx');
	if (!react) {
		const html = await pretty(toHtml(components[`./examples/${doc.name}.svelte`]), 'html');
		react = await pretty(`export function Example() { return (${toJsx(html)}); }`, 'babel');
	}
	const examples: Example[] = [
		{ framework: 'React', language: 'tsx', code: react, install: reactInstalls(react) }
	];
	if (['dropdown', 'avatar', 'breadcrumbs', 'tooltip', 'login-button'].includes(doc.name)) {
		examples.push({
			framework: 'Svelte',
			language: 'svelte',
			code: doc.code,
			install: doc.install
		});
	}
	if (hero) {
		const code = alternate
			? written[`/src/routes/docs/examples/hero-section/${layout}.svelte`]
					.trim()
					.replaceAll('#lib/', installed)
			: doc.code;
		examples.push({ framework: 'Svelte', language: 'svelte', code, install: svelteInstalls(code) });
		// Keep sample images usable when the snippet is pasted into another project.
		for (const example of examples)
			example.code = example.code.replace(/(src|href)="\//g, `$1="${origin}/`);
	}
	for (const [framework, language, extension] of [
		['Swift', 'swift', 'swift'],
		['Kotlin', 'kotlin', 'kt']
	] as const) {
		const code = own(extension);
		if (code) examples.push({ framework, language, code, install: nativeInstalls(code, language) });
	}
	return examples;
}

const cache = new Map<string, Promise<Example[]>>();

export function examplesFor(doc: Doc, layout?: HeroLayout, origin?: string) {
	if (doc.name === 'hero-section') return build(doc, layout, origin);
	let examples = cache.get(doc.name);
	if (!examples) cache.set(doc.name, (examples = build(doc)));
	return examples;
}
