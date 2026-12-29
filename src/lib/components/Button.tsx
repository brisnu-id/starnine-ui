import { Children, type ComponentProps } from 'react';

interface Props extends ComponentProps<'button'> {
	variant?: 'primary' | 'accent' | 'outline' | 'ghost' | 'danger';
	size?: 'sm' | 'md' | 'lg';
	loading?: boolean;
}

export default function Button({
	variant = 'primary',
	size = 'md',
	loading = false,
	type = 'button',
	disabled,
	className,
	children,
	...rest
}: Props) {
	return (
		<button
			{...rest}
			type={type}
			className={['nu-btn', `nu-btn-${variant}`, size !== 'md' && `nu-btn-${size}`, className]
				.filter(Boolean)
				.join(' ')}
			disabled={disabled || loading}
			aria-busy={loading || undefined}
		>
			{Array.isArray(children)
				? Children.map(children, (child) =>
						typeof child === 'string' || typeof child === 'number' ? <span>{child}</span> : child
					)
				: children}
		</button>
	);
}
