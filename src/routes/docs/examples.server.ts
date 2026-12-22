// The React, Vue and HTML versions of an example come from what its Svelte version renders.
// Examples that need their own script or assets have a hand-written file in /registry/examples.
import type { Component } from 'svelte';
import { render } from 'svelte/server';
import * as babel from 'prettier/plugins/babel';
import * as estree from 'prettier/plugins/estree';
import * as htmlPlugin from 'prettier/plugins/html';
import { format } from 'prettier/standalone';
import type { Doc, Example } from './docs';

const components = import.meta.glob<Component>('./examples/*.svelte', {
	import: 'default',
	eager: true
});
const written = import.meta.glob<string>('/registry/examples/*', {
	query: '?raw',
	import: 'default',
	eager: true
});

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

async function build(doc: Doc): Promise<Example[]> {
	const svelte: Example = {
		framework: 'Svelte',
		language: 'svelte',
		code: doc.code,
		install: doc.install
	};
	// effects run on the client only, so there is no static markup to derive the others from
	if (doc.effect) return [svelte];
	const own = (extension: string) => written[`/registry/examples/${doc.name}.${extension}`]?.trim();
	const html =
		own('html') ?? (await pretty(toHtml(components[`./examples/${doc.name}.svelte`]), 'html'));
	const react =
		own('tsx') ?? (await pretty(`export function Example() { return (${toJsx(html)}); }`, 'babel'));
	const vue = own('vue') ?? `<template>\n${html.replace(/^(?=.)/gm, '\t')}\n</template>`;

	return [
		svelte,
		{ framework: 'React', language: 'tsx', code: react, install: doc.installClasses },
		{ framework: 'Vue', language: 'vue', code: vue, install: doc.installClasses },
		{ framework: 'HTML', language: 'html', code: html, install: doc.installClasses }
	];
}

const cache = new Map<string, Promise<Example[]>>();

export function examplesFor(doc: Doc) {
	let examples = cache.get(doc.name);
	if (!examples) cache.set(doc.name, (examples = build(doc)));
	return examples;
}
