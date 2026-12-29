<script lang="ts">
	import { Button } from '#lib';
	import buttonSource from '#lib/components/Button.svelte?raw';
	import CopyButton from '../../CopyButton.svelte';
	import GuideIcon from '../../GuideIcon.svelte';
	import Examples from '../../examples/button.svelte';
	import { buttonVariants } from '../../playground';

	type Variant = (typeof buttonVariants)[number][0];
	const states = ['default', 'hover', 'focus-visible', 'pressed', 'disabled', 'loading'] as const;
	const sizes = [
		{ size: 'sm', x: 16, icon: 10, gap: 6, height: 32, y: 6 },
		{ size: 'md', x: 24, icon: 16, gap: 8, height: 40, y: 8 },
		{ size: 'lg', x: 28, icon: 20, gap: 8, height: 48, y: 12 }
	] as const;

	let replay = $state(0);
	let selectedVariant = $state<Variant>('primary');
	let text = $state('Simpan');
	const label = $derived(text.trim() || 'Simpan');
	const copyPrompt = $derived(`## Integrate the <Button /> component from Star 9 UI

You are helping integrate a Svelte component into an existing application.

### Component: Button
### Variant: Svelte 5 + TypeScript + CSS

### Usage Example
\`\`\`svelte
<${'script'} lang="ts">
  import Button from '$lib/nu-ui/components/Button.svelte';
</${'script'}>

<Button variant="${selectedVariant}" size="md">{${JSON.stringify(label)}}</Button>
\`\`\`

### Props
| Prop | Type | Default | Description |
|------|------|---------|-------------|
| children | Snippet | — | Button text, icon, or both. |
| variant | 'primary', 'accent', 'outline', 'ghost', 'danger' | 'primary' | Visual style. |
| size | 'sm', 'md', 'lg' | 'md' | Button padding and font size. |
| loading | boolean | false | Shows a spinner and disables the button. Sets aria-busy. |
| disabled | boolean | false | Disables the button. |
| type | 'button', 'submit', 'reset' | 'button' | Native button type. |
| onclick | (event: MouseEvent) => void | — | Native click handler. |
| class | HTMLButtonAttributes['class'] | — | Additional CSS classes. |
| aria-label | string | — | Accessible name for an icon-only button. |

Other native button attributes are forwarded to the underlying button.

### Full Component Source
\`\`\`svelte
${buttonSource.trim()}
\`\`\`

### Integration Instructions
1. Install the component and its shared CSS with the registry command below.
2. Import \`$lib/nu-ui/styles/tokens.css\` and then \`$lib/nu-ui/styles/components.css\` once in the root layout.
3. Use the import and markup from the example. Adjust the import path if the project uses a different alias.
4. Use \`type="submit"\` for form submissions and provide an accessible label for icon-only buttons.

\`\`\`bash
npx shadcn@latest add https://star9.nuwaira.id/r/button.json
\`\`\`
`);
</script>

