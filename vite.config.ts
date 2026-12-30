import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import { playwright } from '@vitest/browser-playwright';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';

const base = process.env.BASE_PATH || '';
if (base && !base.startsWith('/')) throw new Error('Invalid BASE_PATH');

export default defineConfig({
	plugins: [
		tailwindcss(),
		// Scope demo assets to the project site without changing raw registry sources.
		{
			name: 'project-site-assets',
			enforce: 'pre',
			transform(code, id) {
				if (!base || !id.endsWith('.svelte')) return;
				if (id.includes('/docs/examples/')) {
					code = code.replace(
						/((?:href|current)(?:=|: )["'])\/(?=docs|brand|["'])/g,
						'$1' + base + '/'
					);
				}
				return code.replace(
					/(["'`])\/(?=(avatars|effects|hero|landing|logos|showcase)\/)/g,
					'$1' + base + '/'
				);
			}
		},
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: adapter(),
			paths: { base: base as '' | `/${string}`, relative: false, origin: process.env.SITE_ORIGIN }
		})
	],
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					// without this Vitest hands back empty strings for CSS, which the registry reads
					css: true,
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
