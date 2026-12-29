<script lang="ts">
	import { prefersReducedMotion } from 'svelte/motion';
	import { cubicOut, quadInOut } from 'svelte/easing';

	interface Props {
		selected?: Date;
		open?: boolean;
		floating?: boolean;
		label?: string;
	}

	let {
		selected = $bindable(new Date()),
		open = $bindable(false),
		floating = false,
		label = 'Tanggal'
	}: Props = $props();

	const monthFormat = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' });
	const fullDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' });
	let month = $derived(new Date(selected.getFullYear(), selected.getMonth(), 1));
	let trigger: HTMLButtonElement;
	function reveal(node: HTMLElement) {
		if (!node.classList.contains('floating') || prefersReducedMotion.current) {
			return { duration: 0 };
		}

		return () => ({
			duration: open ? 480 : 270,
			easing: open ? cubicOut : quadInOut,
			css: (t: number, u: number) => {
				// Keep the same path when a click reverses the transition mid-flight.
				const lift = -14 * u + 6 * Math.sin(Math.PI * t);
				return `
					opacity: ${Math.min(1, t * 2.2)};
					transform: perspective(850px) translateY(${lift}px) rotateX(${-12 * u}deg) scale(${1 - 0.065 * u});
					clip-path: inset(-32px -32px calc(${96 * u}% - ${32 * t}px) -32px);
				`;
			}
		});
	}

	let direction = $state(0);
	let yearToggle = $state<HTMLButtonElement>();
	let showYears = $state(false);
	let firstYear = $state(0);
	function toggleYears() {
		firstYear = month.getFullYear() - 5;
		direction = 0;
		showYears = !showYears;
		yearToggle?.focus();
	}
	function selectYear(year: number) {
		month = new Date(year, month.getMonth(), 1);
		toggleYears();
	}
	function shift(n: number) {
		direction = n;
		if (showYears) {
			firstYear += n * 12;
			return;
		}
		month = new Date(month.getFullYear(), month.getMonth() + n, 1);
	}
	const dates = $derived.by(() => {
		const offset = (month.getDay() + 6) % 7;
		const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
		return Array.from(
			{ length: Math.ceil((offset + count) / 7) * 7 },
			(_, i) => new Date(month.getFullYear(), month.getMonth(), i + 1 - offset)
		);
	});
	function dismissOutside(calendar: HTMLElement) {
		if (!floating) return;
		function handleClick(event: MouseEvent) {
			const path = event.composedPath();
			if (!path.includes(calendar) && !path.includes(trigger)) open = false;
		}
		document.addEventListener('click', handleClick, true);
		return () => document.removeEventListener('click', handleClick, true);
	}
	function close() {
		open = false;
		trigger.focus();
	}
	function choose(date: Date) {
		selected = date;

		close();
	}
</script>

<div
	class="sample"
	class:animated={floating}
	{@attach (element: HTMLDivElement) => {
		function escape(event: KeyboardEvent) {
			if (event.key !== 'Escape' || !open) return;
			if (showYears) toggleYears();
			else close();
		}
		element.addEventListener('keydown', escape);
		return () => element.removeEventListener('keydown', escape);
	}}
