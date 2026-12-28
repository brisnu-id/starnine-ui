import type { ReactNode } from 'react';

interface Props {
	title: string;
	eyebrow?: string;
	description?: string;
	heading?: 'h1' | 'h2';
	layout?:
		| 'split'
		| 'centered'
		| 'cover'
		| 'showcase'
		| 'reverse'
		| 'gallery'
		| 'stats'
		| 'form'
		| 'editorial'
		| 'search'
		| 'overlap'
		| 'banner';
	actions?: ReactNode;
	media?: ReactNode;
}

export default function HeroSection({
	title,
	eyebrow,
	description,
	heading: Heading = 'h1',
	layout = 'centered',
	actions,
	media
}: Props) {
	return (
		<section className="nu-hero">
			<div className={`nu-hero-inner nu-hero-${layout}`}>
				<div className="nu-hero-copy">
					<div>
						{eyebrow && <p className="nu-label-mono">{eyebrow}</p>}
						<Heading className="nu-hero-title">{title}</Heading>
					</div>
					{description && <p className="nu-hero-description">{description}</p>}
					{actions && <div className="nu-actions">{actions}</div>}
				</div>
				{media && <div className="nu-hero-media">{media}</div>}
			</div>
		</section>
	);
}
