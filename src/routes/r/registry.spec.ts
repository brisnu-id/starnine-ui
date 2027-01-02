import { describe, expect, it } from 'vitest';
import index from '../../lib/index.ts?raw';
import pkg from '../../../package.json';
import { effects } from './effects';
import { charts, chartVariants, items, ported, svelteComponents, textures } from './registry';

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
				expect(file.target, file.path).toMatch(
					/^~\/(src\/lib\/nu-ui\/|NuUI\/|nu-ui\/|NU-UI-RULES\.md$)/
				);
			}
		expect(items.button.files.map((file) => file.target)).toContain('~/NU-UI-RULES.md');
		expect(items.all.files).toHaveLength(52);
		expect(items.all.files).toContainEqual(items['animated-button'].files[0]);
		for (const name of [
			'login-button',
			'login-button-react',
			'all',
			'all-react',
			'shape-grid',
			'star-texture',
			'texture',
			'effects'
		]) {
			expect(
				items[name].files.map((file) => file.path),
				name
			).toContain('src/lib/effects/starTile.ts');
		}
		expect(items.all.files).toContainEqual(items.chart.files[0]);
		for (const name of Object.keys(charts)) {
			if (name in chartVariants) expect(items[name].files).toContainEqual(items.chart.files[0]);
			expect(items.all.files).toContainEqual(items[name].files[0]);
		}
		for (const name of ['all', 'chart', ...Object.keys(charts)])
			expect(items[name].dependencies).toEqual(
				expect.arrayContaining(['d3-array', '@types/d3-array'])
			);
		for (const suffix of ['', '-react']) {
			for (const group of ['login-button', 'all'])
				expect(items[group + suffix].files.map((file) => file.path)).toContain(
					'src/lib/components/loginMotion.ts'
				);
			for (const group of ['breadcrumbs', 'all'])
				expect(items[group + suffix].files.map((file) => file.path)).toContain(
					'src/lib/components/breadcrumbMotion.ts'
				);
			expect(items['breadcrumbs' + suffix].files).toContainEqual(
				items['tooltip' + suffix].files[0]
			);
		}
		for (const name of [
			'tooltip',
			'tooltip-react',
			'breadcrumbs',
			'breadcrumbs-react',
			'all',
			'all-react'
		])
			expect(items[name].files.map((file) => file.path)).toContain(
				'src/lib/components/tooltipBehavior.ts'
			);
		for (const name of ['all', 'rich-text-editor'])
			expect(items[name].files.map((f) => f.path)).toContain('src/lib/components/googleFonts.ts');
		expect(items.all.files).toContainEqual(items['rich-text-editor'].files[0]);
		for (const name of ['select', 'combobox'])
			expect(items['rich-text-editor'].files).toContainEqual(items[name].files[0]);
		for (const dependency of [
			'@tiptap/core',
			'@tiptap/pm',
			'@tiptap/starter-kit',
			...Object.keys(pkg.dependencies).filter((name) => name.startsWith('@tiptap/extension-')),
			'@lucide/svelte'
		]) {
			expect(items['rich-text-editor'].dependencies).toContain(dependency);
			expect(items.all.dependencies).toContain(dependency);
			expect(items['all-react'].dependencies).not.toContain(dependency);
		}
		for (const slug of Object.keys(textures)) {
			expect(items.texture.files).toContainEqual(items[slug].files[0]);
			expect(items[slug].files).toContainEqual(items.texture.files[0]);
			expect(items[slug].files).toContainEqual(items['shape-grid'].files[0]);
		}
		expect(items.texture.files).toContainEqual(items['shape-grid'].files[0]);
		expect(items.all.files).toContainEqual(items.texture.files[0]);
		expect(items.all.files).toContainEqual(items['shape-grid'].files[0]);
		for (const platform of ['', '-react', '-swift', '-kotlin']) {
			expect(items['login-button' + platform].files).toContainEqual(
				items['button' + platform].files[0]
			);
			expect(items['all' + platform].files).toContainEqual(
				items['login-button' + platform].files[0]
			);
			expect(items['all' + platform].files).toContainEqual(items['dropdown' + platform].files[0]);
			expect(items['all' + platform].files).toContainEqual(items['navbar' + platform].files[0]);
			expect(items['all' + platform].files).toContainEqual(
				items['breadcrumbs' + platform].files[0]
			);
			expect(items['all' + platform].files).toContainEqual(
				items['hero-section' + platform].files[0]
			);
		}
		expect(items.all.files).toContainEqual(items['date-picker'].files[0]);
		expect(items.illustration.files.map((file) => file.target)).toContain(
			'~/src/lib/nu-ui/components/illustrations.js'
		);
		expect(items.illustration.dependencies).toEqual(['@lucasmarkes/hairline']);
		expect(items.all.dependencies).toContain('@lucasmarkes/hairline');
	});

	it('has React, Swift and Kotlin items for every component', () => {
		for (const component of exported) {
			const name = component.replace(/(?<=[a-z])(?=[A-Z])/g, '-').toLowerCase();
			if (name === 'texture' || name in svelteComponents || name in textures) continue;
			expect(items[`${name}-react`].files[0].path).toBe(`src/lib/components/${component}.tsx`);
			// Illustration draws into the DOM
			if (name === 'illustration') continue;
			expect(items[`${name}-swift`].files[0].path).toBe(`src/lib/swift/Nu${component}.swift`);
			expect(items[`${name}-kotlin`].files[0].path).toBe(`src/lib/kotlin/Nu${component}.kt`);
		}
	});

	it('ships every ported effect with the packages it imports', () => {
		expect(ported.map(({ name }) => name).sort()).toEqual(Object.keys(effects).sort());
		for (const { name } of ported)
			for (const dependency of items[name].dependencies ?? [])
				expect(Object.keys(pkg.dependencies), name).toContain(dependency);
		expect(items.all.dependencies).not.toContain('three');
	});
});
