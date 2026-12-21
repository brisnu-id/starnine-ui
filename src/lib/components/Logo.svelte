<script lang="ts">
	interface Props {
		/** `brand` is the official NU green; same as `green`. */
		color?: 'brand' | 'white' | 'green' | 'ink';
		wordmark?: boolean;
		/** Height in px of the icon; the icon is square. */
		size?: number;
	}

	let { color = 'brand', wordmark = true, size = 20 }: Props = $props();

	const fills = { brand: '#19b378', white: '#ffffff', green: '#19b378', ink: '#0a0a0a' };

	// Layout icon (sidebar + header + content), same paths as assets/brand/mark.svg (static, safe for {@html}).
	const MARK = `<path d="M3 0H16A3 3 0 0 1 19 3V71A3 3 0 0 1 16 74H3A3 3 0 0 1 0 71V3A3 3 0 0 1 3 0Z"/><path d="M28 0H71A3 3 0 0 1 74 3V11A3 3 0 0 1 71 14H28A3 3 0 0 1 25 11V3A3 3 0 0 1 28 0Z"/><path d="M28 20H71A3 3 0 0 1 74 23V71A3 3 0 0 1 71 74H28A3 3 0 0 1 25 71V23A3 3 0 0 1 28 20Z"/>`;

	// The brand colour is green with a purple top-right bar (the 2nd path); single-colour variants stay flat.
	const paths = (c: string) =>
		c === 'brand' ? MARK.replace('<path d="M28 0', '<path fill="#7c4dfc" d="M28 0') : MARK;
</script>

<span class="nu-logo" style:color={color === 'white' ? '#ffffff' : '#0a0a0a'}>
	<svg
		width={size}
		height={size}
		viewBox="0 0 74 74"
		fill={fills[color]}
		role={wordmark ? undefined : 'img'}
		aria-label={wordmark ? undefined : 'Design System 9'}
		aria-hidden={wordmark ? 'true' : undefined}
	>
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html paths(color)}
	</svg>
	{#if wordmark}Design System 9{/if}
</span>
