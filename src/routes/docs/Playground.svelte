<script lang="ts">
	import {
		Alert,
		Badge,
		Button,
		Card,
		Dialog,
		EmptyState,
		Field,
		Illustration,
		Logo,
		PageHeader
	} from '#lib';
	import { buttonVariants, type Values } from './playground';

	// the values come from the controls of the same component, so their types match
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let { name, values }: { name: string; values: Values & Record<string, any> } = $props();

	let open = $state(false);
	const text = $derived(String(values.text ?? ''));
</script>

{#if name === 'button'}
	<div
		class="flex flex-wrap justify-center gap-x-4 gap-y-5"
		role="group"
		aria-label="Varian Button"
	>
		{#each buttonVariants as variant (variant)}
			{@const selected = variant === values.variant}
			<div class="flex max-w-full min-w-24 flex-col items-center gap-2">
				<Button
					{variant}
					loading={selected && values.loading}
					disabled={selected && values.disabled}
					aria-label="{text} ({variant})"
					class="max-w-full wrap-anywhere"
				>
					{text}
				</Button>
				<span
					class={[
						'font-mono text-xs',
						selected ? 'font-semibold text-(--nu-ink)' : 'text-(--nu-muted)'
					]}
					aria-hidden="true"
				>
					{variant}
				</span>
			</div>
		{/each}
		<div class="flex max-w-full min-w-24 flex-col items-center gap-2">
			<Button
				variant={values.variant}
				disabled
				aria-label="{text} (disabled)"
				class="max-w-full wrap-anywhere"
			>
				{text}
			</Button>
			<span class="font-mono text-xs text-(--nu-muted)" aria-hidden="true">disabled</span>
		</div>
	</div>
{:else if name === 'badge'}
	<Badge tone={values.tone}>{text}</Badge>
{:else if name === 'alert'}
	<div class="w-full max-w-md">
		<Alert tone={values.tone} title={values.title || undefined}>{text}</Alert>
	</div>
{:else if name === 'card'}
	<div class="w-full max-w-md"><Card title={values.title || undefined}>{text}</Card></div>
{:else if name === 'empty-state'}
	<div class="nu-card w-full max-w-md">
		<EmptyState title={values.title} description={values.description || undefined} />
	</div>
{:else if name === 'page-header'}
	<div class="w-full max-w-xl">
		<PageHeader
			eyebrow={values.eyebrow || undefined}
			title={values.title}
			description={values.description || undefined}
		/>
	</div>
{:else if name === 'logo'}
	<span
		class={['rounded-(--nu-radius-card) p-4', values.color === 'white' && 'bg-(--nu-brand-500)']}
	>
		<Logo color={values.color} wordmark={values.wordmark} size={values.size} />
	</span>
{:else if name === 'illustration'}
	<div class="w-full max-w-sm"><Illustration name={values.name} /></div>
{:else if name === 'dialog'}
	<Button variant="outline" onclick={() => (open = true)}>{values.action}</Button>
	<Dialog bind:open title={values.title}>
		<p>{text}</p>
		{#snippet actions()}
			<Button variant="outline" onclick={() => (open = false)}>Batal</Button>
			<Button variant="danger" onclick={() => (open = false)}>{values.action}</Button>
		{/snippet}
	</Dialog>
{:else if name === 'field'}
	<div class="w-full max-w-sm">
		<Field label={values.label} hint={values.hint || undefined} error={values.error || undefined}>
			{#snippet children(control)}
				<input class="nu-input" type="email" placeholder="nama@mail.nu.id" {...control} />
			{/snippet}
		</Field>
	</div>
{/if}
