// Shared keyboard and positioning behavior for the Svelte and React menu buttons.
export function dropdownMenu(root: HTMLElement) {
	const trigger = root.querySelector('button')!;
	const menu = root.querySelector<HTMLElement>('[role="menu"]')!;
	const controller = new AbortController();
	const { signal } = controller;
	const expanded = () => menu.matches(':popover-open');
	const options = () =>
		Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)'));

	function position() {
		// The button scales briefly on press. Anchor to its stable wrapper.
		const rect = root.getBoundingClientRect();
		if (!rect.width || rect.bottom < 0 || rect.top > innerHeight) {
			menu.hidePopover();
			return;
		}
		const below = innerHeight - rect.bottom - 14;
		const above = rect.top - 14;
		const flip = below < menu.scrollHeight && above > below;
		menu.style.maxHeight = 'min(22rem, ' + Math.max(0, flip ? above : below) + 'px)';
		const left = root.dataset.align === 'end' ? rect.right - menu.offsetWidth : rect.left;
		menu.style.left =
			Math.max(8, Math.min(left, document.documentElement.clientWidth - menu.offsetWidth - 8)) +
			'px';
		menu.style.top = (flip ? rect.top - menu.offsetHeight - 6 : rect.bottom + 6) + 'px';
	}

	let observer: ResizeObserver | undefined;
	let listeners: AbortController | undefined;
	function stop() {
		observer?.disconnect();
		listeners?.abort();
	}
	function open(last = false) {
		if (!expanded()) {
			menu.showPopover();
			trigger.setAttribute('aria-expanded', 'true');
			position();
			if (!expanded()) return;
			observer = new ResizeObserver(position);
			observer.observe(root);
			listeners = new AbortController();
			window.addEventListener('resize', position, { signal: listeners.signal });
			window.addEventListener('scroll', position, { capture: true, signal: listeners.signal });
		}
		(options().at(last ? -1 : 0) ?? menu).focus({ preventScroll: true });
	}
	menu.addEventListener(
		'beforetoggle',
		(event) => {
			if (event.newState === 'closed') {
				trigger.setAttribute('aria-expanded', 'false');
				stop();
			}
		},
		{ signal }
	);
	trigger.addEventListener(
		'click',
		(event) => {
			event.preventDefault();
			if (expanded()) menu.hidePopover();
			else open();
		},
		{ signal }
	);
	root.addEventListener(
		'focusout',
		(event) => {
			if (expanded() && event.relatedTarget instanceof Node && !root.contains(event.relatedTarget))
				menu.hidePopover();
		},
		{ signal }
	);
	root.addEventListener(
		'keydown',
		(event) => {
			if (event.key === 'Tab' && expanded()) {
				menu.hidePopover();
				trigger.focus();
				return;
			}
			if (event.key === 'Escape' && expanded()) {
				event.preventDefault();
				event.stopPropagation();
				menu.hidePopover();
				trigger.focus();
				return;
			}
			if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
			if (event.target === trigger && !event.key.startsWith('Arrow')) return;
			event.preventDefault();
			if (!expanded() || event.target === trigger) return open(event.key === 'ArrowUp');
			const items = options();
			const index = items.indexOf(document.activeElement as HTMLElement);
			const next =
				event.key === 'Home'
					? 0
					: event.key === 'End'
						? -1
						: event.key === 'ArrowDown'
							? (index + 1) % items.length
							: index - 1;
			items.at(next)?.focus();
		},
		{ signal }
	);
	menu.addEventListener(
		'click',
		(event) => {
			if (
				event.target instanceof Element &&
				event.target.closest('[role="menuitem"]:not(:disabled)')
			) {
				menu.hidePopover();
				trigger.focus();
			}
		},
		{ signal }
	);
	return () => {
		stop();
		controller.abort();
	};
}
