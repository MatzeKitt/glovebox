<script lang="ts" module>
	export interface Column {
		key: string;
		label: string;
		title: string;
		/** Bottom to top. */
		parts: { name: string; color: string; value: number; text: string }[];
		total?: string;
	}
</script>

<script lang="ts">
	import { arrowKeys } from '#lib/client/arrow-keys.ts';
	import { labelStep } from '#lib/domain/stats.ts';
	import { m } from '#lib/paraglide/messages.js';

	let {
		label,
		columns,
		ticks,
		tickLabel,
		height
	}: { label: string; columns: Column[]; ticks: number[]; tickLabel: (value: number) => string; height: number } = $props();

	let active = $state<string | null>(null);
	let visited = $state<string | null>(null);
	/** Where the Tab key stops: the last value that was looked at, or else the newest. */
	const stop = $derived(columns.some((x) => x.key === visited) ? visited : columns.at(-1)?.key);
	let width = $state(0);
	const step = $derived(labelStep(columns.map((c) => c.label), width));
	const top = $derived(ticks[ticks.length - 1]);
	const share = (value: number) => `${(value / top) * 100}%`;
</script>

<!-- A value that covers something can be put away without moving the mouse -->
<svelte:window onkeydown={(e) => e.key === 'Escape' && (active = null)} />

<div class="chart" role="toolbar" aria-label={label} style:--height="{height}px">
	<div class="axis num" aria-hidden="true">
		{#each ticks as tick (tick)}<span style:bottom={share(tick)}>{tickLabel(tick)}</span>{/each}
	</div>
	<div class="plot">
		{#each ticks as tick (tick)}<i class="line" style:bottom={share(tick)}></i>{/each}
		<div class="columns" bind:clientWidth={width}>
			{#each columns as column, i (column.key)}
				<button
					type="button"
					class={{ faded: active && active !== column.key }}
					onmouseenter={() => (active = column.key)}
					onmouseleave={() => (active = null)}
					tabindex={stop === column.key ? 0 : -1}
					onkeydown={arrowKeys}
					onfocus={() => (active = visited = column.key)}
					onblur={() => (active = null)}
					onclick={() => (active = column.key)}
				>
					<span class="visually-hidden">{column.title}: {column.parts.map((p) => `${p.name} ${p.text}`).join(', ')}{column.total && column.parts.length > 1 ? `, ${m.total()} ${column.total}` : ''}</span>
					<span class="stack">
						{#each column.parts.filter((p) => p.value > 0).reverse() as part (part.name)}
							<i style:height={share(part.value)} style:--color={part.color}></i>
						{/each}
					</span>
					<span class="name num" aria-hidden="true">{(columns.length - 1 - i) % step ? '' : column.label}</span>
					{#if active === column.key}
						<span aria-hidden="true" class={['tip', { right: i >= columns.length / 2 }]}>
							<strong>{column.title}</strong>
							{#each column.parts as part (part.name)}
								<span class="line-item">
									{#if column.parts.length > 1 || column.total}<i style:background={part.color}></i><span class="grow">{part.name}</span>{/if}
									<span class="num">{part.text}</span>
								</span>
							{/each}
							{#if column.total}{@render sum(column.total)}{/if}
						</span>
					{/if}
				</button>
			{/each}
		</div>
	</div>
</div>

{#snippet sum(text: string)}
	<span class="line-item total"><span class="grow"></span><span class="num">{text}</span></span>
{/snippet}

<style>
	.chart {
		display: flex;
		gap: 10px;
		padding-bottom: 26px;
	}
	.axis {
		position: relative;
		flex: 0 0 48px;
		height: var(--height);
		font-size: 12px;
		line-height: 16px;
		color: var(--muted);
	}
	.axis span {
		position: absolute;
		right: 0;
		translate: 0 50%;
		white-space: nowrap;
	}
	.plot {
		position: relative;
		flex: 1;
		min-width: 0;
		height: var(--height);
	}
	.line {
		position: absolute;
		left: 0;
		right: 0;
		height: 1px;
		background: var(--border);
	}
	.columns {
		position: absolute;
		inset: 0 0 -26px;
		display: flex;
	}
	button {
		position: relative;
		flex: 1 1 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		cursor: default;
	}
	button.faded .stack {
		opacity: 0.45;
	}
	.stack {
		width: 100%;
		height: var(--height);
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		align-items: center;
	}
	/* The gap between two parts is taken from the part itself, so the total height stays true */
	.stack i {
		flex: none;
		width: min(24px, 62%);
		min-height: 2px;
		background: var(--color);
		background-clip: padding-box;
		border-top: 2px solid transparent;
	}
	.stack i:first-child {
		border-top: 0;
		border-radius: 4px 4px 0 0;
	}
	.name {
		height: 26px;
		padding-top: 8px;
		font-size: 12px;
		line-height: 16px;
		white-space: nowrap;
		color: var(--muted);
	}
	.tip {
		position: absolute;
		z-index: 2;
		bottom: 100%;
		left: 0;
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 132px;
		padding: 10px 12px;
		border-radius: 12px;
		background: var(--inverse);
		color: var(--inverse-fg);
		box-shadow: var(--shadow);
		font-size: 13px;
		line-height: 18px;
		white-space: nowrap;
		pointer-events: none;
	}
	/* The mouse can move onto it, for reading with a magnifier. A finger still reaches what is below */
	@media (hover: hover) {
		.tip {
			pointer-events: auto;
		}
	}
	.tip.right {
		left: auto;
		right: 0;
	}
	.tip strong {
		font-weight: 600;
	}
	.line-item {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.line-item i {
		width: 8px;
		height: 8px;
		border-radius: 2px;
	}
	.grow {
		flex: 1;
		padding-right: 14px;
	}
	.total {
		font-weight: 600;
	}
	@media (forced-colors: active) {
		.line {
			background: GrayText;
			outline: 0;
		}
		.tip {
			border: 1px solid CanvasText;
		}
	}
</style>
