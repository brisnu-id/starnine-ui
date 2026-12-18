<script lang="ts">
	interface Props {
		/** `brand` keeps the official two colors (the purple top is part of the logo). */
		color?: 'brand' | 'white' | 'green' | 'ink';
		wordmark?: boolean;
		size?: number;
	}

	let { color = 'brand', wordmark = true, size = 26 }: Props = $props();

	const fills = { white: '#ffffff', green: '#19b378', ink: '#0a0a0a' };
	const top = $derived(color === 'brand' ? '#b211de' : fills[color]);
	const bowl = $derived(color === 'brand' ? '#19b378' : fills[color]);
</script>

<span class="nu-logo" style:color={color === 'white' ? '#ffffff' : '#0a0a0a'}>
	<svg
		width={size}
		height={size}
		viewBox="0 0 84 84"
		role={wordmark ? undefined : 'img'}
		aria-label={wordmark ? undefined : 'NU Identity'}
		aria-hidden={wordmark ? 'true' : undefined}
	>
		<path
			fill={top}
			d="M67.8462 21C67.8462 18.3235 65.6765 16.1538 63 16.1538H21C18.3235 16.1538 16.1538 18.3235 16.1538 21V33.9231H0V21C0 9.40202 9.40202 0 21 0H63C74.598 0 84 9.40202 84 21V33.9231H67.8462V21Z"
		/>
		<path
			fill={bowl}
			d="M16.1538 42C16.1538 48.8548 18.8773 55.4285 23.7244 60.2756C28.5715 65.1227 35.1452 67.8462 42 67.8462C48.8548 67.8462 55.4285 65.1227 60.2756 60.2756C65.1227 55.4285 67.8462 48.8548 67.8462 42H84C84 53.1391 79.575 63.8219 71.6985 71.6985C63.8219 79.575 53.1391 84 42 84C30.8609 84 20.1781 79.575 12.3015 71.6985C4.425 63.8219 0 53.1391 0 42H16.1538Z"
		/>
	</svg>
	{#if wordmark}NU Identity{/if}
</span>
