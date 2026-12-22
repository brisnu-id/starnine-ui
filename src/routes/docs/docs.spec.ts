import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { items } from '../r/registry';
import { examplesFor } from './examples.server';
import { highlight } from './highlight.server';
import { componentDocs, docs, effectDocs, llms, markdown } from './docs';
import { effects } from '../r/effects';
import { playgrounds } from './playground';

const origin = 'https://ui.example';
// effects are Svelte only: no classes, no React, Vue or HTML versions
const kit = docs.filter((doc) => !doc.effect);

describe('docs', () => {
	it('documents every registry component, with installable code', () => {
		expect(componentDocs.map((doc) => doc.title)).toContain('Button');
		for (const doc of kit) expect(doc.classes, doc.name).toContain('nu-');
		for (const doc of docs) {
			// consumers have no `#lib` barrel, only the installed folder
			expect(doc.code, doc.name).not.toMatch(/from '#lib(?!\/nu-ui\/)/);
		}
		for (const doc of [...componentDocs, ...effectDocs])
			expect(doc.props, doc.name).toContain('interface Props');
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
		expect(button).toContain(`npx shadcn@latest add ${origin}/r/styles.json`);
		expect(button).toContain('className="nu-btn nu-btn-primary"');
		expect(button).toContain(`npx shadcn@latest add ${origin}/r/button.json`);
		expect(button).toContain("import Button from '#lib/nu-ui/components/Button.svelte';");
		expect(button).toContain('variant?:');
		expect(button).toContain('adalah Tailwind');
	});

	it('has every example for React, Vue and HTML, without Svelte leftovers', async () => {
		for (const doc of kit) {
			const [, react, vue, html] = await examplesFor(doc);
			const { diagnostics } = ts.transpileModule(react.code, {
				fileName: 'example.tsx',
				reportDiagnostics: true,
				compilerOptions: { jsx: ts.JsxEmit.ReactJSX }
			});
			expect(diagnostics, doc.name).toEqual([]);
			expect(react.code, doc.name).not.toMatch(/\s(class|for|checked|style)(="|[\s/>])/);
			expect(vue.code, doc.name).toContain('<template>');
			for (const { code } of [react, vue, html]) {
				expect(code, doc.name).toContain('nu-');
				expect(code, doc.name).not.toMatch(/<!--(\[|\]|\$|-->)|\.svelte/);
			}
			for (const name of react.install) expect(items[name], name).toBeDefined();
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
		expect(code(values)).toContain("import Button from '#lib/nu-ui/components/Button.svelte';");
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
