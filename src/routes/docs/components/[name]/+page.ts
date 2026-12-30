import { browser } from '$app/env';
import { heroLayout } from '../../hero';
import type { Component } from 'svelte';
import type { PageLoad } from './$types';

const previews = import.meta.glob<Component>('../../examples/*.svelte', { import: 'default' });

// Resolve the active example before rendering, both on the server and during navigation.
export const load: PageLoad = async ({ data, url }) => {
	const layout =
		browser && data.layouts.length ? heroLayout(url.searchParams.get('layout')) : data.layout;
	const selected = data.layouts.find((item) => item.layout === layout);
	const loadPreview = previews[`../../examples/${data.doc.name}.svelte`];
	return { ...data, ...selected, Preview: data.doc.effect ? undefined : await loadPreview?.() };
};
