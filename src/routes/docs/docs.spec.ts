import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { items } from '../r/registry';
import { examplesFor } from './examples.server';
import { highlight } from './highlight.server';
import { componentDocs, docs, effectDocs, svelteDocs, llms, markdown } from './docs';
import { effects } from '../r/effects';
import { playgrounds } from './playground';
import { heroLayout, heroLayouts, type HeroLayout } from './hero';

const origin = 'https://ui.example';
// effects are Svelte only: no classes, no React, Swift or Kotlin versions
const kit = docs.filter((doc) => !doc.svelteOnly);

describe('docs', () => {
	it('documents every registry component, with installable code', () => {
		expect(componentDocs.map((doc) => doc.title)).toContain('Button');
		for (const doc of kit) expect(doc.classes, doc.name).toContain('nu-');
		for (const doc of docs) {
			// consumers have no `#lib` barrel, only the installed folder
			expect(doc.code, doc.name).not.toMatch(/from '#lib(?!\/nu-ui\/)/);
		}
		for (const doc of [...componentDocs, ...svelteDocs, ...effectDocs])
			expect(doc.props, doc.name).toContain('interface Props');
	});

	it('provides an installable Date Picker example for Svelte', async () => {
		const date = docs.find((doc) => doc.name === 'date-picker')!;
		const examples = await examplesFor(date);
		expect(examples.map((example) => example.framework)).toEqual(['Svelte']);
		expect(examples[0].code).toContain("from '#lib/nu-ui/components/DatePicker.svelte'");
		expect(markdown(date, examples, origin)).toContain(origin + '/r/date-picker.json');
	});

	it('pairs each hero preview with installable React and Svelte examples', async () => {
		const hero = docs.find((doc) => doc.name === 'hero-section')!;
		expect(heroLayout('constructor')).toBe('split');
		expect(Object.keys(heroLayouts)).toHaveLength(12);
		for (const layout of Object.keys(heroLayouts) as HeroLayout[]) {
			const examples = await examplesFor(hero, layout, origin);
			const [react, svelte] = examples;
			expect(react.framework).toBe('React');
			expect(svelte.framework).toBe('Svelte');
			expect(react.install).toContain('hero-section-react');
			expect(svelte.install).toContain('hero-section');
			expect(react.install).toEqual(svelte.install.map((name) => name + '-react'));
			expect(svelte.code).toContain("from '#lib/nu-ui/components/HeroSection.svelte'");
			for (const { code, install, language } of [react, svelte]) {
				expect(code).toContain(`layout="${layout}"`);
				expect(code).not.toMatch(/(?:src|href)="\//);
				const installed = install.flatMap((name) => items[name].files.map((file) => file.target));
				for (const [, component] of code.matchAll(/\/components\/(\w+)(?:\.svelte)?'/g))
					expect(installed).toContain(`~/src/lib/nu-ui/components/${component}.${language}`);
			}
			expect(
				ts.transpileModule(react.code, {
					fileName: 'example.tsx',
					reportDiagnostics: true,
					compilerOptions: { jsx: ts.JsxEmit.ReactJSX }
				}).diagnostics,
				layout
			).toEqual([]);
			expect(markdown(hero, examples, origin)).toContain('hero-section-' + layout + '.md');
		}
	});

	it('documents every effect with an example that uses it', () => {
		expect(effectDocs.map((doc) => doc.name).sort()).toEqual(Object.keys(effects).sort());
		for (const doc of effectDocs)
			expect(doc.code, doc.name).toContain(`#lib/nu-ui/effects/${effects[doc.name][0]}.svelte'`);
	});

	it('installs every file its example imports', () => {
		for (const doc of docs) {
			const targets = doc.install.flatMap((name) => items[name].files.map((file) => file.target));
			for (const [, path] of doc.code.matchAll(/'#lib\/([^']+)'/g))
				expect(targets, doc.name).toContain(`~/src/lib/${path}`);
		}
	});

	it('writes a markdown page with code, install command and props', async () => {
		const doc = docs.find((doc) => doc.name === 'button')!;
		const button = markdown(doc, await examplesFor(doc), origin);
		expect(button).toContain('<Button>Simpan</Button>');
		for (const platform of ['react', 'swift', 'kotlin'])
			expect(button).toContain(`${origin}/r/button-${platform}.json`);
		expect(button).toContain("import Button from '@/lib/nu-ui/components/Button';");
		expect(button).toContain('variant?:');
		expect(button).toContain('adalah Tailwind');
	});

	it('has every example for React, Swift and Kotlin, without Svelte leftovers', async () => {
		for (const doc of kit) {
			const examples = await examplesFor(doc);
			expect(
				examples.map((example) => example.framework),
				doc.name
			).toEqual(
				doc.name === 'illustration'
					? ['React']
					: [
								'hero-section',
								'dropdown',
								'avatar',
								'breadcrumbs',
								'tooltip',
								'login-button'
						  ].includes(doc.name)
						? ['React', 'Svelte', 'Swift', 'Kotlin']
						: ['React', 'Swift', 'Kotlin']
			);
			const { diagnostics } = ts.transpileModule(examples[0].code, {
				fileName: 'example.tsx',
				reportDiagnostics: true,
				compilerOptions: { jsx: ts.JsxEmit.ReactJSX }
			});
			expect(diagnostics, doc.name).toEqual([]);
			for (const { code, install, language } of examples) {
				if (language !== 'svelte')
					expect(code, doc.name).not.toMatch(/<!--(\[|\]|\$|-->)|\.svelte/);
				for (const name of install) expect(items[name], name).toBeDefined();
			}
		}
	});

	it('installs every component a native example uses', async () => {
		for (const doc of kit)
			for (const { language, code, install } of await examplesFor(doc)) {
				if (language !== 'swift' && language !== 'kotlin') continue;
				const sources = install.flatMap((name) => items[name].files.map((f) => f.content));
				for (const [symbol] of code.matchAll(/\bNu[A-Z]\w*/g))
					expect(sources.join(), `${doc.name} ${language}`).toContain(symbol);
			}
	});

	it('highlights code and escapes it', () => {
		const { html } = highlight('<script>let a = 1;</script>', 'svelte');
		expect(html).toContain('--shiki-token-keyword');
		expect(html).not.toContain('<script>');
	});

	it('lists every page and registry item in llms.txt with absolute links', () => {
		const text = llms(origin);
		for (const doc of docs) expect(text).toContain(`${origin}/docs/components/${doc.name}.md)`);
		for (const name of Object.keys(items)) expect(text).toContain(`${origin}/r/${name}.json)`);
		expect(text).not.toMatch(/\]\((?!https:\/\/ui\.example\/)/);
	});
});

describe('playground', () => {
	it('belongs to a component page and starts from its own values', () => {
		for (const [name, { controls, values }] of Object.entries(playgrounds)) {
			expect(componentDocs.map((doc) => doc.name)).toContain(name);
			for (const { prop } of controls) expect(values, name).toHaveProperty(prop);
		}
	});

	it('writes only the props that differ from the component defaults', () => {
		const { code, values } = playgrounds.button;
		expect(code(values)).toContain("import Button from '@/lib/nu-ui/components/Button';");
		expect(code(values)).toContain('<Button>Simpan</Button>');
		expect(code({ ...values, variant: 'outline', loading: true })).toContain(
			'<Button variant="outline" loading>Simpan</Button>'
		);
		const logo = playgrounds.logo;
		expect(logo.code({ ...logo.values, wordmark: false })).toContain(
			'<Logo wordmark={false} size={40} />'
		);
		expect(playgrounds.card.code({ title: 'Kata "kunci"', text: 'Isi' })).toContain(
			'title="Kata &quot;kunci&quot;"'
		);
	});
});
