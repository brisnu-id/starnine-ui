import { describe, expect, it } from 'vitest';
import { items } from '../r/registry';
import { componentDocs, docs, llms, markdown } from './docs';

const origin = 'https://ui.example';

describe('docs', () => {
	it('documents every registry component, with installable code', () => {
		expect(componentDocs.map((doc) => doc.title)).toContain('Button');
		for (const doc of docs) {
			expect(doc.classes, doc.name).toContain('nu-');
			// consumers have no `#lib` barrel, only the installed folder
			expect(doc.code, doc.name).not.toMatch(/from '#lib(?!\/nu-ui\/)/);
		}
		for (const doc of componentDocs) expect(doc.props, doc.name).toContain('interface Props');
	});

	it('installs every file its example imports', () => {
		for (const doc of docs) {
			const targets = doc.install.flatMap((name) => items[name].files.map((file) => file.target));
			for (const [, path] of doc.code.matchAll(/'#lib\/([^']+)'/g))
				expect(targets, doc.name).toContain(`~/src/lib/${path}`);
		}
	});

	it('writes a markdown page with code, install command and props', () => {
		const button = markdown(
			docs.find((doc) => doc.name === 'button')!,
			origin
		);
		expect(button).toContain(`npx shadcn@latest add ${origin}/r/button.json`);
		expect(button).toContain("import Button from '#lib/nu-ui/components/Button.svelte';");
		expect(button).toContain('variant?:');
		expect(button).toContain('adalah Tailwind');
	});

	it('lists every page and registry item in llms.txt with absolute links', () => {
		const text = llms(origin);
		for (const doc of docs) expect(text).toContain(`${origin}/docs/components/${doc.name}.md)`);
		for (const name of Object.keys(items)) expect(text).toContain(`${origin}/r/${name}.json)`);
		expect(text).not.toMatch(/\]\((?!https:\/\/ui\.example\/)/);
	});
});
