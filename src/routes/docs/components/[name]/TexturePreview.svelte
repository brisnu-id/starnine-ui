<script lang="ts">
	import type { Component } from 'svelte';
	import PreviewHeader from './PreviewHeader.svelte';
	import Button from '#lib/components/Button.svelte';

	let {
		title,
		prompt,
		Example,
		size
	}: {
		Example: Component<{
			background: string;
			lineColor: string;
			cellSize: number;
			paused: boolean;
		}>;
		size: number;
		title: string;
		prompt: string;
	} = $props();
	const palettes = [
		{ label: 'Mint', background: '#eff7f3', lineColor: 'rgb(7 59 50 / 0.14)' },
		{ label: 'Pasir', background: '#fcf5e7', lineColor: 'rgb(137 84 14 / 0.25)' },
		{ label: 'Hutan', background: '#073b32', lineColor: 'rgb(162 247 205 / 0.36)' }
	];
	let palette = $state(palettes[0]);
	let cellSize = $derived(size);
	let paused = $state(false);
</script>

<section
	id="pratinjau"
	aria-label="Pratinjau"
	class="nu-card preview-panel preview"
	class:dark={palette.label === 'Hutan'}
>
	<div class="surface">
		<Example background={palette.background} lineColor={palette.lineColor} {cellSize} {paused} />
	</div>
	<PreviewHeader {title} {prompt} />
	<div class="tools">
		<div role="group" aria-label="Warna latar">
			{#each palettes as option (option.label)}
				<button
					type="button"
					aria-pressed={palette.label === option.label}
					onclick={() => (palette = option)}
				>
					<span style:background={option.background}></span>{option.label}
				</button>
			{/each}
		</div>
		<label>
			Ukuran <input
				type="range"
				min={size <= 36 ? 8 : 24}
				max={size <= 36 ? 80 : 168}
				step="4"
				bind:value={cellSize}
			/><output>
				{cellSize} px
			</output>
		</label>
		<Button variant="outline" size="sm" onclick={() => (paused = !paused)}>
			{paused ? 'Lanjutkan' : 'Jeda'}
		</Button>
	</div>
</section>

<style>
	.preview {
		position: relative;
		isolation: isolate;
		display: flex;
		flex-direction: column;
		gap: 240px;
		overflow: hidden;
	}
	.surface {
		position: absolute;
		inset: 0;
		z-index: -1;
		pointer-events: none;
	}
	.surface :global(> div) {
		height: 100%;
	}
	.dark :global(.preview-header h2) {
		color: white;
	}
	.tools,
	[role='group'],
	button,
	label {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.tools {
		flex-wrap: wrap;
		background: rgb(255 255 255 / 95%);
		border: 1px solid rgb(0 0 0 / 9%);
		border-radius: 6px;
		padding: 10px 12px;
		gap: 12px 20px;
		font-size: 14px;
	}
	[role='group'] {
		margin-right: auto;
		flex-wrap: wrap;
		gap: 4px;
	}
	button {
		padding: 5px 8px;
		border-radius: 4px;
		border: 1px solid transparent;
		font: 500 13px/20px var(--nu-font-sans);
	}
	button:hover {
		background: white;
	}
	button[aria-pressed='true'] {
		background: white;
		color: var(--green);
		border-color: var(--green);
	}
	span {
		width: 14px;
		height: 14px;
		border-radius: 50%;
		border: 1px solid #0002;
	}
	input {
		width: clamp(72px, 9vw, 128px);
		accent-color: var(--green);
	}
	output {
		font-size: 13px;
		width: 46px;
		font-variant-numeric: tabular-nums;
	}
</style>
