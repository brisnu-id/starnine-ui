// Measure both layouts in one frame. Keep the real links inert throughout their exit.
export function toggleBreadcrumbs(list: HTMLOListElement, update: () => void) {
	const current = list.lastElementChild as HTMLElement;
	const middle = Array.from(list.children).slice(2, -1) as HTMLElement[];
	const nodes = [list, current, ...middle];
	const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const before = nodes.map((node) => node.getBoundingClientRect());
	const currentOpacity = getComputedStyle(current).opacity;
	const opacity = middle.map((node) => getComputedStyle(node).opacity);
	// On a second click, continue from the on-screen positions, not the previous targets.
	for (const node of nodes) {
		for (const animation of node.getAnimations()) {
			if (animation.id === 'nu-breadcrumb') animation.cancel();
		}
	}
	update();
	if (reduced || !middle.length) return;

	const opening = !middle[0].inert;
	const after = nodes.map((node) => node.getBoundingClientRect());
	const stagger = Math.min(38, 120 / Math.max(1, middle.length - 1));
	const spread = stagger * (middle.length - 1);
	const duration = opening ? 420 + spread : 310 + spread;
	const glide = 'cubic-bezier(.22,.85,.28,1)';
	function play(node: HTMLElement, frames: Keyframe[], ms: number, delay = 0, easing = glide) {
		node.animate(frames, { id: 'nu-breadcrumb', duration: ms, delay, easing, fill: 'backwards' });
	}

	if (before[0].height !== after[0].height) {
		play(
			list,
			[{ height: before[0].height + 'px' }, { height: after[0].height + 'px' }],
			duration,
			0,
			opening ? glide : 'cubic-bezier(.55,0,.22,1)'
		);
	}

	const dx = before[1].left - after[1].left;
	const dy = before[1].top - after[1].top;
	// Avoid sliding the current label across other rows when the trail wraps.
	const wrapped = Math.abs(dy) > 1;
	if (wrapped) {
		play(
			current,
			[
				{ transform: `translate(${dx}px,${dy}px)`, opacity: currentOpacity },
				{ transform: `translate(${dx}px,${dy - 5}px)`, opacity: 0, offset: 0.18 },
				{ transform: 'translateY(6px)', opacity: 0, offset: 0.59 },
				{ transform: 'none', opacity: 1 }
			],
			duration,
			0,
			'linear'
		);
	} else {
		play(
			current,
			[{ transform: `translateX(${dx}px)` }, { transform: 'none' }],
			duration,
			0,
			opening ? 'cubic-bezier(.2,.88,.26,1.035)' : 'cubic-bezier(.72,0,.29,1)'
		);
	}

	middle.forEach((item, i) => {
		const from = before[i + 2];
		const to = after[i + 2];
		if (opening) {
			const start = from.width
				? `translate(${from.left - to.left}px,${from.top - to.top}px)`
				: 'translate(-12px, 3px)';
			play(
				item,
				[
					{ opacity: from.width ? opacity[i] : 0, transform: start },
					{ opacity: 1, transform: 'translateX(1px)', offset: 0.75 },
					{ opacity: 1, transform: 'none' }
				],
				290,
				(wrapped ? 100 : 82) + stagger * i,
				'ease-out'
			);
		} else {
			// Absolute positioning leaves the final layout free to close immediately.
			const box = {
				display: 'flex',
				position: 'absolute',
				width: from.width + 'px',
				left: from.left - after[0].left + 'px',
				top: from.top - after[0].top + 'px'
			};
			play(
				item,
				[
					{ ...box, opacity: opacity[i], transform: 'none' },
					{ ...box, opacity: 0, transform: 'translate(-10px, 2px)' }
				],
				115,
				spread - stagger * i,
				'ease-out'
			);
		}
	});
}
