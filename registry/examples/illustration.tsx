import Illustration from '@/lib/nu-ui/components/Illustration';

export function Example() {
	return (
		<div className="grid w-full gap-4 sm:grid-cols-2 lg:grid-cols-3">
			<Illustration name="identity" />
			<Illustration name="padlock" />
			<Illustration name="plug" />
			<Illustration name="lockers" />
			<Illustration name="qr" />
			<Illustration name="laptop" />
		</div>
	);
}
