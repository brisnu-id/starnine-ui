<script lang="ts" module>
	import { laptop, lockers, plug } from '@lucasmarkes/hairline';
	import { padlockShut, qrTile, settleLogo } from './illustrations.js';

	const figures = {
		identity: [settleLogo, 'Ubin layanan mengelilingi logo Design System 9'],
		padlock: [padlockShut, 'Gembok terkunci'],
		plug: [plug, 'Steker dan stopkontak'],
		lockers: [lockers, 'Deretan loker dengan satu pintu terbuka'],
		qr: [qrTile, 'Kode QR yang sedang dipindai'],
		laptop: [laptop, 'Laptop terbuka']
	} as const;
</script>

<script lang="ts">
	interface Props {
		name: 'identity' | 'padlock' | 'plug' | 'lockers' | 'qr' | 'laptop';
		/** Text for screen readers; every illustration has a default. */
		label?: string;
	}

	let { name, label }: Props = $props();

	const figure = $derived(figures[name]);
</script>

<div
	class="nu-illustration"
	role="img"
	aria-label={label ?? figure[1]}
	{@attach (element: HTMLDivElement) => {
		const mounted = figure[0](element);
		return () => mounted.destroy();
	}}
></div>
