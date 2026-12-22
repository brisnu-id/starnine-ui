// Each example in React, SwiftUI and Compose, hand-written in /registry/examples. The CSS-only
// patterns have no React file there: theirs comes from what the Svelte preview renders.
import type { Component } from 'svelte';
import { render } from 'svelte/server';
import * as babel from 'prettier/plugins/babel';
import * as estree from 'prettier/plugins/estree';
import * as htmlPlugin from 'prettier/plugins/html';
import { format } from 'prettier/standalone';
import { nativeInstalls, reactInstalls, type Doc, type Example } from './docs';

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
	// effects are Svelte only
	if (doc.effect)
		return [{ framework: 'Svelte', language: 'svelte', code: doc.code, install: doc.install }];
	const own = (extension: string) => written[`/registry/examples/${doc.name}.${extension}`]?.trim();
	let react = own('tsx');
	if (!react) {
		const html = await pretty(toHtml(components[`./examples/${doc.name}.svelte`]), 'html');
		react = await pretty(`export function Example() { return (${toJsx(html)}); }`, 'babel');
	}
	const examples: Example[] = [
		{ framework: 'React', language: 'tsx', code: react, install: reactInstalls(react) }
	];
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

export function examplesFor(doc: Doc) {
	let examples = cache.get(doc.name);
	if (!examples) cache.set(doc.name, (examples = build(doc)));
	return examples;
}
