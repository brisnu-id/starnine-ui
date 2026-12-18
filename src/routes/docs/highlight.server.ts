import { createCssVariablesTheme, createHighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import bash from 'shiki/langs/bash.mjs';
import css from 'shiki/langs/css.mjs';
import html from 'shiki/langs/html.mjs';
import svelte from 'shiki/langs/svelte.mjs';
import tsx from 'shiki/langs/tsx.mjs';
import vue from 'shiki/langs/vue.mjs';

// the colors are --shiki-* variables, set in routes/layout.css
const highlighter = await createHighlighterCore({
	themes: [createCssVariablesTheme()],
	langs: [bash, css, html, svelte, tsx, vue],
	engine: createJavaScriptRegexEngine()
});

export type Language = 'bash' | 'css' | 'html' | 'svelte' | 'tsx' | 'vue';

export interface Block {
	code: string;
	html: string;
}

export const highlight = (code: string, lang: Language): Block => ({
	code,
	html: highlighter.codeToHtml(code, { lang, theme: 'css-variables' })
});
