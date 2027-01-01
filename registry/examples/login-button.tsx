'use client';

import { useEffect, useState } from 'react';
import LoginButton from '@/lib/nu-ui/components/LoginButton';

const variants = [
	'outline',
	'outline-green',
	'outline-purple',
	'primary',
	'dark',
	'soft',
	'accent',
	'ghost',
	'boxed',
	'outline-motion',
	'gradient',
	'gradient-motion',
	'star-motion'
] as const;

const sizes = ['sm', 'md', 'lg'] as const;

type Login = () => Promise<void>;

function Variant({
	variant,
	size,
	login
}: {
	variant?: (typeof variants)[number];
	size?: (typeof sizes)[number];
	login: Login;
}) {
	const [loading, setLoading] = useState(false);

	async function handleClick() {
		setLoading(true);
		try {
			await login();
		} finally {
			setLoading(false);
		}
	}

	return <LoginButton variant={variant} size={size} onClick={handleClick} loading={loading} />;
}

function LoadingPreview() {
	const [loading, setLoading] = useState(false);
	useEffect(() => {
		const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
		const timer = window.setInterval(
			() => setLoading((active) => reduced.matches || !active),
			1500
		);
		return () => window.clearInterval(timer);
	}, []);
	return (
		<>
			<LoginButton loading={loading} />
			<LoginButton variant="accent" loading={loading} />
			<LoginButton variant="outline-motion" loading={loading} />
		</>
	);
}

export function Example({ login }: { login: Login }) {
	return (
		<div className="nu-actions">
			{variants.map((variant) => (
				<Variant key={variant} variant={variant} login={login} />
			))}
			{sizes.map((size) => (
				<Variant key={size} size={size} login={login} />
			))}
			<LoadingPreview />
		</div>
	);
}
