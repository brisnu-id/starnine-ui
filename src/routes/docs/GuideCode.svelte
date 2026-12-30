<script lang="ts">
	import type { Snippet } from 'svelte';
	import CopyButton from './CopyButton.svelte';
	import GuideIcon from './GuideIcon.svelte';
	let {
		code,
		lines,
		filename,
		label,
		tools
	}: {
		code: string;
		lines?: { content: string; color?: string }[][];
		filename: string;
		label: string;
		tools?: Snippet;
	} = $props();
</script>

<div class="source">
	<div>
		{filename}
		<div class="flex items-center gap-3">
			{@render tools?.()}
			<CopyButton text={code} {label}>
				<GuideIcon path="m7 7-5 5 5 5m10-10 5 5-5 5m-3-14-4 18" size={20} />
			</CopyButton>
		</div>
	</div>
	<pre><code
			>{#each code.split('\n') as line, i (i)}<span
					class="line"
					class:imported={!lines && line.startsWith('import')}
					class:highlighted={!lines && /^export |^\s*<\/?[A-Z]/.test(line)}
					>{#if lines}{#each lines[i] as token, j (j)}<span style:color={token.color}
								>{token.content}</span
							>{/each}{:else}{line}{/if}</span
				>{/each}</code
		></pre>
</div>

<style>
	.highlighted {
		color: #a5e8db;
	}
	.source {
		--shiki-foreground: #effaf7;
		--shiki-token-keyword: #ff9fb4;
		--shiki-token-function: #c6b4ff;
		--shiki-token-string: #bdf6ab;
		--shiki-token-string-expression: var(--shiki-token-string);
		--shiki-token-constant: #ffd18a;
		--shiki-token-parameter: #9edbff;
		--shiki-token-punctuation: #a5e8db;
		--shiki-token-comment: #98b6af;
		--shiki-token-link: #9edbff;
		background: #112d29;
		border-radius: 4px;
		color: white;
		font: 500 15px/27px var(--nu-font-mono);
	}
	.source > div {
		display: flex;
		align-items: center;
		justify-content: space-between;
		color: #c4dbd5;
		font-size: 14px;
		height: 47px;
		padding: 0 22px;
		border-bottom: 1px solid #304b45;
	}
	pre {
		overflow: auto;
		max-height: 460px;
		tab-size: 2;
		padding: 13px 22px 18px;
		counter-reset: line;
	}
	.line {
		line-height: 27px;
		display: block;
		min-height: 27px;
	}
	.line::before {
		counter-increment: line;
		content: counter(line);
		color: #8ea9a3;
		font-size: 14px;
		line-height: 1;
		display: inline-block;
		width: 16px;
		text-align: right;
		margin-right: 22px;
		user-select: none;
	}
	.imported {
		color: #bdf6ab;
	}
	@media (max-width: 740px) {
		.source {
			font-size: 13px;
		}
		.source > div,
		pre {
			padding-inline: 14px;
		}
		pre {
			white-space: pre-wrap;
			overflow-wrap: anywhere;
		}
		.line {
			padding-left: 28px;
			text-indent: -28px;
		}
		.line::before {
			text-indent: 0;
			margin-right: 12px;
		}
	}
</style>
