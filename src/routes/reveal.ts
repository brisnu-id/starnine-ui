const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const seen = new WeakSet<Element>();
let observer: IntersectionObserver | undefined;

/**
 * Holds back the `data-reveal` children below the fold until they scroll into view.
 * The ones already on screen are animated by CSS alone, so they never wait for JavaScript.
 */
export function revealOnScroll({ repeat = false } = {}) {
	observer?.disconnect();
	if (reduced()) return;
	observer = new IntersectionObserver((entries, current) => {
		let index = 0;
		for (const { target, isIntersecting, boundingClientRect, rootBounds } of entries) {
			// Reset only below the viewport so scrolling back up leaves the content visible.
			if (!isIntersecting) {
				if (repeat && boundingClientRect.top >= (rootBounds?.bottom ?? innerHeight)) {
					target.classList.add('reveal-wait');
				}
				continue;
			}
			if (!repeat) current.unobserve(target);
			if (!target.classList.contains('reveal-wait')) continue;
			(target as HTMLElement).style.animationDelay =
				`calc(var(--reveal-delay, 0ms) + ${Math.min(index, 8)} * var(--reveal-stagger, 70ms))`;
			target.classList.remove('reveal-wait');
			index++;
		}
	});
	for (const element of document.querySelectorAll('[data-reveal] > :not([data-reveal])')) {
		if (!seen.has(element)) {
			seen.add(element);
			if (element.getBoundingClientRect().top >= innerHeight) element.classList.add('reveal-wait');
		}
		if (repeat || element.classList.contains('reveal-wait')) observer.observe(element);
	}
}

/** Cross-fades to the next page where the browser supports view transitions. */
export function fadeBetweenPages(navigation: {
	from: { url: URL } | null;
	to: { url: URL } | null;
	complete: Promise<void>;
}) {
	if (!document.startViewTransition || reduced()) return;
	if (navigation.from?.url.pathname === navigation.to?.url.pathname) return;
	return new Promise<void>((resolve) => {
		document.startViewTransition(async () => {
			resolve();
			// a failed navigation is SvelteKit's to report
			await navigation.complete.catch(() => {});
		});
	});
}
