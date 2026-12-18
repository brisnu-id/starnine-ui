import { resolve } from '$app/paths';
import { installCommand } from './docs';
import { highlight } from './highlight.server';
import type { PageServerLoad } from './$types';

const imports = `import './lib/nu-ui/styles/tokens.css';
import './lib/nu-ui/styles/components.css';`;
const theme = `:root {
	--nu-primary: var(--nu-brand-800);
	--nu-primary-hover: var(--nu-brand-900);
}`;

export const load: PageServerLoad = ({ url }) => ({
	all: highlight(installCommand(url.origin, 'all'), 'bash'),
	styles: highlight(installCommand(url.origin, 'styles'), 'bash'),
	imports: highlight(imports, 'tsx'),
	theme: highlight(theme, 'css'),
	llms: highlight(`${url.origin}${resolve('/llms.txt')}`, 'bash')
});
