<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, text, action }: { title: string; text?: string; action?: Snippet } = $props();
</script>

<svelte:head><title>{title} – Glovebox</title></svelte:head>
<header>
	<div>
		<h1>{title}</h1>
		{#if text}<p class="muted">{text}</p>{/if}
	</div>
	{@render action?.()}
</header>

<style>
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		justify-content: space-between;
		gap: 14px 16px;
		margin-bottom: 22px;
	}
	h1 {
		font: 400 30px/38px var(--display);
		letter-spacing: -0.015em;
	}
	p {
		margin-top: 2px;
	}
	@media (min-width: 900px) {
		header {
			margin-bottom: 28px;
		}
		h1 {
			font-size: 34px;
			line-height: 42px;
		}
	}
</style>
