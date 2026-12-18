import { error } from '@sveltejs/kit';
import { docs } from '../../docs';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ params }) => {
	const index = docs.findIndex((doc) => doc.name === params.name);
	if (index === -1) error(404, 'Komponen tidak ada');
	return { doc: docs[index], previous: docs[index - 1], next: docs[index + 1] };
};