<section id="pratinjau" aria-label="Pratinjau">
	<div class="preview">
		<div class="preview-group" role="group" aria-labelledby="preview-variants">
			<div class="preview-header">
				<h2 id="preview-variants">Variant</h2>
				<CopyButton text={copyPrompt} label="Copy for AI" size="sm" enhanced>
					{#snippet icon()}
						<GuideIcon
							path="M8 8V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2M6 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"
							size={16}
						/>
					{/snippet}
				</CopyButton>
			</div>
			<div class="preview-items">
				{#each buttonVariants as variant (variant)}
					<div class="preview-item">
						<Button
							{variant}
							aria-label={label + ' (' + variant + ')'}
							aria-pressed={selectedVariant === variant}
							onclick={() => (selectedVariant = variant)}
							class="max-w-full wrap-anywhere"
						>
							{label}
						</Button>
						<span class:current={selectedVariant === variant}>{variant}</span>
					</div>
				{/each}
			</div>
		</div>
		<div class="preview-group" role="group" aria-labelledby="preview-states">
			<h2 id="preview-states">State</h2>
			<div class="preview-items">
				{#each states as state (state)}
					<div class="preview-item">
						<Button
							variant={selectedVariant}
							disabled={state === 'disabled'}
							loading={state === 'loading'}
							data-preview-state={state}
							aria-label={label + ' (' + state + ')'}
							class="max-w-full wrap-anywhere"
						>
							{label}
						</Button>
						<span>{state}</span>
					</div>
				{/each}
			</div>
		</div>
		<div class="preview-group" role="group" aria-labelledby="preview-sizes">
			<h2 id="preview-sizes">Size</h2>
			<div class="preview-items size-items">
				{#each sizes as { size } (size)}
					<div class="preview-item">
						<Button
							variant={selectedVariant}
							{size}
							aria-label={label + ' (' + size + ')'}
							class="max-w-full wrap-anywhere"
						>
							{label}
						</Button>
						<span>{size}</span>
					</div>
				{/each}
			</div>
		</div>
		<div class="preview-group" role="group" aria-labelledby="preview-icons">
			<h2 id="preview-icons">Icon</h2>
			<div class="preview-items">
				<div class="preview-item">
					<Button variant={selectedVariant} class="max-w-full wrap-anywhere">
						<GuideIcon path="m4 12 5 5L20 6" />
						{label}
					</Button>
					<span>Leading icon</span>
				</div>
				<div class="preview-item">
					<Button variant={selectedVariant} class="max-w-full wrap-anywhere">
						{label}
						<GuideIcon path="M4 12h16m-6-6 6 6-6 6" />
					</Button>
					<span>Trailing icon</span>
				</div>
				<div class="preview-item">
					<Button variant={selectedVariant} aria-label="Bookmark draft">
						<GuideIcon path="M6 4h12v16l-6-4-6 4z" />
					</Button>
					<span>Icon only</span>
				</div>
			</div>
		</div>
	</div>
	<div class="preview-editor nu-field">
		<label class="nu-label" for="button-preview-text">Text</label>
		<input class="nu-input" id="button-preview-text" bind:value={text} />
	</div>
</section>

<section id="padding">
	<h2>Padding</h2>
	<p>
		X menunjukkan padding horizontal dan Y menunjukkan padding vertikal. Sisi yang memuat ikon atau
		spinner memakai padding yang lebih kecil.
	</p>
	<div class="padding-grid">
		{#each sizes as { size, x, y, icon, gap, height } (size)}
			<figure class="padding-card">
				<figcaption><code>{size}</code>{size === 'md' ? ' · Default' : ''}</figcaption>
				{#each ['Text only', 'Leading icon', 'Trailing icon', 'Icon only'] as kind (kind)}
					{@const leading = kind === 'Leading icon'}
					{@const trailing = kind === 'Trailing icon'}
					{@const iconOnly = kind === 'Icon only'}
					<div class="padding-example">
						<span class="diagram-label">{kind}</span>
						<div
							class={['nu-btn', 'nu-btn-' + size, 'padding-diagram']}
							data-leading-icon={leading || undefined}
							data-trailing-icon={trailing || undefined}
							data-icon-only={iconOnly || undefined}
							style:--py={y + 'px'}
							aria-hidden="true"
						>
							{#if iconOnly}
								<GuideIcon path="M6 4h12v16l-6-4-6 4z" />
							{:else}
								<span class="diagram-content">
									{#if leading}<GuideIcon path="m4 12 5 5L20 6" />{/if}
									<span>Simpan</span>
									{#if trailing}<GuideIcon path="M4 12h16m-6-6 6 6-6 6" />{/if}
								</span>
							{/if}
						</div>
						<div class="padding-values">
							{#if iconOnly}
								<span class="padding-x">{height} × {height} px</span>
							{:else if leading || trailing}
								<span class="padding-x">Left {leading ? icon : x} px</span>
								<span class="padding-x">Right {trailing ? icon : x} px</span>
								<span class="padding-gap">Gap {gap} px</span>
							{:else}
								<span class="padding-x">X {x} px</span>
								<span class="padding-y">Y {y} px</span>
							{/if}
						</div>
					</div>
				{/each}
			</figure>
		{/each}
	</div>
</section>

<section id="aksesibilitas">
	<h2>Aksesibilitas</h2>
	<p>
		Untuk tombol yang hanya berisi ikon, tambahkan aria-label yang menjelaskan tindakan. Misalnya,
		gunakan “Hapus foto” untuk ikon tempat sampah pada foto profil.
	</p>
	<details>
		<summary>Contoh formulir dan tombol ikon</summary>
		<button class="edit" onclick={() => replay++}>Ulangi contoh</button>
		{#key replay}<Examples />{/key}
	</details>
</section>

<style>
	.preview {
		border: 1px solid var(--line);
		border-radius: 4px;
	}
	.preview {
		background-color: #f8f8f8;
		padding: 24px;
	}
	.preview-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 8px;
	}
	.preview-header :global(.nu-btn) {
		margin-top: -12px;
		position: relative;
		right: -12px;
	}
	.preview-group + .preview-group {
		margin-top: 24px;
	}
	.preview-group h2 {
		font: 600 14px/20px var(--nu-font-sans);
		text-align: left;
	}
	.preview-items {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-start;
		gap: 12px;
		margin-top: 8px;
	}
	.preview-item {
		display: grid;
		justify-items: center;
		align-content: end;
		gap: 4px;
		min-width: 0;
		max-width: 100%;
	}
	.size-items {
		align-items: end;
	}
	.preview-item span {
		color: var(--soft);
		font: 400 12px/16px var(--nu-font-mono);
	}
	.preview-item .current {
		color: var(--nu-ink);
		font-weight: 600;
	}
	.preview :global([data-preview-state='hover'].nu-btn-primary) {
		background: var(--nu-primary-hover);
	}
	.preview :global([data-preview-state='hover'].nu-btn-accent) {
		background: var(--nu-accent-hover);
	}
	.preview :global([data-preview-state='hover'].nu-btn-outline) {
		border-color: rgb(10 10 10 / 0.4);
	}
	.preview :global([data-preview-state='hover'].nu-btn-ghost) {
		background: var(--nu-stone);
	}
	.preview :global([data-preview-state='hover'].nu-btn-danger) {
		background: var(--nu-danger-text);
	}
	.preview :global([data-preview-state='focus-visible']) {
		outline: 2px solid var(--nu-primary);
		outline-offset: 2px;
	}
	.preview :global([data-preview-state='focus-visible'].nu-btn-accent) {
		outline-color: var(--nu-accent);
	}
	.preview :global([data-preview-state='pressed']) {
		transform: scale(0.96);
	}
	.preview-editor {
		width: min(192px, 100%);
		margin-top: 16px;
	}
	.edit {
		display: flex;
		align-items: center;
		gap: 6px;
		position: absolute;
		right: 10px;
		top: 8px;
		color: #48665a;
		padding: 4px 8px;
		font-size: 14px;
		font-weight: 500;
		border-radius: 4px;
	}
	.edit:hover {
		background: #e3eee8;
	}
	.padding-grid {
		--padding-x: #49c99c;
		--padding-y: #ffbf47;
		--icon-gap: #a89aff;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 204px), 1fr));
		gap: 12px;
		margin-top: 16px;
	}
	.padding-card {
		display: grid;
		justify-items: start;
		align-content: space-between;
		gap: 16px;
		margin: 0;
		padding: 16px;
		border: 1px solid var(--line);
		border-radius: 4px;
		background: var(--nu-canvas);
		font-size: 14px;
	}
	.padding-card figcaption {
		color: var(--soft);
	}
	.padding-card code {
		color: var(--nu-ink);
		font-weight: 600;
	}
	.padding-example {
		display: grid;
		justify-items: start;
		gap: 8px;
	}
	.diagram-label {
		font-weight: 600;
	}
	.padding-diagram {
		cursor: default;
		pointer-events: none;
		border-color: #56645e;
		color: var(--nu-ink);
		background: linear-gradient(
			to bottom,
			var(--padding-y) 0 var(--py),
			var(--padding-x) var(--py) calc(100% - var(--py)),
			var(--padding-y) calc(100% - var(--py))
		);
		background-origin: padding-box;
		background-repeat: no-repeat;
	}
	.padding-diagram[data-icon-only] {
		background: var(--padding-x);
	}
	.diagram-content {
		display: inline-flex;
		align-items: center;
		gap: inherit;
	}
	.diagram-content,
	.padding-gap {
		background: var(--icon-gap);
	}
	.diagram-content > span,
	.padding-diagram :global(svg) {
		background: var(--nu-canvas);
	}
	.diagram-content :global(svg) {
		height: 1lh;
	}
	.padding-values {
		font-size: 12px;
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.padding-values span {
		padding: 3px 6px;
		font-weight: 500;
		border-radius: 4px;
		color: var(--nu-ink);
		white-space: nowrap;
	}
	.padding-x {
		background: var(--padding-x);
	}
	.padding-y {
		background: var(--padding-y);
	}
	details {
		position: relative;
		margin-top: 16px;
	}
	summary {
		color: var(--green);
		font-size: 14px;
		font-weight: 500;
	}
	details[open] summary {
		margin-bottom: 16px;
	}
	details .edit {
		top: -5px;
	}
	@media (max-width: 740px) {
		.preview {
			padding-inline: 16px;
		}
		.preview-header :global(.nu-btn) {
			right: -8px;
		}
		details .edit {
			position: static;
			margin-bottom: 8px;
		}
	}
</style>
