<script lang="ts">
	import type { EntryType } from '#lib/domain/types.ts';
	import Icon from './Icon.svelte';

	let { type }: { type: EntryType | 'reminder' } = $props();
	const color = $derived(type === 'odometer' || type === 'reminder' ? 'var(--fg)' : `var(--${type})`);
</script>

<span style:color><Icon name={type === 'reminder' ? 'bell' : type} /></span>

<style>
	span {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 38px;
		height: 38px;
		border-radius: 10px;
		background: var(--fill);
	}
</style>
