<script lang="ts">
	import Texture from '#lib/components/Texture.svelte';
</script>

<footer aria-label="Tentang BRISNU">
	<Texture background="transparent" lineColor="rgb(7 59 50 / 0.22)" cellSize={84} paused />
	<div>
		<p>
			Starnine UI dibuat oleh <strong>BRISNU</strong>
			<span>Badan Riset dan Inovasi Strategis Nahdlatul Ulama</span>
		</p>
		<a href="https://bris.nu.id" target="_blank" rel="noopener" aria-label="BRISNU">
			<span class="letters" aria-hidden="true">
				{#each 'BRISNU' as letter, i (letter)}
					<span style:--i={i}>{letter}</span>
				{/each}
			</span>
			<span class="arrow" aria-hidden="true"><span>↗</span></span>
		</a>
	</div>
</footer>

<style>
	footer {
		position: relative;
		isolation: isolate;
		background: #e4f7ed;
		color: #073b32;
	}
	footer :global(.nu-texture) {
		mask-image: linear-gradient(to right, transparent 35%, black);
	}
	div {
		width: min(1312px, 100% - max(40px, 8.8889vw));
		margin: auto;
		padding-block: 9px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
	}
	p {
		font-size: clamp(14px, 2vw, 16px);
		letter-spacing: -0.035em;
		line-height: 1.25;
	}
	strong {
		color: #086643;
	}
	p span {
		margin-left: 10px;
		padding-left: 12px;
		border-left: 1px solid #08664355;
		font-size: 13px;
		letter-spacing: normal;
		text-wrap: balance;
		line-height: 1.35;
	}
	a {
		display: inline-flex;
		align-items: center;
		flex: none;
		gap: 6px;
		padding: 5px 10px;
		line-height: 22px;
		border-radius: var(--nu-radius-control, 4px);
		background: #086643;
		color: white;
		font-weight: 600;
		font-size: 14px;
	}
	.letters,
	.arrow {
		display: flex;
		overflow: hidden;
	}
	.arrow {
		font-size: 16px;
	}
	a:focus-visible {
		outline: 2px solid #073b32;
		outline-offset: 3px;
	}
	@media (prefers-reduced-motion: no-preference) {
		a {
			--ease: cubic-bezier(0.22, 1, 0.36, 1);
			position: relative;
			isolation: isolate;
			overflow: hidden;
			transition:
				transform 350ms var(--ease),
				box-shadow 350ms var(--ease);
		}
		a::before,
		a::after {
			content: '';
			position: absolute;
			inset: 0;
			z-index: -1;
		}
		a::before {
			background: #073b32;
			clip-path: circle(0% at 85% 50%);
			transition: clip-path 550ms var(--ease);
		}
		a::after {
			background: linear-gradient(115deg, transparent 30%, #b4ffdc40, transparent 70%);
			transform: translateX(-100%);
			transition: transform 420ms ease-in-out;
		}
		.letters span {
			text-shadow: 0 22px white;
			transition: transform 420ms var(--ease) calc(var(--i) * 28ms);
		}
		.arrow span {
			text-shadow: -22px 22px #a9ffcf;
			transition: transform 500ms var(--ease) 80ms;
		}
		a:is(:hover, :focus-visible) {
			transform: translateY(-1px);
			box-shadow: 0 4px 8px #073b3233;
		}
		a:is(:hover, :focus-visible)::before {
			clip-path: circle(130% at 85% 50%);
		}
		a:is(:hover, :focus-visible)::after {
			transform: translateX(100%);
			transition-duration: 650ms;
		}
		a:is(:hover, :focus-visible) .letters span {
			transform: translateY(-22px);
		}
		a:is(:hover, :focus-visible) .arrow span {
			transform: translate(22px, -22px);
		}
		a:active {
			transform: scale(0.96);
			transition-duration: 100ms;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		a:is(:hover, :focus-visible) {
			background: #073b32;
		}
	}
	@media (max-width: 740px) {
		p span {
			display: block;
			margin: 2px 0 0;
			padding: 0;
			border: 0;
			font-size: 12px;
		}
	}
</style>
