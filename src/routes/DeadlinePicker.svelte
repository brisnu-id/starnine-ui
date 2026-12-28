<script lang="ts">
	import ShapeGrid from '#lib/effects/ShapeGrid.svelte';

	const monthFormat = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' });
	const fullDate = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long' });
	let selected = $state(new Date(2026, 11, 18));
	let month = $state(new Date(2026, 11, 1));
	let open = $state(true);
	let trigger: HTMLButtonElement;
	function shift(n: number) {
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
	function close() {
		open = false;
		trigger.focus();
	}
	function choose(date: Date) {
		selected = date;
		month = new Date(date.getFullYear(), date.getMonth(), 1);
		close();
	}
</script>

<div class="stage">
	<div class="pointer-events-none absolute inset-0" aria-hidden="true">
		<ShapeGrid
			shape="star"
			direction="random"
			lineColor="rgb(7 59 50 / 0.14)"
			hoverColor="#19b378"
			fillOpacity={0.14}
			cellSize={108}
			speed={0.15}
			lineWidth={0.75}
			trail={1.9}
			glow={0}
			fade={0.1}
			intro={false}
		/>
	</div>
	<div
		class="sample"
		{@attach (element: HTMLDivElement) => {
			function escape(event: KeyboardEvent) {
				if (event.key === 'Escape' && open) close();
			}
			element.addEventListener('keydown', escape);
			return () => element.removeEventListener('keydown', escape);
		}}
	>
		<button
			class="field"
			{@attach (node: HTMLButtonElement) => {
				trigger = node;
			}}
			aria-expanded={open}
			onclick={() => (open = !open)}
		>
			<span>Tenggat tugas</span>
			<span class="value">
				<svg viewBox="0 0 24 24"><path d="M4 5h16v16H4ZM8 3v4M16 3v4M4 10h16" /></svg>
				{String(selected.getDate()).padStart(2, '0')} <i>/</i>
				{String(selected.getMonth() + 1).padStart(2, '0')} <i>/</i>
				{selected.getFullYear()}
				<svg class="ml-auto" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6" /></svg>
			</span>
		</button>
		{#if open}
			<div class="calendar" role="group" aria-label="Kalender">
				<div class="month">
					<span aria-live="polite">{monthFormat.format(month)}</span>
					<button aria-label="Bulan sebelumnya" onclick={() => shift(-1)}>
						<svg viewBox="0 0 24 24"><path d="m15 6-6 6 6 6" /></svg>
					</button>
					<button aria-label="Bulan berikutnya" onclick={() => shift(1)}>
						<svg viewBox="0 0 24 24"><path d="m9 6 6 6-6 6" /></svg>
					</button>
				</div>
				<div class="days">
					{#each ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as day (day)}<span>
							{day}
						</span>{/each}
					{#each dates as date (date.getTime())}
						<button
							class:outside={date.getMonth() !== month.getMonth()}
							aria-label={fullDate.format(date)}
							aria-pressed={date.getTime() === selected.getTime()}
							onclick={() => choose(date)}
						>
							{date.getDate()}
						</button>
					{/each}
				</div>
			</div>
		{/if}
	</div>
</div>

<style>
	.stage {
		display: grid;
		place-items: center;
		background-color: #eff7f3;
		position: relative;
		overflow: hidden;
		padding: 42px 12px;
		min-width: 0;
		border-radius: 4px;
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
		position: relative;
		width: min(100%, 420px);
		min-height: 472px;
		padding: 32px clamp(12px, 3vw, 39px);
	}
	.field {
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
	.month {
		display: flex;
		align-items: center;
		font-size: 15px;
		font-weight: 600;
		padding-left: 6px;
	}
	.month span {
		margin-right: auto;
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
	@media (max-width: 480px) {
		.stage {
			padding: 24px 8px;
		}
		.sample {
			padding: 24px 10px;
			min-height: 460px;
		}
	}
</style>
