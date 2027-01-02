<script lang="ts">
	import { resolve } from "$app/paths";
	import { prefersReducedMotion } from "svelte/motion";
	import { Logo } from "#lib";
	import HeroDemo from "./HeroDemo.svelte";
	import Texture from "#lib/components/Texture.svelte";
	import ComponentShowcase from "./ComponentShowcase.svelte";

	function backToTop() {
		document.getElementById("page-title")?.focus({ preventScroll: true });
		window.scrollTo({ top: 0, behavior: prefersReducedMotion.current ? "instant" : "smooth" });
	}

	const resources = [
		{ label: "Dokumentasi", image: "docs", href: resolve("/docs") },
		{
			label: "Komponen",
			image: "components",
			href: resolve("/docs/components"),
		},
		{
			label: "Date Picker",
			image: "date",
			href: resolve("/docs/components/[name]", { name: "date-picker" }),
		},
	];
</script>

<svelte:head>
	<title>Starnine UI — Sistem Desain untuk Layanan Digital NU</title>
</svelte:head>

<main>
	<div class="wrap">
		<section class="hero">
			<div class="hero-copy">
				<h1 id="page-title" tabindex="-1"><span>NU</span> <span>Design</span> <span>System</span></h1>
				<p>
					Bangun situs web dan aplikasi Nahdlatul Ulama dengan
					komponen Starnine UI, dari desain hingga kode.
				</p>
				<div class="actions">
					<a class="start" href={resolve("/docs")}>
						Mulai sekarang
						<svg
							width="20"
							height="20"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="1.8"
							stroke-linecap="round"
							stroke-linejoin="round"
							aria-hidden="true"
						>
							<path d="M3 12H21M14 5L21 12L14 19" />
						</svg>
					</a>
					<a href={resolve("/docs/components")}>Lihat komponen</a>
				</div>
			</div>
			<div class="illustration">
				<div class="design-background"><Texture /></div>
				<picture>
					<source
						media="(prefers-reduced-motion: reduce)"
						srcset="/landing/design-code.svg#still"
					/>
					<img
						src="/landing/design-code.svg"
						width="656"
						height="544"
						fetchpriority="high"
						alt="Proses desain tampilan mobile Starnine UI dan penulisan kode React"
					/>
				</picture>
				<HeroDemo />
			</div>
		</section>
		<section data-reveal>
			<h2>Satu desain,<br />beragam layar.</h2>
			<div class="gallery" data-reveal>
				<img
					src="/landing/desktop.webp"
					width="757"
					height="447"
					alt="Dokumentasi Starnine UI di desktop"
				/>
				<img
					src="/landing/report.webp"
					width="527"
					height="447"
					alt="Grafik laporan dan status aduan"
				/>
				<img
					src="/landing/mobile.webp"
					width="348"
					height="447"
					alt="Formulir aduan di ponsel"
				/>
				<img
					src="/landing/calendar.webp"
					width="936"
					height="447"
					alt="Dokumentasi Date Picker"
				/>
			</div>
		</section>
		<section id="date-picker" data-reveal>
			<h2>Dari komponen sederhana<br />ke formulir lengkap.</h2>
			<ComponentShowcase />
		</section>
		<section data-reveal>
			<h2>Identitas yang konsisten<br />di setiap layanan.</h2>
			<div class="brand" data-reveal>
				<div>
					<p>
						Warna, tipografi, dan jarak yang sama membuat layanan NU
						mudah dikenali di web, iOS, dan Android.
					</p>
					<img
						src="/landing/type.svg"
						width="492"
						height="389"
						alt="Tipografi Sora SemiBold"
					/>
				</div>
				<img
					src="/landing/palette.svg"
					width="788"
					height="546"
					alt="Palet warna Starnine UI"
				/>
				<img
					src="/landing/grid.svg"
					width="1312"
					height="394"
					alt="Grid 12 kolom dengan jarak 20 piksel dan margin 84 piksel"
				/>
			</div>
		</section>
		<section data-reveal>
			<h2>Mulai membangun<br />dengan Starnine UI.</h2>
			<div class="resources" data-reveal>
				{#each resources as resource (resource.label)}
					<a href={resource.href}>
						<img
							src="/landing/{resource.image}.svg"
							width="418"
							height="282"
							alt=""
						/>{resource.label}<span aria-hidden="true">→</span>
					</a>
				{/each}
			</div>
		</section>
	</div>
</main>
<footer>
	<div class="wrap" data-reveal>
		<div class="links">
			<a href={resolve("/")}><Logo color="white" size={44} /></a>
			<a href={resolve("/docs")}>Dokumentasi</a>
			<a href={resolve("/brand")}>Brand kit</a>
			<a href="https://github.com/brisnu-id/starnine-ui">GitHub ↗</a>
		</div>
		<p class="footer-description">Sistem desain untuk layanan digital Nahdlatul Ulama.</p>
		<div class="bottom">
			<span>© 2026 Starnine UI</span>
			<p class="credit">
				Dikembangkan oleh
				<a href="https://bris.nu.id" target="_blank" rel="noopener">
					Badan Riset &amp; Inovasi Strategis NU (BRISNU)
				</a>
			</p>
			<button type="button" class="back-to-top" onclick={backToTop}>Kembali ke atas ↑</button>
		</div>
	</div>
</footer>

<style>
	.wrap {
		width: min(1312px, 100% - max(40px, 8.8889vw));
		margin: auto;
	}
	main {
		--card-gap: clamp(10px, 1.2vw, 16px);
		color: #111412;
		background: white;
		padding-bottom: 107px;
		overflow: hidden;
	}
	main .wrap {
		position: relative;
		isolation: isolate;
	}
	main .wrap::before {
		content: "";
		position: absolute;
		inset: 0 -64px -106px;
		z-index: -1;
		background:
			url("/landing/motif.svg") -265px 46px,
			url("/landing/motif.svg") 345px 1086px,
			url("/landing/motif.svg") -265px 2126px,
			url("/landing/motif.svg") 345px 3166px,
			url("/landing/motif.svg") -265px 4206px;
		background-repeat: no-repeat;
	}
	.hero {
		display: grid;
		grid-template-columns: 1fr 1fr;
		align-items: center;
		margin-inline: -64px;
		padding: min(4.583vw, 66px) 64px;
		background: white;
	}
	@media (min-width: 961px) {
		.hero-copy {
			padding-bottom: min(3.61vw, 52px);
		}
		.actions a {
			min-width: 178px;
		}
		.actions .start {
			width: 196px;
			padding-inline: 18px;
		}
	}
	.illustration {
		position: relative;
		isolation: isolate;
	}
	.design-background {
		position: absolute;
		z-index: -1;
		inset: 0 auto auto 0;
		width: calc(324 / 656 * 100%);
		height: calc(336 / 544 * 100%);
		border-radius: 1.235% / 1.19%;
	}
	.design-background :global(canvas) {
		opacity: 0.85;
	}
	.hero img {
		width: 100%;
		height: auto;
	}
	h1 {
		color: #000;
		font-family: var(--nu-font-heading);
		text-transform: capitalize;
		font-size: min(6.11vw, 88px);
		line-height: 1.14;
		font-weight: 700;
		letter-spacing: -0.04em;
		margin-left: -0.022em;
	}
	h1 span {
		display: block;
	}
	h1 span:first-child {
		color: var(--nu-primary);
	}
	@media (prefers-reduced-motion: no-preference) {
		.hero {
			--hero-ease: cubic-bezier(0.16, 1, 0.3, 1);
		}
		h1 span {
			transform-origin: left bottom;
			animation: title-rise 950ms var(--hero-ease) backwards;
		}
		h1 span:nth-child(2) {
			animation-delay: 150ms;
		}
		h1 span:nth-child(3) {
			animation-delay: 300ms;
		}
		.illustration {
			animation: assemble 1100ms var(--hero-ease) 120ms backwards;
		}
		.hero p,
		.actions a {
			animation: hero-enter 750ms var(--hero-ease) 340ms backwards;
		}
		.actions a {
			animation-delay: 460ms;
		}
		.actions a:last-child {
			animation-delay: 550ms;
		}
		main :global([data-reveal] > :not([data-reveal])),
		footer :global([data-reveal] > :not([data-reveal])) {
			--reveal-delay: 160ms;
			--reveal-stagger: 110ms;
			animation-duration: 850ms;
			animation-timing-function: cubic-bezier(0.25, 0.55, 0.25, 1);
		}
		/* Keep the click target still when focus cancels the entrance animation. */
		footer [data-reveal] > .bottom {
			animation-name: footer-fade;
		}
		@keyframes footer-fade {
			from {
				opacity: 0;
			}
		}
		.actions:focus-within a,
		main :global([data-reveal] > :focus-within),
		footer :global([data-reveal] > :focus-within) {
			opacity: 1;
			animation: none;
		}
	}
	@keyframes title-rise {
		from {
			opacity: 0;
			clip-path: inset(0 0 100% 0);
			transform: translateY(85%) rotate(4deg);
		}
		to {
			clip-path: inset(-15%);
			transform: translateY(0) rotate(0);
		}
	}
	@keyframes assemble {
		from {
			opacity: 0;
			transform: perspective(1100px) translateY(48px) rotateY(-14deg)
				rotateX(8deg) scale(0.88);
		}
		to {
			transform: perspective(1100px) translateY(0) rotateY(0) rotateX(0)
				scale(1);
		}
	}
	@keyframes hero-enter {
		from {
			opacity: 0;
			transform: translateY(32px);
		}
	}
	.hero p {
		font-size: clamp(16px, 1.597vw, 23px);
		line-height: 1.5;
		letter-spacing: normal;
		color: #454b4f;
		max-width: min(27em, 93%);
		margin: min(2.5vw, 36px) 0 min(2.92vw, 42px);
	}
	.actions {
		display: flex;
		gap: 14px;
	}
	.actions a {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 16px;
		height: 54px;
		padding: 0 clamp(12px, 1.8vw, 26px);
		border-radius: var(--nu-radius-control, 4px);
		border: 1px solid #11141240;
		font-weight: 500;
		letter-spacing: -0.02em;
	}
	.actions a:hover {
		background: #e9fbf3;
	}
	.actions .start {
		background: #111412;
		color: white;
	}
	.actions .start:hover {
		background: #0c6e49;
	}
	@media (max-width: 960px) {
		.actions {
			gap: 10px;
			font-size: 14px;
		}
		.actions a {
			height: 48px;
			gap: 6px;
			padding: 0 10px;
		}
	}
	h2 {
		font-size: clamp(29px, 3.61111vw, 52px);
		line-height: 1.076923;
		letter-spacing: -0.051923em;
		margin-bottom: min(4.58333vw, 66px);
	}
	section:nth-child(n + 2) {
		margin-top: min(9.236vw, 133px);
	}
	section:nth-child(4) {
		margin-top: min(8.8889vw, 128px);
	}
	section:nth-child(5) {
		margin-top: min(8.4722vw, 122px);
	}
	.gallery {
		display: grid;
		grid-template-columns: 351fr 397fr 532fr;
		gap: var(--card-gap);
	}
	.gallery img,
	.brand img,
	.resources img {
		border-radius: var(--nu-radius-card);
		outline: 1px solid var(--nu-line);
		outline-offset: -1px;
	}
	.gallery img:first-child,
	.gallery img:last-child {
		grid-column: span 2;
	}
	img {
		width: 100%;
		height: auto;
	}
	.brand {
		display: grid;
		grid-template-columns: 492fr 788fr;
		gap: var(--card-gap);
	}
	.brand div {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		padding-top: 4px;
	}
	.brand p {
		max-width: 479px;
		font-size: min(1.59722vw, 23px);
		line-height: 1.47826;
		letter-spacing: -0.2px;
		color: #525252;
	}
	.brand > img:last-child {
		grid-column: 1/-1;
	}
	.resources {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--card-gap);
		font-size: 23px;
		font-weight: 500;
		letter-spacing: -0.018em;
		line-height: 30px;
	}
	.resources img {
		margin-bottom: 16px;
	}
	.resources span {
		float: right;
		font-size: 30px;
	}
	.resources a:hover {
		color: #0c6e49;
	}
	footer {
		background: #111412;
		color: white;
		padding: 56px 0 41px;
		font-weight: 500;
		letter-spacing: -0.018em;
	}
	.links {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 17px;
		padding-right: 4.26%;
	}
	.links a:first-child {
		display: flex;
		margin-right: 46%;
	}
	.links :global(.nu-logo) {
		font-size: 27px;
		letter-spacing: -0.055em;
		gap: 13px;
	}
	footer a:hover,
	.back-to-top:hover {
		color: #b4f0cb;
	}
	.footer-description {
		font-size: 18px;
		line-height: 28px;
		color: #dedfde;
		margin: 25px 0 58px;
		font-weight: 400;
		letter-spacing: -0.2px;
	}
	.bottom {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 2fr minmax(0, 1fr);
		align-items: center;
		gap: 16px;
		border-top: 1px solid #404340;
		padding-top: 32px;
		font-size: 15px;
		line-height: 20px;
	}
	.credit {
		text-align: center;
		text-wrap: balance;
		font-weight: 400;
	}
	.credit a {
		font-weight: 600;
	}
	.back-to-top {
		justify-self: end;
		cursor: pointer;
		transition: color 180ms ease;
	}
	@media (max-width: 1100px) {
		.links a:first-child {
			margin-right: auto;
		}
		.links {
			gap: 30px;
			padding: 0;
		}
		.resources {
			font-size: 19px;
		}
	}
	@media (max-width: 760px) {
		main {
			padding-bottom: 70px;
		}
		.hero {
			grid-template-columns: 1fr;
			gap: 36px;
			padding-block: 44px;
		}
		h1 {
			font-size: min(15.5vw, 108px);
		}
		.hero p {
			margin: 18px 0 26px;
			max-width: 32em;
		}
		.actions {
			flex-wrap: wrap;
			font-size: clamp(13px, 3.75vw, 16px);
		}
		.actions a {
			padding-inline: clamp(6px, 3vw, 20px);
		}
		h2 {
			font-size: clamp(26px, 6.6vw, 40px);
			margin-bottom: 32px;
		}
		section:nth-child(n + 2) {
			margin-top: 72px;
		}
		.gallery {
			grid-template-columns: 348fr 527fr;
			gap: 8px;
		}
		.gallery img:nth-child(2) {
			grid-area: 2/2;
			height: 100%;
			object-fit: cover;
		}
		.brand,
		.resources {
			grid-template-columns: 1fr;
		}
		.brand p {
			font-size: 18px;
			margin-bottom: 24px;
		}
		.brand div {
			padding: 0;
		}
		.resources {
			gap: 20px;
		}
		.resources img {
			margin-bottom: 12px;
		}
		.links {
			flex-wrap: wrap;
			gap: 20px;
			font-size: 15px;
		}
		.links a:first-child {
			width: 100%;
		}
		.footer-description {
			font-size: 16px;
			margin-bottom: 36px;
		}
		.bottom {
			grid-template-columns: 1fr;
			justify-items: center;
			font-size: 13px;
		}
		.back-to-top {
			justify-self: center;
		}
	}
</style>
