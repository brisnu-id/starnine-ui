<script lang="ts">
	import Logo from '#lib/components/Logo.svelte';
</script>

<div class="flex flex-wrap items-center gap-6">
	<Logo />
	<Logo color="green" />
	<Logo color="ink" />
	<span class="rounded-(--nu-radius-card) bg-(--nu-brand-500) px-4 py-3">
		<Logo color="white" />
	</span>
	<Logo wordmark={false} size={40} />
</div>
