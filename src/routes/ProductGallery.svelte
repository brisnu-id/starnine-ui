<script lang="ts">
	import { asset } from '$app/paths';
	import { prefersReducedMotion } from 'svelte/motion';

	const slides = [
		[
			'Form Wizard',
			asset('showcase/wizard.webp'),
			'Formulir pendaftaran acara empat langkah dengan isian data peserta'
		],
		[
			'User Management',
			asset('showcase/users.webp'),
			'Tabel pengguna dengan pencarian, filter peran, status, dan undangan'
		],
		[
			'Rich Text Editor',
			asset('showcase/editor.webp'),
			'Editor artikel dengan toolbar pemformatan, teks terpilih, dan kutipan'
		],
		[
			'Analitik Produk',
			asset('showcase/analytics.webp'),
			'Grafik aktivitas pengguna, konversi, dan sumber kunjungan'
		],
		[
			'Pemesanan Tiket',
			asset('showcase/rail.webp'),
			'Pilihan jadwal dan harga tiket kereta Jakarta ke Bandung'
		]
	] as const;
	let index = $state(0);
	let playing = $derived(!prefersReducedMotion.current);
	let hidden = $state(false);
	let previous = $state<number | null>(null);
	let backwards = $state(false);

	function select(i: number) {
		const next = (i + slides.length) % slides.length;
		if (next === index) return;

		// Choose the shorter route, including across the last/first boundary.
		backwards = (next - index + slides.length) % slides.length > slides.length / 2;
		previous = index;
		index = next;
	}
</script>

