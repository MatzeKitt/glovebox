<script lang="ts">
	let { text }: { text: string } = $props();
</script>

{#if text}<span>{text}</span>{/if}

<style>
	span {
		display: inline-flex;
		align-items: center;
		height: 22px;
		padding: 0 7px;
		border-radius: 5px;
		box-shadow: inset 0 0 0 1px var(--control);
		font-size: 12px;
		font-weight: 600;
		letter-spacing: 0.04em;
		white-space: nowrap;
	}
</style>
