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
	import type { Values } from './playground';

	// the values come from the controls of the same component, so their types match
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let { name, values }: { name: string; values: Values & Record<string, any> } = $props();

	let open = $state(false);
	const text = $derived(String(values.text ?? ''));
</script>

{#if name === 'button'}
	<Button variant={values.variant} loading={values.loading} disabled={values.disabled}>
		{text}
	</Button>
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
