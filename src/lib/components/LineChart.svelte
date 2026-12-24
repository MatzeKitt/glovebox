<script lang="ts">
	import { labelStep } from '#lib/domain/stats.ts';

	let {
		points,
		ticks,
		tickLabel,
		height
	}: {
		points: { key: string; label: string; title: string; value: number | null; text: string }[];
		ticks: number[];
		tickLabel: (value: number) => string;
		height: number;
	} = $props();

	let active = $state<string | null>(null);
	let width = $state(0);
	const step = $derived(labelStep(points.map((p) => p.label), width));
	const low = $derived(ticks[0]);
	const high = $derived(ticks[ticks.length - 1]);
	const y = (value: number) => ((value - low) / (high - low)) * 100;
	const x = (i: number) => ((i + 0.5) / points.length) * 100;
	const path = $derived(
		points.flatMap((p, i) => (p.value === null ? [] : [`${x(i).toFixed(2)},${(100 - y(p.value)).toFixed(2)}`])).join(' ')
	);
</script>

<div class="chart" style:--height="{height}px">
	<div class="axis num" aria-hidden="true">
		{#each ticks as tick (tick)}<span style:bottom="{y(tick)}%">{tickLabel(tick)}</span>{/each}
	</div>
	<div class="plot">
		{#each ticks as tick (tick)}<i class="line" style:bottom="{y(tick)}%"></i>{/each}
		<svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
			<polyline points={path} fill="none" stroke="var(--fuel)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
		</svg>
		<div class="columns" bind:clientWidth={width}>
			{#each points as point, i (point.key)}
				<button
					type="button"
					onmouseenter={() => (active = point.key)}
					onmouseleave={() => (active = null)}
					onfocus={() => (active = point.key)}
					onblur={() => (active = null)}
					onclick={() => (active = point.key)}
				>
					<span class="visually-hidden">{point.title}: {point.text}</span>
					{#if point.value !== null}<i class={['dot', { active: active === point.key }]} style:bottom="calc(26px + (100% - 26px) * {y(point.value) / 100})"></i>{/if}
					<span class="name num" aria-hidden="true">{(points.length - 1 - i) % step ? '' : point.label}</span>
					{#if active === point.key}<span aria-hidden="true" class={['tip', { right: i >= points.length / 2 }]}><strong>{point.title}</strong><span class="num">{point.text}</span></span>{/if}
				</button>
			{/each}
		</div>
	</div>
</div>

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
	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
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
		height: 100%;
		cursor: default;
	}
	.dot {
		position: absolute;
		left: 50%;
		width: 10px;
		height: 10px;
		margin: 0 0 -5px -5px;
		border-radius: 50%;
		background: var(--fuel);
		box-shadow: 0 0 0 2px var(--canvas);
	}
	.dot.active {
		scale: 1.3;
	}
	.name {
		position: absolute;
		bottom: 0;
		left: 50%;
		translate: -50% 0;
		font-size: 12px;
		line-height: 16px;
		white-space: nowrap;
		color: var(--muted);
	}
	.tip {
		position: absolute;
		z-index: 2;
		bottom: calc(100% - 20px);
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
		white-space: nowrap;
		pointer-events: none;
	}
	.tip.right {
		left: auto;
		right: 0;
	}
	.tip strong {
		font-weight: 600;
	}
</style>
