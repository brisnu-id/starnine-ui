import { describe, expect, it } from 'vitest';
import index from '../../lib/index.ts?raw';
import { items } from './registry';

const exported = [...index.matchAll(/default as (\w+)/g)].map((match) => match[1]);

describe('registry', () => {
	it('has an item for every exported component', () => {
		expect(exported.length).toBeGreaterThan(0);
		for (const component of exported) {
			const name = component.replace(/(?<=[a-z])(?=[A-Z])/g, '-').toLowerCase();
			expect(items[name]?.files[0].path, name).toBe(`src/lib/components/${component}.svelte`);
		}
	});

	it('ships real content to explicit targets, with the rules', () => {
		for (const item of Object.values(items))
			for (const file of item.files) {
				expect(file.content.length, file.path).toBeGreaterThan(50);
				expect(file.target, file.path).toMatch(/^~\/(src\/lib\/nu-ui\/|NU-UI-RULES\.md$)/);
			}
		expect(items.button.files.map((file) => file.target)).toContain('~/NU-UI-RULES.md');
		expect(items.all.files).toHaveLength(19);
		expect(items.illustration.files.map((file) => file.target)).toContain(
			'~/src/lib/nu-ui/components/illustrations.js'
		);
		expect(items.illustration.dependencies).toEqual(['@lucasmarkes/hairline']);
		expect(items.all.dependencies).toContain('@lucasmarkes/hairline');
	});
});
