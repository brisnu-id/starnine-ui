'use client';

interface Props {
	name?: string;
	src?: string;
	size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
	shape?: 'circle' | 'square';
	tone?: 'green' | 'blue' | 'purple' | 'neutral';
	status?: 'online' | 'away' | 'busy' | 'offline';
	decorative?: boolean;
}

const labels = { online: 'Online', away: 'Pergi', busy: 'Sibuk', offline: 'Offline' };

function reveal(image: HTMLImageElement | null) {
	if (image?.naturalWidth) image.dataset.loaded = 'true';
}

export default function Avatar({
	name = '',
	src,
	size = 'md',
	shape = 'circle',
	tone = 'neutral',
	status,
	decorative = false
}: Props) {
	const words = name.trim().split(/\s+/);
	const initials = [words[0], words.length > 1 ? words.at(-1) : '']
		.map((word) => Array.from(word || '')[0])
		.join('')
		.toUpperCase();
	const label = (name.trim() || 'Pengguna') + (status ? ', ' + labels[status] : '');
	return (
		<span
			className="nu-avatar"
			data-size={size}
			data-shape={shape}
			data-tone={tone}
			data-status={status}
			role="img"
			aria-label={decorative ? undefined : label}
			aria-hidden={decorative || undefined}
		>
			{initials || (
				<svg
					viewBox="0 0 24 24"
					width="60%"
					height="60%"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.8"
					strokeLinecap="round"
					aria-hidden="true"
				>
					<circle cx="12" cy="8" r="4" />
					<path d="M4 21a8 7 0 0 1 16 0" />
				</svg>
			)}
			{src && (
				<img
					key={src}
					src={src}
					alt=""
					ref={reveal}
					onLoad={(event) => reveal(event.currentTarget)}
				/>
			)}
		</span>
	);
}
