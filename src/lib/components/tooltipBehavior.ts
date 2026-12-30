// The popover lives in the top layer so an ancestor's overflow cannot clip it.
export function tooltipBehavior(root: HTMLElement) {
	const tip = root.querySelector<HTMLElement>('[role=tooltip]')!;
	const lifetime = new AbortController();
	const { signal } = lifetime;
	let active: AbortController | undefined;
	let observer: ResizeObserver | undefined;
	let timer: ReturnType<typeof setTimeout>;
	let hovered = false;
	let keyboard = false;
	let tapped = false;

	// The outer popover and its arrow follow the live label. Only the background
	// changes size, so the text stays sharp and the arrow stays on the trigger.
	const surface = tip.querySelector<HTMLElement>('.nu-tooltip-surface')!;
	const label = tip.querySelector<HTMLElement>('.nu-tooltip-label')!;
	const outgoingLabel = tip.querySelector<HTMLElement>('.nu-tooltip-previous')!;
	let previous = '';
	let box:
		{ left: number; top: number; width: number; height: number; labelWidth: number } | undefined;
	let swap: Animation[] = [];
	const changes = new MutationObserver(() => {
		if (!active || label.textContent === previous) return;
		if (!label.textContent?.trim()) return close();
		const old = box;
		const text = previous;
		if (!old) return;
		const style = getComputedStyle(surface);
		const left = parseFloat(style.left);
		const top = parseFloat(style.top);
		const width = swap.length ? parseFloat(style.width) : old.width;
		const height = swap.length ? parseFloat(style.height) : old.height;
		const opacity = getComputedStyle(label).opacity;
		stopSwap();
		position();
		if (!active || !box || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		const dx = old.left + left - box.left;
		const dy = old.top + top - box.top;
		outgoingLabel.dataset.previous = text;
		outgoingLabel.style.width = old.labelWidth + 1 + 'px';
		const resize = surface.animate(
			[
				{ left: dx + 'px', top: dy + 'px', width: width + 'px', height: height + 'px' },
				{ left: '0px', top: '0px', width: box.width + 'px', height: box.height + 'px' }
			],
			{
				duration: 360,
				// Leave room for the outgoing words while the wider label fades.
				easing:
					width > box.width ? 'cubic-bezier(.4,.28,.26,1.12)' : 'cubic-bezier(.24,.92,.3,1.09)'
			}
		);
		const outgoing = outgoingLabel.animate(
			[
				{ opacity, translate: '0px 0px' },
				{ opacity: '0', translate: '0px -5px' }
			],
			{ duration: 100, easing: 'ease-out' }
		);
		const incoming = label.animate(
			[
				{ opacity: 0, transform: 'translateY(5px)' },
				{ opacity: 1, transform: 'translateY(0)' }
			],
			{ duration: 220, delay: 85, fill: 'backwards', easing: 'cubic-bezier(.2,.85,.3,1)' }
		);
		swap = [resize, outgoing, incoming];
		resize.onfinish = () => {
			if (swap[0] === resize) stopSwap();
		};
	});

	function stopSwap() {
		for (const animation of swap) animation.cancel();
		swap = [];
		delete outgoingLabel.dataset.previous;
	}

	function close() {
		changes.disconnect();
		stopSwap();
		clearTimeout(timer);
		tapped = false;
		active?.abort();
		active = undefined;
		observer?.disconnect();
		if (tip.matches(':popover-open')) tip.hidePopover();
	}

	function position() {
		const r = root.getBoundingClientRect();
		const vw = document.documentElement.clientWidth;
		const vh = window.innerHeight;
		if (!r.width || r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw) {
			close();
			return;
		}
		const w = tip.offsetWidth;
		const h = tip.offsetHeight;
		const x = r.left + r.width / 2;
		const y = r.top + r.height / 2;
		const gap = 10;
		const space = { top: r.top, bottom: vh - r.bottom, left: r.left, right: vw - r.right };
		const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
		const side = root.dataset.side as keyof typeof space;
		const fits = (s: typeof side) => space[s] >= (s === 'left' || s === 'right' ? w : h) + gap + 8;
		const candidates = [side, opposite[side], 'top', 'bottom', 'right', 'left'] as const;
		const actual = candidates.find(fits) ?? (space.top > space.bottom ? 'top' : 'bottom');
		const clamp = (v: number, max: number) => Math.max(8, Math.min(v, max - 8));
		const left = clamp(
			actual === 'left' ? r.left - gap - w : actual === 'right' ? r.right + gap : x - w / 2,
			vw - w
		);
		const top = clamp(
			actual === 'top' ? r.top - gap - h : actual === 'bottom' ? r.bottom + gap : y - h / 2,
			vh - h
		);
		box = { left, top, width: w, height: h, labelWidth: label.offsetWidth };
		previous = label.textContent ?? '';
		tip.dataset.side = actual;
		tip.style.left = left + 'px';
		tip.style.top = top + 'px';
		tip.style.setProperty('--tip-x', clamp(x - left, w) + 'px');
		tip.style.setProperty('--tip-y', clamp(y - top, h) + 'px');
	}

	function open() {
		clearTimeout(timer);
		if (active || !tip.textContent?.trim()) return;
		document.dispatchEvent(new Event('nu-tooltip-open'));
		tip.showPopover();
		active = new AbortController();
		const options = { signal: active.signal };
		document.addEventListener('nu-tooltip-open', close, options);
		document.addEventListener(
			'keydown',
			(e) => {
				if (e.key === 'Escape') close();
			},
			options
		);
		document.addEventListener(
			'pointerdown',
			(e) => {
				if (!root.contains(e.target as Node)) close();
			},
			{ ...options, capture: true }
		);
		window.addEventListener('resize', position, options);
		window.addEventListener('scroll', position, { ...options, capture: true });
		observer = new ResizeObserver(position);
		observer.observe(root);
		observer.observe(tip);
		changes.observe(label, { characterData: true, childList: true, subtree: true });
		position();
	}

	function leave() {
		clearTimeout(timer);
		if (!keyboard && !hovered && !tapped) timer = setTimeout(close, 120);
	}

	root.addEventListener(
		'pointerenter',
		(event) => {
			if (event.pointerType === 'touch') return;
			hovered = true;
			clearTimeout(timer);
			if (!active) timer = setTimeout(open, Number(root.dataset.delay));
		},
		{ signal }
	);
	root.addEventListener(
		'pointerleave',
		() => {
			hovered = false;
			leave();
		},
		{ signal }
	);
	root.addEventListener(
		'focusin',
		(event) => {
			keyboard = event.target instanceof HTMLElement && event.target.matches(':focus-visible');
			if (keyboard) open();
		},
		{ signal }
	);
	root.addEventListener(
		'focusout',
		() => {
			keyboard = tapped = false;
			leave();
		},
		{ signal }
	);
	root.addEventListener(
		'click',
		(event) => {
			if (tip.contains(event.target as Node)) return;
			if (event.pointerType === 'touch') {
				if (tapped) return close();
				tapped = true;
			}
			open();
		},
		{ signal }
	);
	return () => {
		lifetime.abort();
		close();
	};
}
