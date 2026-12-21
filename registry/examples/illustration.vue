<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { laptop, lockers, plug } from '@lucasmarkes/hairline';
import { padlockShut, qrTile, settleLogo } from './lib/nu-ui/components/illustrations.js';

const illustrations = [
	{ mount: settleLogo, label: 'Logo Design System 9' },
	{ mount: padlockShut, label: 'Gembok' },
	{ mount: plug, label: 'Steker' },
	{ mount: lockers, label: 'Loker' },
	{ mount: qrTile, label: 'Kode QR' },
	{ mount: laptop, label: 'Laptop' }
];

const elements = ref([]);
let figures = [];

onMounted(() => {
	figures = illustrations.map(({ mount }, index) => mount(elements.value[index]));
});
onBeforeUnmount(() => figures.forEach((figure) => figure.destroy()));
</script>

<template>
	<div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
		<div
			v-for="{ label } in illustrations"
			:key="label"
			ref="elements"
			class="nu-illustration"
			role="img"
			:aria-label="label"
		></div>
	</div>
</template>
