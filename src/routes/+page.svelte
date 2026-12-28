<script lang="ts">
	import { resolve } from '$app/paths';
	import { Logo } from '#lib';
	import ProductGallery from './ProductGallery.svelte';
	import DeadlinePicker from './DeadlinePicker.svelte';
	const github = 'https://github.com/pradityaaldi/nuix';
</script>

<svelte:head><title>Star 9 UI — Sistem Desain Web dan Mobile</title></svelte:head>
<main>
	<section class="hero">
		{#each ['left', 'right'] as side (side)}
			<div class="orbits {side}" aria-hidden="true">
				{#each [155, 224, 293, 362, 431, 500] as radius, index (radius)}
					<div class="orbit-line" style:width={radius * 2 + 'px'} style:--index={index}></div>
				{/each}
				<span class="star large"><Logo size={38} wordmark={false} color="white" /></span>
				<span class="star small"><Logo size={20} wordmark={false} color="white" /></span>
				<span class="star medium"><Logo size={24} wordmark={false} color="white" /></span>
				<span class="spark"></span>
			</div>
		{/each}
		<div class="nu-container relative">
			<p class="label">SISTEM DESAIN &nbsp; / &nbsp; WEB + MOBILE</p>
			<h1>Bangun Produk Digital <span>Dengan Star 9 UI.</span></h1>
			<p class="intro">Rangkai komponen siap pakai untuk aplikasi web, iOS, dan Android.</p>
			<div class="actions">
				<a href={resolve('/docs')}>Mulai sekarang <span>→</span></a>
				<a href={resolve('/docs/components')}>Lihat komponen <span>→</span></a>
			</div>
		</div>
	</section>
	<div class="nu-container">
		<div class="deck"><ProductGallery /></div>
		<section id="date-picker" class="demo">
			<div class="copy">
				<h2>Atur Tenggat Tugas.</h2>
				<p class="description">
					Gunakan Date Picker untuk menentukan tenggat tugas, jadwal rapat, atau tanggal rilis. Klik
					kolom tanggal untuk mencoba kalender.
				</p>
				<details>
					<summary>Buka panduan Date Picker &nbsp; →</summary>
					<p>
						Klik panah untuk berpindah bulan, lalu pilih tanggal. Gunakan Tab untuk berpindah
						tombol, Enter untuk memilih, atau Esc untuk menutup kalender.
						<a
							class="mt-3 block underline underline-offset-4"
							href={resolve('/docs/components/[name]', { name: 'date-picker' })}
						>
							Lihat dokumentasi Date Picker →
						</a>
					</p>
				</details>
				<div class="other">
					<p class="label">KOMPONEN LAIN</p>
					<div class="flex flex-wrap justify-between gap-5">
						{#each ['button', 'dialog', 'field', 'combobox'] as name (name)}
							<a class="capitalize" href={resolve('/docs/components/[name]', { name })}>{name}</a>
						{/each}
					</div>
				</div>
			</div>
			<DeadlinePicker />
		</section>
		<section class="brand">
			<div class="flex flex-wrap items-baseline justify-between gap-3">
				<h2>Identitas Visual Star 9 UI</h2>
				<a class="more" href={resolve('/brand')}>Buka brand kit ↗</a>
			</div>
			<div class="tiles">
				<a href="{resolve('/brand')}#logo">
					<div class="logo"><Logo wordmark={false} size={112} color="white" /></div>
					Logo<span>↗</span>
				</a>
				<a href="{resolve('/brand')}#tipografi">
					<div class="type"><strong>Aa</strong>Sora &nbsp; / &nbsp; Geist</div>
					Tipografi<span>↗</span>
				</a>
				<a href="{resolve('/brand')}#warna">
					<div class="palette">
						{#each ['#ddf8e8', '#a1eac5', '#5fdaa0', '#19b378', '#0c6e49', '#073b32'] as color (color)}<i
								style:background={color}
							></i>{/each}
					</div>
					Warna<span>↗</span>
				</a>
			</div>
		</section>
	</div>
</main>
<footer>
	<div class="nu-container">
		<div class="links">
			<a href={resolve('/')}><Logo color="white" size={45} /></a>
			<a href={resolve('/docs')}>Dokumentasi</a>
			<a href={resolve('/docs/components')}>Komponen</a><a href={github}>GitHub ↗</a>
		</div>
		<p>Sistem desain untuk membangun produk digital lintas platform.</p>
		<div class="flex justify-between text-[15px]">
			<span>© 2026 Star 9 UI</span><a href="#top">Kembali ke atas ↑</a>
		</div>
	</div>
</footer>

<style>
	main,
	footer {
		--pine: #073b32;
		--lime: #baf79f;
		--link: #0c6e49;
		letter-spacing: -0.018em;
	}
	.hero,
	footer,
	.logo {
		background: var(--pine);
		color: white;
	}
	.hero {
		position: relative;
		overflow: hidden;
		text-align: center;
		padding: 65px 0 359px;
	}
	.orbits {
		position: absolute;
		top: 389px;
		left: calc(50% - 750px);
		pointer-events: none;
		--phase: 0s;
	}
	.right {
		left: calc(50% + 750px);
		transform: rotate(180deg);
		--phase: -5s;
	}
	.orbit-line {
		position: absolute;
		transform: translate(-50%, -50%);
		aspect-ratio: 1;
		border: 1px solid #27644f;
		border-radius: 50%;
		opacity: 0.55;
	}
	.star,
	.spark {
		position: absolute;
		display: grid;
		place-items: center;
		opacity: 0.55;
		/* Rotate about the common center, then move out to the matching ring. */
		transform: rotate(var(--angle)) translateX(var(--radius)) translate(-50%, -50%);
		transform-origin: 0 0;
	}
	.large {
		--radius: 224px;
		--angle: -52deg;
		--arc: 12deg;
		--period: 11s;
	}
	.small {
		--radius: 293px;
		--angle: 8deg;
		--arc: -16deg;
		--period: 14s;
	}
	.medium {
		--radius: 155px;
		--angle: 48deg;
		--arc: 18deg;
		--period: 9s;
	}
	.spark {
		--radius: 431px;
		--angle: -47deg;
		--arc: 12deg;
		--period: 12s;
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--lime);
		box-shadow: 0 0 12px #baf79f99;
	}
	@media (prefers-reduced-motion: no-preference) {
		.orbit-line {
			animation: ripple 9s ease-in-out infinite;
			animation-delay: calc(var(--phase) - 9s + var(--index) * 0.85s);
		}
		.star,
		.spark {
			animation: orbit var(--period) ease-in-out calc(var(--phase) - 4s) infinite alternate;
		}
		.small,
		.spark {
			animation-direction: alternate-reverse;
		}
	}
	@keyframes ripple {
		0%,
		100% {
			opacity: 0.18;
		}
		42% {
			opacity: 0.67;
		}
	}
	@keyframes orbit {
		from {
			transform: rotate(calc(var(--angle) - var(--arc))) translateX(var(--radius))
				translate(-50%, -50%);
		}
		to {
			transform: rotate(calc(var(--angle) + var(--arc))) translateX(var(--radius))
				translate(-50%, -50%);
		}
	}
	.label {
		font: 500 13px/20px var(--nu-font-mono);
		letter-spacing: 1px;
		color: var(--link);
	}
	.hero .label {
		color: var(--lime);
		font-size: 14px;
		letter-spacing: 1.5px;
	}
	h1,
	h2,
	.type strong {
		font: 600 clamp(46px, 5.28vw, 76px)/1.12 var(--nu-font-heading);
		letter-spacing: -0.063em;
	}
	h1 {
		margin: 30px auto 34px;
	}
	h1 span {
		display: block;
		color: var(--lime);
	}
	.intro {
		font-size: 21px;
		color: #d7eae1;
		line-height: 26px;
	}
	.actions {
		display: flex;
		justify-content: center;
		gap: 14px;
		margin-top: 46px;
	}
	.actions a {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 0 20px;
		min-width: 210px;
		height: 50px;
		border: 1px solid #74998c;
		border-radius: 4px;
		font-weight: 500;
	}
	.actions span {
		font-size: 22px;
	}
	.actions a:first-child {
		background: var(--lime);
		color: var(--pine);
		border-color: transparent;
	}
	.actions a:hover {
		background: white;
		color: var(--pine);
	}
	.deck {
		margin-top: -214px;
	}
	.demo {
		margin: 98px auto;
		display: grid;
		grid-template-columns: 38% 54.5%;
		justify-content: space-between;
		align-items: center;
	}
	h2 {
		font-size: clamp(30px, 3vw, 43px);
		letter-spacing: -0.058em;
		line-height: 1.26;
	}
	.description {
		color: #525252;
		font-size: 20px;
		line-height: 1.55;
		margin-top: 24px;
	}
	summary,
	.more {
		color: var(--link);
		font-weight: 600;
		font-size: 17px;
	}
	summary {
		list-style: none;
		cursor: pointer;
		margin: 35px 0 0;
	}
	details p {
		margin-top: 14px;
	}
	.other,
	.brand {
		border-top: 1px solid #dfe7e2;
	}
	.other {
		margin-top: 60px;
		padding-top: 27px;
		font-size: 17px;
		font-weight: 500;
	}
	.other .label {
		color: #686868;
		margin-bottom: 20px;
	}
	.brand {
		padding: 58px 0 100px;
	}
	.tiles {
		margin-top: 47px;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 24px;
		font-size: 18px;
		font-weight: 600;
	}
	.tiles a > div {
		display: flex;
		align-items: center;
		justify-content: center;
		aspect-ratio: 400/211;
		border-radius: 4px;
		margin-bottom: 19px;
	}
	.tiles span {
		float: right;
		font-size: 20px;
	}
	.palette {
		background: #f5f8f6;
		gap: 1%;
	}
	.palette i {
		width: 13.25%;
		height: 54%;
		border-radius: 4px;
	}
	.type {
		flex-direction: column;
		color: var(--pine);
		background: #ddf8e8;
		font: 500 15px var(--nu-font-mono);
		gap: 10px;
	}
	.type strong {
		font-size: min(7.5vw, 107px);
	}
	footer {
		padding: 51px 0 39px;
	}
	.links {
		display: flex;
		align-items: center;
		gap: 70px;
		font-weight: 500;
	}
	.links :global(.nu-logo) {
		font-size: 25px;
		letter-spacing: -0.055em;
	}
	.links a:first-child {
		margin-right: auto;
		display: flex;
	}
	.links a:last-child {
		margin-left: 80px;
	}
	footer p {
		margin: 19px 0 29px;
		border-bottom: 1px solid #396157;
		padding-bottom: 38px;
		color: #d0e7db;
	}
	footer a:hover,
	.other a:hover,
	summary:hover,
	.brand a:hover {
		text-decoration: underline;
		text-underline-offset: 4px;
	}
	@media (max-width: 960px) {
		.demo {
			grid-template-columns: 44% 52%;
		}
		.links {
			gap: 30px;
		}
		.links a:last-child {
			margin: 0;
		}
		.orbits {
			left: -352px;
			top: 220px;
		}
		.small {
			--radius: 362px;
			--angle: 0deg;
			--arc: 10deg;
			opacity: 0.34;
		}
		.spark {
			--angle: -31deg;
			--arc: 4deg;
		}
		.right {
			left: auto;
			right: -352px;
		}
		.description {
			font-size: 17px;
		}
	}
	@media (max-width: 760px) {
		.hero {
			padding: 54px 0 calc(17vw + 94px);
		}
		.hero .label {
			font-size: 11px;
		}
		h1 {
			font-size: clamp(26px, 8.25vw, 52px);
			margin: 24px auto;
		}
		.intro {
			font-size: 16px;
			line-height: 1.55;
			max-width: 410px;
			margin: auto;
		}
		.actions {
			margin-top: 28px;
			gap: 8px;
		}
		.actions a {
			min-width: 0;
			gap: 10px;
			padding: 0 12px;
			height: 46px;
			font-size: 14px;
		}
		.deck {
			margin-top: -17vw;
		}
		.demo {
			display: flex;
			flex-direction: column;
			align-items: stretch;
			gap: 34px;
			margin: 72px 0 60px;
		}
		.description,
		summary,
		.other {
			margin-top: 20px;
		}
		.other {
			padding-top: 18px;
			font-size: 15px;
		}
		.brand {
			padding: 40px 0 60px;
		}
		.tiles {
			grid-template-columns: 1fr;
			margin: 28px auto 0;
			max-width: 430px;
		}
		.tiles a > div {
			margin-bottom: 10px;
		}
		.type strong {
			font-size: 84px;
		}
		.links {
			flex-wrap: wrap;
			gap: 18px;
			font-size: 14px;
		}
		.links a:first-child {
			width: 100%;
		}
		footer {
			padding: 35px 0;
		}
	}
	@media (max-width: 370px) {
		.actions a {
			padding: 0 8px;
			gap: 4px;
		}
		.actions span {
			font-size: 16px;
		}
	}
</style>
