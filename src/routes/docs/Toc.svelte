<script lang="ts">
	let { sections }: { sections: [id: string, label: string][] } = $props();
</script>

<!-- pinned over the right column that the docs layout keeps free -->
<aside
	data-toc
	class="nu-card fixed top-20 right-[clamp(20px,5vw,48px)] hidden max-h-[calc(100dvh-6rem)] w-64 [scrollbar-width:none] overflow-y-auto p-4 xl:block"
>
	<p class="nu-label-mono mb-2">Di halaman ini</p>
	<ul class="grid gap-2 text-sm">
		{#each sections as [id, label] (id)}
			<li><a class="text-(--nu-muted) hover:text-(--nu-ink)" href="#{id}">{label}</a></li>
		{/each}
	</ul>
</aside>
