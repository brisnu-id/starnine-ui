import { createCssVariablesTheme, createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import bash from 'shiki/langs/bash.mjs';
import css from 'shiki/langs/css.mjs';
import html from 'shiki/langs/html.mjs';
import kotlin from 'shiki/langs/kotlin.mjs';
import svelte from 'shiki/langs/svelte.mjs';
import swift from 'shiki/langs/swift.mjs';
import tsx from 'shiki/langs/tsx.mjs';

// the colors are --shiki-* variables, set in routes/layout.css
const highlighter = await createHighlighterCore({
	themes: [createCssVariablesTheme()],
	langs: [bash, css, html, kotlin, svelte, swift, tsx],
	engine: createJavaScriptRegexEngine()
});

export type Language = 'bash' | 'css' | 'html' | 'kotlin' | 'svelte' | 'swift' | 'tsx';

export interface Block {
	code: string;
	html: string;
}

export const highlight = (code: string, lang: Language): Block => ({
	code,
	html: highlighter.codeToHtml(code, { lang, theme: 'css-variables' })
});

export function guideBlock(code: string, lang: Language) {
	const { tokens } = highlighter.codeToTokens(code, { lang, theme: 'css-variables' });
	return {
		code,
		lines: tokens.map((line) => line.map(({ content, color }) => ({ content, color })))
	};
}
