// Drop-in replacement for digdaya-support/src/theme/index.ts, using nu.id colors and fonts.
// Same export names, and the color key stays "digdaya" so color="digdaya" keeps working.
import { createTheme, type MantineColorsTuple } from '@mantine/core';

const digdaya: MantineColorsTuple = [
	'#E9FBF3',
	'#D0F6E4',
	'#A3ECCB',
	'#6FDDAD',
	'#3DCA8F',
	'#19B378',
	'#149E69',
	'#0F8A5B',
	'#0C6E49',
	'#0A5539'
];

export const COLORS = {
	brand: '#19B378',
	brandTint: '#E9FBF3',
	border: '#D8D8D8',
	muted: '#737373',
	text: '#0A0A0A',
	page: '#FFFFFF'
};

export const theme = createTheme({
	fontFamily: 'var(--font-geist-sans), system-ui, sans-serif',
	headings: { fontFamily: 'var(--font-sora), system-ui, sans-serif', fontWeight: '600' },
	primaryColor: 'digdaya',
	primaryShade: 5,
	colors: { digdaya },
	defaultRadius: 'md'
});
