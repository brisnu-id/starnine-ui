import Logo from '@/lib/nu-ui/components/Logo';

export function Example() {
	return (
		<div className="flex flex-wrap items-center gap-6">
			<Logo />
			<Logo color="green" />
			<Logo color="ink" />
			<span className="rounded-(--nu-radius-card) bg-(--nu-brand-500) px-4 py-3">
				<Logo color="white" />
			</span>
			<Logo wordmark={false} size={40} />
		</div>
	);
}
