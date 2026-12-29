<script lang="ts">
	import Avatar from '#lib/components/Avatar.svelte';
	import Badge from '#lib/components/Badge.svelte';
	import Button from '#lib/components/Button.svelte';
	import Card from '#lib/components/Card.svelte';

	const id = $props.id();
	const days = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
	const incoming = [12, 18, 15, 22, 17, 19, 25];
	const open = [7, 5, 6, 3, 5, 4, 2];
	const metrics = [
		{ label: 'Aduan masuk', change: '+12%', color: '#2563ce', values: incoming },
		{
			label: 'Aduan selesai',
			change: '+20%',
			color: '#078359',
			values: incoming.map((n, i) => n - open[i])
		},
		{ label: 'Masih terbuka', change: '−4%', color: '#c2650b', values: open }
	];

	function chart(values: number[]) {
		const max = Math.max(...values);
		const min = Math.min(...values);
		const points = values.map((value, i) => ({
			x: 12 + i * 32,
			y: 54 - (44 * (value - min)) / (max - min || 1)
		}));
		let path = 'M12 ' + points[0].y;
		for (const [i, point] of points.entries()) {
			if (i === 0) continue;
			path += ` C${point.x - 18} ${points[i - 1].y} ${point.x - 14} ${point.y} ${point.x} ${point.y}`;
		}
		return { points, path };
	}

	let expanded = $state(false);
	let tasks = $state([
		{ label: 'Periksa akun pengguna', done: true },
		{ label: 'Pulihkan akses', done: true },
		{ label: 'Konfirmasi ke pengguna', done: false }
	]);
	const completed = $derived(tasks.filter((task) => task.done).length);
</script>

