import type { ComponentProps } from 'react';

interface Props extends ComponentProps<'button'> {
	variant?: 'primary' | 'accent' | 'outline' | 'ghost' | 'danger';
	loading?: boolean;
}

export default function Button({
	variant = 'primary',
	loading = false,
	type = 'button',
	disabled,
	className,
	...rest
}: Props) {
	return (
		<button
			{...rest}
			type={type}
			className={['nu-btn', `nu-btn-${variant}`, className].filter(Boolean).join(' ')}
			disabled={disabled || loading}
			aria-busy={loading || undefined}
		/>
	);
}
