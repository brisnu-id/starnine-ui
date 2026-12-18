const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const seen = new WeakSet<Element>();
let observer: IntersectionObserver | undefined;

/**
 * Holds back the `data-reveal` children below the fold until they scroll into view.
 * The ones already on screen are animated by CSS alone, so they never wait for JavaScript.
 */
export function revealOnScroll() {
	if (reduced()) return;
	observer ??= new IntersectionObserver((entries) => {
		entries
			.filter((entry) => entry.isIntersecting)
			.forEach(({ target }, index) => {
				observer?.unobserve(target);
				(target as HTMLElement).style.animationDelay = `${Math.min(index, 8) * 70}ms`;
				target.classList.remove('reveal-wait');
			});
	});
	for (const element of document.querySelectorAll('[data-reveal] > :not([data-reveal])')) {
		if (seen.has(element)) continue;
		seen.add(element);
		if (element.getBoundingClientRect().top < innerHeight) continue;
		element.classList.add('reveal-wait');
		observer.observe(element);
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
