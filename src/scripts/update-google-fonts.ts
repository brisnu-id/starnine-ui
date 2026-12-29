import { format } from 'prettier';
import { writeFile } from 'node:fs/promises';

const source = 'https://fonts.google.com/metadata/fonts';
const response = await fetch(source);
if (!response.ok) throw new Error('Google Fonts HTTP ' + response.status);
interface Family {
	family: string;
	popularity: number;
	fonts: Record<string, unknown>;
}
const { familyMetadataList } = (await response.json()) as { familyMetadataList: Family[] };
const catalog = familyMetadataList
	.sort((a, b) => a.popularity - b.popularity)
	.map(({ family, fonts }) => {
		if (!/^[A-Za-z0-9 -]+$/.test(family)) throw new Error('Unexpected font family ' + family);
		const weight = Object.keys(fonts)
			.filter((key) => /^\d+$/.test(key))
			.map(Number)
			.sort((a, b) => Math.abs(a - 400) - Math.abs(b - 400))[0];
		if (!weight && !fonts['400i']) throw new Error('Missing regular style for ' + family);
		const suffix = weight
			? ':wght@' + weight + (weight !== 700 && fonts['700'] ? ';700' : '')
			: ':ital@1';
		return "\t'" + family + "': '" + suffix + "'";
	});
if (!catalog.length) throw new Error('Empty Google Fonts catalog');
await writeFile(
	new URL('../lib/components/googleFonts.ts', import.meta.url),
	await format(
		'// Generated from ' +
			source +
			' by bun src/scripts/update-google-fonts.ts\nexport const googleFonts: Record<string, string> = {\n' +
			catalog.join(',\n') +
			'\n};\n',
		{ parser: 'typescript', useTabs: true, singleQuote: true, trailingComma: 'none' }
	)
);
