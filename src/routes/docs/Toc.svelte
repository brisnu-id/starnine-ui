<script lang="ts">
	let { sections }: { sections: [id: string, label: string][] } = $props();
</script>

<aside class="sticky top-24 hidden self-start xl:block">
	<p class="nu-label-mono mb-2">Di halaman ini</p>
	<ul class="grid gap-2 text-sm">
		{#each sections as [id, label] (id)}
			<li><a class="text-(--nu-muted) hover:text-(--nu-ink)" href="#{id}">{label}</a></li>
		{/each}
	</ul>
</aside>
