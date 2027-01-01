'use client';

import { useEffect, useRef, type ComponentProps } from 'react';
import { loginMotion } from './loginMotion';
import Button from './Button';
import { COS36, SIN36, traceStarTile } from '../effects/starTile';

function StarTexture() {
	const canvas = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const node = canvas.current!;
		const observer = new ResizeObserver(() => {
			const ctx = node.getContext('2d');
			if (!ctx) return;
			const ratio = window.devicePixelRatio || 1;
			const { clientWidth: width, clientHeight: height } = node;
			node.width = Math.round(width * ratio);
			node.height = Math.round(height * ratio);
			ctx.scale(ratio, ratio);
			ctx.strokeStyle = 'rgb(161 255 213 / 0.65)';
			ctx.lineWidth = 0.5;
			const step = 42 * COS36;
			for (let row = -2; row * 42 * SIN36 < height + 42; row++) {
				for (let col = -2; col * step < width + 42; col += 2) {
					traceStarTile(ctx, 42, (col + Math.abs(row % 2)) * step, row * 42 * SIN36);
				}
			}
			ctx.stroke();
		});
		observer.observe(node);
		return () => observer.disconnect();
	}, []);
	return <canvas className="nu-texture" data-shape="star" aria-hidden="true" ref={canvas} />;
}

interface Props extends Omit<ComponentProps<typeof Button>, 'children' | 'variant'> {
	variant?:
		| 'outline'
		| 'outline-green'
		| 'outline-purple'
		| 'outline-motion'
		| 'primary'
		| 'accent'
		| 'gradient'
		| 'gradient-motion'
		| 'star-motion'
		| 'ghost'
		| 'soft'
		| 'dark'
		| 'boxed';
	label?: string;
}

export default function LoginButton({
	label = 'Continue with NU.ID',
	variant = 'outline',
	className,
	...props
}: Props) {
	const icon = useRef<SVGSVGElement>(null);
	useEffect(() => loginMotion(icon.current!), []);

	return (
		<Button
			{...props}
			data-login-variant={variant}
			variant={
				variant === 'primary' || variant === 'accent' || variant === 'ghost' ? variant : 'outline'
			}
			className={['nu-login', className].filter(Boolean).join(' ')}
		>
			<svg
				ref={icon}
				width="16"
				height="16"
				viewBox="0 0 52 52"
				fill="none"
				strokeWidth="10"
				aria-hidden="true"
			>
				<path
					stroke="#B211DE"
					d="M5 21C5 21 5 21 5 21V13C5 8.582 8.582 5 13 5H39C43.418 5 47 8.582 47 13C47 15.667 47 18.333 47 21C47 21 47 21 47 21"
				/>
				<path stroke="#19B378" d="M47 26C47 26 47 26 47 26A21 21 0 0 1 5 26C5 26 5 26 5 26" />
			</svg>
			<span>
				{label}
				{variant === 'outline-motion' && (
					<svg className="nu-login-border" fill="none" strokeWidth="2" aria-hidden="true">
						<rect x="1" y="1" rx="3" stroke="#B211DE" pathLength="100" />
						<rect x="1" y="1" rx="3" stroke="#19B378" pathLength="100" />
					</svg>
				)}
			</span>
			{variant === 'star-motion' && <StarTexture />}
		</Button>
	);
}