<div class="cards">
	<div class="metrics">
		{#each metrics as metric, index (metric.label)}
			{@const gradient = id + '-trend-' + index}
			{@const { points, path } = chart(metric.values)}
			<Card>
				<h3>{metric.label}</h3>
				<div class="metric">
					<strong>{metric.values.reduce((total, n) => total + n, 0)}</strong>
					<small><b>{metric.change}</b> dari minggu lalu</small>
				</div>
				<svg
					viewBox="0 0 216 68"
					style:color={metric.color}
					role="img"
					aria-label={metric.label +
						': ' +
						days.map((day, i) => day + ' ' + metric.values[i]).join(', ')}
				>
					<defs>
						<linearGradient id={gradient} x2="0" y2="1">
							<stop stop-color="currentColor" stop-opacity=".24" />
							<stop offset="1" stop-color="currentColor" stop-opacity="0" />
						</linearGradient>
					</defs>
					<path
						d="M12 12H204 M12 34H204 M12 56H204"
						stroke="var(--nu-line)"
						stroke-dasharray="3 4"
					/>
					<path d={path + ' V68 H12 Z'} fill={'url(#' + gradient + ')'} />
					<path
						d={path}
						fill="none"
						stroke="currentColor"
						stroke-width="2.4"
						stroke-linecap="round"
						vector-effect="non-scaling-stroke"
					/>
					{#each points as point, i (i)}
						<g transform={`translate(${point.x} ${point.y})`}>
							<rect x="-15" y={-point.y} width="30" height="68" fill="transparent" />
							<circle r="8" fill="currentColor" opacity={i === 6 ? 0.14 : 0} />
							<circle r={i === 6 ? 4 : 2.8} fill="currentColor" stroke="white" stroke-width="1.4" />
							<g class="value" transform={point.y < 30 ? 'translate(0 19)' : 'translate(0 -19)'}>
								<rect x="-12" y="-9" width="24" height="18" rx="4" fill="currentColor" />
								<text y="4" text-anchor="middle" font-size="12" font-weight="600" fill="white">
									{metric.values[i]}
								</text>
							</g>
						</g>
					{/each}
				</svg>
				<div class="days" aria-hidden="true">
					{#each days as day (day)}<span>{day}</span>{/each}
				</div>
			</Card>
		{/each}
	</div>

	<Card title="Aduan #1042">
		{#snippet actions()}<Badge tone="warning">Diproses</Badge>{/snippet}
		<h3>Akses Persuratan terkunci</h3>
		<p>Pengguna tidak bisa masuk setelah mengganti kata sandi.</p>
		{#if expanded}
			<p>Tim TI sudah memulihkan akses dan menunggu konfirmasi dari pengguna.</p>
		{/if}
		{#snippet footer()}
			<span class="reporter">
				<Avatar name="Dina Putri" tone="purple" size="sm" decorative />Dina Putri
			</span>
			<Button
				size="sm"
				variant="outline"
				aria-expanded={expanded}
				onclick={() => (expanded = !expanded)}
			>
				{expanded ? 'Tutup detail' : 'Lihat detail'}
			</Button>
		{/snippet}
	</Card>

	<Card title="Tindak lanjut">
		{#snippet actions()}
			<Badge tone={completed === tasks.length ? 'success' : 'info'}>
				{completed} dari {tasks.length}
			</Badge>
		{/snippet}
		<progress aria-label="Tugas selesai" value={completed} max={tasks.length}></progress>
		{#each tasks as task (task.label)}
			<label>
				<input type="checkbox" bind:checked={task.done} />
				{task.label}
			</label>
		{/each}
		{#snippet footer()}
			<span role="status">{tasks.length - completed} tugas tersisa</span>
			<Button
				size="sm"
				variant={completed === tasks.length ? 'outline' : 'primary'}
				onclick={() => {
					const done = completed !== tasks.length;
					for (const task of tasks) task.done = done;
				}}
			>
				{completed === tasks.length ? 'Hapus centang' : 'Selesaikan semua'}
			</Button>
		{/snippet}
	</Card>
</div>

<style>
	.cards {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr));
		gap: 16px;
		width: 100%;
		margin-top: 10px;
		font: 400 14px/1.5 var(--nu-font-sans);
	}
	.cards :global(.nu-card-header) {
		flex-wrap: wrap;
		gap: 8px;
	}
	.cards :global(.nu-card-title) {
		font: inherit;
		letter-spacing: normal;
		text-transform: none;
	}
	.metrics {
		grid-column: 1 / -1;
		display: flex;
		flex-wrap: wrap;
		gap: 16px;
	}
	.metrics :global(.nu-card) {
		flex: 1 1 202px;
	}
	.metrics :global(.nu-card-body) {
		padding: 18px;
	}
	.metric,
	.reporter,
	label {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.metric {
		justify-content: space-between;
		flex-wrap: wrap;
	}
	h3,
	strong {
		color: var(--nu-ink);
		font-weight: 600;
	}
	strong {
		display: block;
		font-size: 32px;
		letter-spacing: -0.04em;
	}
	small,
	p {
		color: var(--nu-ink-soft);
	}
	small {
		font-size: 12px;
	}
	b {
		color: #087650;
		font-weight: 600;
	}
	svg {
		display: block;
		width: 100%;
		margin-top: 6px;
	}
	.value {
		visibility: hidden;
		pointer-events: none;
	}
	g:hover > .value {
		visibility: visible;
	}
	g:hover > circle:first-of-type {
		opacity: 0.16;
	}
	.days {
		display: flex;
		justify-content: space-between;
		font-size: 11px;
		color: var(--nu-ink-soft);
	}
	.days span {
		width: 11.111%;
		text-align: center;
	}
	p {
		margin-top: 6px;
	}
	progress {
		display: block;
		width: 100%;
		height: 7px;
		margin-bottom: 14px;
		border: none;
		border-radius: 6px;
		overflow: hidden;
		background: var(--nu-line);
	}
	progress::-webkit-progress-bar {
		background: var(--nu-line);
	}
	progress::-webkit-progress-value {
		background: var(--nu-primary);
	}
	progress::-moz-progress-bar {
		background: var(--nu-primary);
	}
	label {
		min-height: 32px;
		cursor: pointer;
	}
	input {
		width: 16px;
		height: 16px;
		accent-color: var(--nu-primary);
	}
	label:has(:checked) {
		text-decoration: line-through;
		color: var(--nu-ink-soft);
	}
</style>
