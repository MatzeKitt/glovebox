<script lang="ts">
	import { arrowKeys } from '#lib/client/arrow-keys.ts';
	import { monthLetter, monthYear, number } from '#lib/client/format.ts';
	import type { Period } from '#lib/domain/stats.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { months }: { months: Period[] } = $props();
	let active = $state<string | null>(null);
	let visited = $state<string | null>(null);
	/** Where the Tab key stops: the last value that was looked at, or else the newest. */
	const stop = $derived(months.some((x) => x.key === visited) ? visited : months.at(-1)?.key);
	const top = $derived(Math.max(...months.map((p) => p.km), 1));
	const bars = $derived(months.map((p) => ({ ...p, title: monthYear(`${p.key}-15`), letter: monthLetter(`${p.key}-15`), text: `${number(p.km)} km` })));
</script>

<!-- A value that covers something can be put away without moving the mouse -->
<svelte:window onkeydown={(e) => e.key === 'Escape' && (active = null)} />

<div class="strip" role="toolbar" aria-label={m.km_per_month()}>
	{#each bars as { key, km, title, letter, text }, i (key)}
		<button
			type="button"
			class={{ current: i === months.length - 1, faded: active && active !== key }}
			onmouseenter={() => (active = key)}
			onmouseleave={() => (active = null)}
			tabindex={stop === key ? 0 : -1}
			onkeydown={arrowKeys}
			onfocus={() => (active = visited = key)}
			onblur={() => (active = null)}
			onclick={() => (active = key)}
		>
			<span class="visually-hidden">{title}: {text}</span>
			<i style:height="{Math.max((km / top) * 100, 2)}%"></i>
			<b aria-hidden="true">{letter}</b>
			{#if active === key}
				<span aria-hidden="true" class={['tip', { right: i >= months.length / 2 }]}><strong>{title}</strong><span class="num">{text}</span></span>
			{/if}
		</button>
	{/each}
</div>

<style>
	.strip {
		display: flex;
		height: 72px;
		/* The gaps belong to the bars, so the value doesn't flicker on the way from one to the next */
		margin: 0 -3px;
	}
	button {
		position: relative;
		flex: 1 1 0;
		min-width: 0;
		padding: 0 3px;
		display: grid;
		grid-template-rows: minmax(0, 1fr) 16px;
		gap: 6px;
		justify-items: center;
		align-items: end;
		cursor: default;
	}
	i {
		width: 100%;
		max-width: 24px;
		border-radius: 4px 4px 0 0;
		background: var(--bar);
	}
	.faded i {
		opacity: 0.45;
	}
	b {
		font-size: 12px;
		line-height: 16px;
		font-weight: 400;
		color: var(--muted);
	}
	.current i {
		background: var(--fg);
	}
	.current b {
		color: var(--fg);
		font-weight: 600;
	}
	.tip {
		position: absolute;
		z-index: 2;
		bottom: calc(100% + 6px);
		left: 0;
		display: flex;
		flex-direction: column;
		padding: 10px 12px;
		border-radius: 12px;
		background: var(--inverse);
		color: var(--inverse-fg);
		box-shadow: var(--shadow);
		font-size: 13px;
		line-height: 18px;
		text-align: left;
		white-space: nowrap;
		pointer-events: none;
	}
	/* The mouse can move onto it, for reading with a magnifier. A finger still reaches what is below */
	@media (hover: hover) {
		.tip {
			pointer-events: auto;
		}
	}
	/* Bridges the gap on the way from the bar */
	.tip::after {
		content: '';
		position: absolute;
		inset: 100% 0 -6px;
	}
	.tip.right {
		left: auto;
		right: 0;
	}
	.tip strong {
		font-weight: 600;
	}
	@media (forced-colors: active) {
		.current i {
			background: Highlight;
		}
		.tip {
			border: 1px solid CanvasText;
		}
	}
</style>
