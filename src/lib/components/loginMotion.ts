// Each half of the ring has radius 21.5 in the logo's 52-unit viewBox.
const half = Math.PI * 21.5;
const morph = 500;
const turn = 900;
const ease = 'cubic-bezier(0.36, 0.22, 0.42, 1)';

function arc(length: number, track = half * 1.5) {
	return {
		strokeDasharray: `${length}px 108px`,
		strokeDashoffset: `${(length - track) / 2}px`
	};
}

export function loginMotion(icon: SVGSVGElement) {
	const button = icon.parentElement!;
	const paths = Array.from(icon.querySelectorAll('path'));
	const reduced = matchMedia('(prefers-reduced-motion: reduce)');
	const animations: Animation[] = [];

	function stop() {
		for (const animation of animations) animation.cancel();
		animations.length = 0;
	}

	function update() {
		if (reduced.matches) return stop();
		const busy = button.getAttribute('aria-busy') === 'true';
		if (!busy && !animations.length) return;

		// Sample before cancelling so a short request or a re-click never resets the icon.
		const transform = getComputedStyle(icon).transform;
		const { a, b } = new DOMMatrixReadOnly(transform === 'none' ? undefined : transform);
		const angle = (Math.atan2(b, a) * 180) / Math.PI;
		const moving = animations.some((animation) => animation.playState !== 'finished');
		const current = paths.map((path) => {
			if (!moving) return arc(half, half);
			const { strokeDasharray, strokeDashoffset } = getComputedStyle(path);
			return { strokeDasharray, strokeDashoffset };
		});
		stop();

		// A short request can settle back to upright without an extra full turn.
		// Match the incoming angular velocity at the start of the easing curve.
		const remaining = angle > 60 ? 360 - angle : -angle;
		const duration = Math.min(morph, Math.abs(remaining) * 4);
		const slope = remaining ? (duration * 360) / (remaining * turn) : 0;
		animations.push(
			icon.animate(
				[
					{ transform: `rotate(${angle}deg)` },
					{ transform: `rotate(${angle + (busy ? 360 : remaining)}deg)` }
				],
				busy
					? { duration: turn, iterations: Infinity }
					: { duration, easing: `cubic-bezier(0.3, ${0.3 * slope}, 0.55, 1)` }
			)
		);

		// Green covers 30–70% of the ring. Purple extends underneath both joins.
		const long = arc(half * 1.4);
		const short = arc(half * 0.6);
		paths.forEach((path, i) => {
			const start = i === 0 ? arc(half * 1.4 + 6) : short;
			const end = i === 0 ? arc(half * 0.6 + 6) : long;
			animations.push(
				path.animate([current[i], busy ? start : arc(half, half)], {
					duration: morph,
					easing: ease
				})
			);
			if (busy) {
				animations.push(
					path.animate([start, end], {
						delay: morph,
						duration: 620,
						direction: 'alternate',
						iterations: Infinity,
						easing: 'ease-in-out'
					})
				);
			}
		});
	}

	const observer = new MutationObserver(update);
	observer.observe(button, { attributes: true, attributeFilter: ['aria-busy'] });
	reduced.addEventListener('change', update);
	update();
	return () => {
		observer.disconnect();
		reduced.removeEventListener('change', update);
		stop();
	};
}