<svelte:document onvisibilitychange={() => (hidden = document.hidden)} />
<div class="gallery" role="region" aria-label="Contoh produk" aria-roledescription="karusel">
	<div class="stack">
		{#key index}
			<div class="cards" class:moving={previous !== null} class:backwards>
				{#each [previous, index] as slide (slide)}
					{#if slide !== null}
						<div
							class="card"
							class:outgoing={slide === previous}
							class:deal={backwards ? slide === index : slide === previous}
						>
							<img
								src={slides[slide][1]}
								alt={slide === index ? slides[slide][2] : ''}
								width="2260"
								height="1010"
								fetchpriority={slide === index ? 'high' : 'auto'}
							/>
						</div>
					{/if}
				{/each}
			</div>
		{/key}
	</div>
	<div class="controls">
		<div class="steps">
			{#each slides as [name], i (name)}
				<button
					aria-label={name}
					aria-current={i === index ? 'true' : undefined}
					onclick={() => select(i)}
				></button>
			{/each}
		</div>
		<div class="buttons">
			<button aria-label="Contoh sebelumnya" onclick={() => select(index - 1)}>
				<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6" /></svg>
			</button>
			<button
				aria-label={playing ? 'Jeda galeri' : 'Putar galeri'}
				onclick={() => (playing = !playing)}
			>
				<svg class="timer" viewBox="0 0 32 32" aria-hidden="true">
					<circle class="track" cx="16" cy="16" r="13" />
					{#key index}
						<circle
							class="progress"
							cx="16"
							cy="16"
							r="13"
							pathLength="1"
							style:animation-play-state={playing && !hidden ? 'running' : 'paused'}
							onanimationend={() => select(index + 1)}
						/>
					{/key}
					<g class="symbol" class:paused={!playing}>
						<rect class="left-bar" width="32" height="32" />
						<rect class="right-bar" width="32" height="32" />
					</g>
				</svg>
			</button>
			<button aria-label="Contoh berikutnya" onclick={() => select(index + 1)}>
				<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6" /></svg>
			</button>
		</div>
	</div>
</div>

<style>
	.gallery {
		max-width: 1130px;
		margin: auto;
		position: relative;
		color: #111412;
	}
	.stack {
		--gap: 19px;
		--middle: translateY(calc(-1 * var(--gap))) scale(0.944);
		--back: translateY(calc(-2 * var(--gap))) scale(0.888);
		position: relative;
		aspect-ratio: 1130/505;
		isolation: isolate;
	}
	.cards,
	.card,
	.cards::before,
	.cards::after {
		position: absolute;
		inset: 0;
		border-radius: 4px;
		transform-origin: top center;
		pointer-events: none;
	}
	.cards::before,
	.cards::after {
		content: '';
	}
	.cards::before {
		transform: var(--back);
		background: #89bea9;
	}
	.cards::after {
		transform: var(--middle);
		background: #d1ecdd;
	}
	.card {
		z-index: 1;
		background: #d1ecdd;
		overflow: hidden;
	}
	img {
		width: 100%;
		height: 100%;
		border: 1px solid #dfe7e2;
		border-radius: 4px;
	}
	.outgoing {
		visibility: hidden;
	}
	/* Only the front sheet moves past the bottom edge of the stack. */
	.deal {
		z-index: 2;
		background: transparent;
	}
	@media (prefers-reduced-motion: no-preference) {
		.moving {
			--motion: 700ms cubic-bezier(0.4, 0, 0.22, 1);
		}
		.moving.backwards {
			--motion: 650ms cubic-bezier(0.78, 0, 0.6, 1) reverse;
		}
		.moving::before {
			animation: replenish var(--motion);
		}
		.moving::after {
			animation: advance var(--motion);
		}
		.moving .card:not(.deal) {
			animation: promote var(--motion);
		}
		.moving .card:not(.deal) img {
			animation: reveal-card var(--motion);
		}
		.moving .deal img {
			animation: slide-out var(--motion);
		}
	}
	@keyframes slide-out {
		from {
			visibility: visible;
			transform: none;
		}
		to {
			visibility: visible;
			transform: translate(-5%, 108%) rotate(-3deg) scale(0.97);
		}
	}
	@keyframes promote {
		from {
			visibility: visible;
			transform: var(--middle);
		}
		26% {
			transform: translateY(calc(-1.55 * var(--gap))) scale(0.937);
		}
		78% {
			transform: translateY(2px) scale(1.002);
		}
		to {
			visibility: visible;
			transform: none;
		}
	}
	@keyframes reveal-card {
		from {
			opacity: 0;
		}
		38%,
		to {
			opacity: 1;
		}
	}
	@keyframes advance {
		from {
			transform: var(--back);
			background: #89bea9;
		}
		26% {
			transform: translateY(calc(-2.65 * var(--gap))) scale(0.88);
		}
	}
	@keyframes replenish {
		from {
			transform: var(--back);
			opacity: 0;
		}
		30% {
			transform: translateY(calc(-3.4 * var(--gap))) scale(0.835);
			opacity: 1;
		}
	}

	.controls {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		column-gap: 16px;
		align-items: center;
		margin-top: 20px;
		position: relative;
	}
	.steps,
	.buttons {
		display: flex;
		gap: 8px;
	}
	.steps button {
		flex: 0 1 36px;
		min-width: 0;
		height: 40px;
	}
	.steps button::before {
		content: '';
		display: block;
		background: #d9e3de;
		height: 4px;
		border-radius: 4px;
	}
	.steps button[aria-current]::before,
	.steps button:hover::before {
		background: #0c6e49;
	}
	.buttons {
		justify-self: end;
	}
	.buttons button {
		display: grid;
		place-items: center;
		border: 1px solid #dfe7e2;
		border-radius: 4px;
		width: 40px;
		height: 40px;
	}
	.buttons button:hover {
		background: #e9fbf3;
	}
	svg {
		width: 18px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.timer {
		width: 32px;
	}
	.symbol {
		fill: currentColor;
		stroke: none;
		transform-origin: center;
	}
	.left-bar {
		clip-path: polygon(13px 11px, 15px 11px, 15px 21px, 13px 21px);
	}
	.right-bar {
		clip-path: polygon(17px 11px, 19px 11px, 19px 21px, 17px 21px);
	}
	/* Join the two bars at the middle of the play triangle. */
	.paused .left-bar {
		clip-path: polygon(13px 10.5px, 17.25px 13.1px, 17.25px 18.9px, 13px 21.5px);
	}
	.paused .right-bar {
		clip-path: polygon(16.75px 12.8px, 22px 16px, 22px 16px, 16.75px 19.2px);
	}
	@media (prefers-reduced-motion: no-preference) {
		.symbol rect {
			transition: clip-path 280ms cubic-bezier(0.22, 1, 0.36, 1);
		}
		.symbol {
			transition: transform 240ms cubic-bezier(0.34, 1.56, 0.64, 1);
		}
		button:active .symbol {
			transform: scale(0.8);
			transition-duration: 80ms;
		}
	}
	.track {
		stroke: #d9e3de;
	}
	.progress {
		stroke: #0c6e49;
		stroke-dasharray: 1;
		stroke-dashoffset: 1;
		transform-origin: center;
		transform: rotate(-90deg);
		/* The ring itself drives the slide change, so pausing preserves elapsed time. */
		animation: countdown 3s linear forwards;
	}
	@keyframes countdown {
		to {
			stroke-dashoffset: 0;
		}
	}
	@media (max-width: 800px) {
		.controls {
			margin-top: 12px;
		}
		.stack {
			--gap: 12px;
		}
	}
</style>
