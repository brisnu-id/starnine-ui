import type { Component } from 'svelte';
import type { PageLoad } from './$types';

const previews = import.meta.glob<Component>('../../examples/*.svelte', { import: 'default' });

// Resolve the active example before rendering, both on the server and during navigation.
export const load: PageLoad = async ({ data }) => {
	const loadPreview = previews[`../../examples/${data.doc.name}.svelte`];
	return { ...data, Preview: data.doc.effect ? undefined : await loadPreview?.() };
};
