<script lang="ts">
	interface Props {
		name?: string;
		src?: string;
		size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
		shape?: 'circle' | 'square';
		tone?: 'green' | 'blue' | 'purple' | 'neutral';
		status?: 'online' | 'away' | 'busy' | 'offline';
		decorative?: boolean;
	}

	let {
		name = '',
		src,
		size = 'md',
		shape = 'circle',
		tone = 'neutral',
		status,
		decorative = false
	}: Props = $props();
	const labels = { online: 'Online', away: 'Pergi', busy: 'Sibuk', offline: 'Offline' };
	const words = $derived(name.trim().split(/\s+/));
	const initials = $derived(
		[words[0], words.length > 1 ? words.at(-1) : '']
			.map((word) => Array.from(word || '')[0])
			.join('')
			.toUpperCase()
	);
	const label = $derived((name.trim() || 'Pengguna') + (status ? ', ' + labels[status] : ''));

	function reveal(image: HTMLImageElement) {
		const show = () => {
			if (image.naturalWidth) image.dataset.loaded = 'true';
		};
		if (image.complete) show();
		else image.addEventListener('load', show, { once: true });
		return () => image.removeEventListener('load', show);
	}
</script>

<span
	class="nu-avatar"
	data-size={size}
	data-shape={shape}
	data-tone={tone}
	data-status={status}
	role="img"
	aria-label={decorative ? undefined : label}
	aria-hidden={decorative || undefined}
>
	{#if initials}{initials}{:else}
		<svg
			viewBox="0 0 24 24"
			width="60%"
			height="60%"
			fill="none"
			stroke="currentColor"
			stroke-width="1.8"
			stroke-linecap="round"
			aria-hidden="true"
		>
			<circle cx="12" cy="8" r="4" /><path d="M4 21a8 7 0 0 1 16 0" />
		</svg>
	{/if}
	{#if src}
		{#key src}<img {src} alt="" {@attach reveal} />{/key}
	{/if}
</span>