>
	<button
		type="button"
		class="field"
		{@attach (node: HTMLButtonElement) => {
			trigger = node;
		}}
		aria-expanded={open}
		onclick={() => {
			showYears = false;
			if (!open) direction = 0;
			open = !open;
		}}
	>
		<span>{label}</span>
		<span class="value">
			<svg viewBox="0 0 24 24"><path d="M4 5h16v16H4ZM8 3v4M16 3v4M4 10h16" /></svg>
			{#key selected.getTime()}
				<span class="digits">{String(selected.getDate()).padStart(2, '0')}</span> <i>/</i>
				<span class="digits">{String(selected.getMonth() + 1).padStart(2, '0')}</span> <i>/</i>
				<span class="digits">{selected.getFullYear()}</span>
			{/key}
			<svg class="chevron" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg>
		</span>
	</button>
	{#if open}
		<div
			class="calendar"
			class:floating
			role="group"
			aria-label="Kalender"
			style:--start={direction === 0 ? '85ms' : '0ms'}
			style:--slide={`${direction * 24}px`}
			{@attach dismissOutside}
			transition:reveal
		>
			<div class="month">
				<button
					type="button"
					class="year-toggle"
					bind:this={yearToggle}
					aria-expanded={showYears}
					aria-label={showYears
						? 'Kembali ke kalender'
						: `Pilih tahun, ${monthFormat.format(month)}`}
					onclick={toggleYears}
				>
					<span aria-live="polite">
						{#if showYears}
							{firstYear}–{firstYear + 11}
						{:else}
							{#key month}<strong>{monthFormat.format(month)}</strong>{/key}
						{/if}
					</span>
					<svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg>
				</button>
				<button
					type="button"
					aria-label={showYears ? '12 tahun sebelumnya' : 'Bulan sebelumnya'}
					onclick={() => shift(-1)}
				>
					<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6" /></svg>
				</button>
				<button
					type="button"
					aria-label={showYears ? '12 tahun berikutnya' : 'Bulan berikutnya'}
					onclick={() => shift(1)}
				>
					<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6" /></svg>
				</button>
			</div>
			{#if showYears}
				<div class="years" role="group" aria-label="Pilih tahun">
					{#key firstYear}
						{#each Array.from({ length: 12 }, (_, i) => firstYear + i) as year, index (year)}
							<button
								type="button"
								aria-pressed={year === month.getFullYear()}
								style:--delay={`${Math.floor(index / 3) * 28}ms`}
								onclick={() => selectYear(year)}
							>
								{year}
							</button>
						{/each}
					{/key}
				</div>
			{:else}
				<div class="days">
					{#each ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as day (day)}<span>
							{day}
						</span>{/each}
				</div>
				<div class="days dates" style:--weeks={dates.length / 7}>
					{#key month}
						{#each dates as date, index (date.getTime())}
							<button
								type="button"
								style:--delay={`${Math.floor(index / 7) * 22}ms`}
								class:outside={date.getMonth() !== month.getMonth()}
								aria-label={fullDate.format(date)}
								aria-pressed={date.toDateString() === selected.toDateString()}
								onclick={() => choose(date)}
							>
								{date.getDate()}
							</button>
						{/each}
					{/key}
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.chevron {
		margin-left: auto;
	}
	.sample,
	.calendar,
	.value {
		border: 1px solid #dfe7e2;
		border-radius: 4px;
		background: white;
		box-shadow: 0 8px 24px -8px #020f0a26;
	}
	.sample {
		--gutter: clamp(12px, 3vw, 39px);
		position: relative;
		width: min(100%, 420px);
		padding: 32px var(--gutter);
	}
	.sample,
	.sample * {
		box-sizing: border-box;
	}
	button {
		font: inherit;
		color: inherit;
		background: none;
		border: 0;
		padding: 0;
		cursor: pointer;
	}
	.field {
		display: block;
		width: 100%;
		font-weight: 600;
		text-align: left;
	}
	.value {
		margin-top: 16px;
		padding: 0 12px;
		height: 38px;
		display: flex;
		gap: 10px;
		align-items: center;
		font-size: 14px;
		font-weight: 500;
		box-shadow: none;
	}
	.field[aria-expanded='true'] .value {
		border-color: #0c6e49;
		box-shadow: 0 0 0 3px #19b37824;
	}
	svg {
		width: 17px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linejoin: round;
		stroke-linecap: round;
	}
	i,
	.value svg {
		font-style: normal;
		color: #737373;
	}
	.calendar {
		margin-top: 8px;
		padding: 9px 4% 18px;
		font-weight: 500;
		font-size: 14px;
	}
	.calendar.floating {
		position: absolute;
		inset-inline: var(--gutter);
		z-index: 10;
	}
	.month {
		display: flex;
		align-items: center;
		font-size: 15px;
		font-weight: 600;
		padding-left: 6px;
	}
	.calendar .year-toggle {
		display: flex;
		width: auto;
		gap: 5px;
		padding: 0 6px;
		margin-left: -6px;
		white-space: nowrap;
		margin-right: auto;
	}
	.calendar .year-toggle[aria-expanded='true'] {
		color: #0c6e49;
		font-variant-numeric: tabular-nums;
	}
	.calendar button:focus-visible {
		outline: 2px solid #0c6e49;
		outline-offset: 2px;
	}
	.year-toggle[aria-expanded='true'] svg {
		transform: rotate(180deg);
	}
	.years {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
		margin-top: 8px;
		padding-top: 14px;
		border-top: 1px solid #dfe7e2;
		font-variant-numeric: tabular-nums;
	}
	.calendar .years button {
		width: 100%;
		height: 44px;
		border-radius: 6px;
	}
	.years button[aria-pressed='false']:not(:hover) {
		background: #f6f8f7;
		color: #263b32;
	}
	.years button[aria-pressed='true'] {
		font-weight: 600;
	}
	.years button[aria-pressed='false']:hover {
		color: #0c6e49;
		box-shadow: inset 0 0 0 1px #abd9c5;
	}
	.days {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		justify-items: center;
		align-items: center;
		row-gap: 6px;
	}
	.days span {
		font-size: 13px;
		color: #686868;
		line-height: 42px;
	}
	.calendar button {
		display: grid;
		place-items: center;
		border-radius: 4px;
		width: min(100%, 36px);
		height: 36px;
	}
	.calendar button:hover {
		background: #e9fbf3;
	}
	.calendar button[aria-pressed='true'] {
		background: #0c6e49;
		color: white;
	}
	.outside {
		color: #777;
	}
	.month strong {
		display: block;
		font-weight: inherit;
	}
	.dates {
		margin-top: 6px;
	}
	.floating {
		transform-origin: top center;
	}
	@media (prefers-reduced-motion: no-preference) {
		.animated .value {
			transition:
				border-color 200ms,
				box-shadow 260ms;
		}
		.animated .value > svg:first-child {
			transition:
				transform 320ms cubic-bezier(0.2, 0.9, 0.25, 1.4),
				color 200ms;
		}
		.animated .field[aria-expanded='true'] .value > svg:first-child {
			color: #0c6e49;
			transform: rotate(-8deg) scale(1.1);
		}
		.year-toggle svg,
		.animated .chevron {
			transition: transform 360ms cubic-bezier(0.2, 0.85, 0.3, 1.25);
		}
		.animated .field[aria-expanded='true'] .chevron {
			transform: rotate(180deg);
		}
		.animated .digits {
			animation: roll 340ms cubic-bezier(0.2, 0.75, 0.25, 1) backwards;
		}
		.animated .digits:nth-of-type(2) {
			animation-delay: 45ms;
		}
		.animated .digits:nth-of-type(3) {
			animation-delay: 90ms;
		}
		.floating .dates {
			height: calc(var(--weeks) * 42px - 6px);
			grid-auto-rows: 36px;
			transition: height 300ms cubic-bezier(0.2, 0.75, 0.25, 1);
		}
		.floating .days:not(.dates) {
			animation: arrive 300ms 55ms ease-out backwards;
		}
		.floating .years button,
		.floating .month strong,
		.floating .days button {
			animation: arrive 320ms cubic-bezier(0.18, 0.85, 0.25, 1)
				calc(var(--start, 0ms) + var(--delay, 0ms)) backwards;
		}
		.floating button {
			transition:
				background-color 160ms,
				scale 180ms,
				box-shadow 200ms;
		}
		.floating :is(.month, .days) button:hover {
			scale: 1.06;
		}
		.floating button:active {
			scale: 0.92;
		}
		.floating button[aria-pressed='true'] {
			box-shadow: 0 3px 9px #0c6e4933;
		}
	}
	@keyframes arrive {
		from {
			opacity: 0;
			transform: translate(var(--slide), 7px) scale(0.94);
		}
	}
	@keyframes roll {
		from {
			opacity: 0;
			transform: translateY(8px);
		}
		65% {
			transform: translateY(-1px);
			color: #0c6e49;
		}
	}
	@media (max-width: 480px) {
		.sample {
			--gutter: 10px;
			padding-block: 24px;
		}
	}
</style>
