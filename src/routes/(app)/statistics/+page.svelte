<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { app } from '#lib/client/app.svelte.ts';
	import { axisMoney, literUnit, money, monthLetter, monthShort, monthYear, number } from '#lib/client/format.ts';
	import ColumnChart from '#lib/components/ColumnChart.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LineChart from '#lib/components/LineChart.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import Segmented from '#lib/components/Segmented.svelte';
	import { today } from '#lib/domain/dates.ts';
	import { averageConsumption, axisTicks, computeStats, costsByTag, total, type Period } from '#lib/domain/stats.ts';
	import type { CostType } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	const wide = new MediaQuery('min-width: 700px');

	let view = $state<'month' | 'year'>('month');
	let chosenYear = $state(Number(today().slice(0, 4)));
	let hidden = $state<CostType[]>([]);
	let table = $state(false);

	const stats = $derived(computeStats(app.log, today()));
	const year = $derived(Math.min(Math.max(chosenYear, stats.firstYear), stats.lastYear));
	const periods = $derived(view === 'year' ? stats.years : stats.months.filter((p) => p.key.startsWith(String(year))));
	const active = $derived(periods.filter((p) => p.active));
	const range = $derived(view === 'year' ? ([`${stats.firstYear}-01-01`, `${stats.lastYear}-12-31`] as const) : ([`${year}-01-01`, `${year}-12-31`] as const));

	const types = $derived(
		[
			{ type: 'fuel' as const, name: m.type_fuel() },
			{ type: 'service' as const, name: m.type_service() },
			{ type: 'cost' as const, name: wide.current ? m.type_cost() : m.type_cost_short() }
		].map((t) => ({ ...t, color: `var(--${t.type})`, on: !hidden.includes(t.type) }))
	);
	const visible = $derived(types.filter((t) => t.on));
	const sumOf = (p: Period) => total(p, visible.map((t) => t.type));

	const label = (p: Period) => (view === 'year' ? p.key : wide.current ? monthShort(`${p.key}-15`) : monthLetter(`${p.key}-15`));
	const title = (p: Period) => (view === 'year' ? p.key : monthYear(`${p.key}-15`));

	const costSum = $derived(active.reduce((a, p) => a + sumOf(p), 0));
	const kmSum = $derived(active.reduce((a, p) => a + p.km, 0));
	const per = (value: string) => (view === 'year' ? m.per_year({ value }) : m.per_month({ value }));
	const costText = $derived(
		[per(money(costSum / Math.max(active.length, 1))), kmSum ? m.cents_per_km({ value: number(costSum / kmSum, 1) }) : ''].filter(Boolean).join(', ')
	);
	const consumption = $derived(averageConsumption(app.log, ...range));
	const consumptionValues = $derived(active.flatMap((p) => (p.consumption === null ? [] : [p.consumption])));
	const consumptionTicks = $derived.by(() => {
		if (!consumptionValues.length) return [0, 5, 10];
		const low = Math.floor(Math.min(...consumptionValues));
		const high = Math.max(Math.ceil(Math.max(...consumptionValues)), low + 1);
		return high - low > 4 ? axisTicks(low, high, 4) : [low, (low + high) / 2, high];
	});
	const tags = $derived(costsByTag(app.log, ...range));

	const toggle = (type: CostType) => {
		if (hidden.includes(type)) hidden = hidden.filter((t) => t !== type);
		else if (visible.length > 1) hidden = [...hidden, type];
	};
</script>

<PageHead title={m.nav_statistics()} text={wide.current ? m.stats_text({ vehicle: app.vehicle!.name }) : undefined} />

<div class="tools">
	<div class="interval">
		<Segmented label={m.interval()} value={view} onchange={(v) => (view = v)} options={[{ value: 'month' as const, label: m.by_month() }, { value: 'year' as const, label: m.by_year() }]} />
	</div>
	{#if view === 'month'}
		<div class="year">
			<button type="button" class="icon-button" aria-label={m.previous_year()} aria-disabled={year <= stats.firstYear} onclick={() => (chosenYear = year - 1)}><Icon name="left" /></button>
			<span class="num" aria-live="polite">{year}</span>
			<button type="button" class="icon-button" aria-label={m.next_year()} aria-disabled={year >= stats.lastYear} onclick={() => (chosenYear = year + 1)}><Icon name="chev" /></button>
		</div>
	{/if}
	<div class="types" role="group" aria-label={m.cost_types()}>
		{#each types as t (t.type)}
			<button type="button" aria-pressed={t.on} aria-disabled={t.on && visible.length === 1} onclick={() => toggle(t.type)}><i style:background={t.color}></i>{t.name}</button>
		{/each}
	</div>
	<button type="button" class="button table-toggle" onclick={() => (table = !table)}><Icon name={table ? 'chart' : 'table'} size={18} />{table ? m.show_charts() : m.show_table()}</button>
</div>

{#if table}
	<!-- Focusable, so the arrow keys can scroll it -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<div class="card scroll" role="region" aria-label={m.nav_statistics()} tabindex="0">
		<table>
			<thead>
				<tr>
					<th scope="col">{view === 'year' ? m.year() : m.month()}</th>
					<th scope="col">{m.type_fuel()}</th>
					<th scope="col">{m.type_service()}</th>
					<th scope="col">{m.type_cost()}</th>
					<th scope="col">{m.total()}</th>
					<th scope="col">{m.distance()}</th>
					<th scope="col">{literUnit}/100 km</th>
				</tr>
			</thead>
			<tbody>
				{#each active.toReversed() as p (p.key)}
					<tr>
						<th scope="row">{title(p)}</th>
						<td>{money(p.fuel)}</td>
						<td>{money(p.service)}</td>
						<td>{money(p.cost)}</td>
						<td>{money(total(p))}</td>
						<td>{number(p.km)} km</td>
						<td>{p.consumption === null ? '–' : number(p.consumption, 1)}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
{:else}
	<div class="charts">
		<section class="card full">
			<div class="head">
				<div><h2 class="subheading">{m.costs()}</h2><p class="big num">{money(costSum)}</p></div>
				<p class="caption muted num">{costText}</p>
			</div>
			<ColumnChart
				label={m.costs()}
				height={wide.current ? 240 : 190}
				ticks={axisTicks(0, Math.max(...periods.map(sumOf), 1000), 4)}
				tickLabel={axisMoney}
				columns={periods.map((p) => ({
					key: p.key,
					label: label(p),
					title: title(p),
					parts: visible.map((t) => ({ name: t.name, color: t.color, value: p[t.type], text: money(p[t.type]) })),
					total: money(sumOf(p))
				}))}
			/>
		</section>
		<section class="card">
			<div class="head">
				<div><h2 class="subheading">{m.distance()}</h2><p class="mid">{number(kmSum)} km</p></div>
				<p class="caption muted">{per(`${number(kmSum / Math.max(active.length, 1))} km`)}</p>
			</div>
			<ColumnChart
				label={m.distance()}
				height={160}
				ticks={axisTicks(0, Math.max(...periods.map((p) => p.km), 100), 3)}
				tickLabel={(v) => number(v)}
				columns={periods.map((p) => ({ key: p.key, label: label(p), title: title(p), parts: [{ name: m.distance(), color: 'var(--fg)', value: p.km, text: `${number(p.km)} km` }] }))}
			/>
		</section>
		<section class="card">
			<div class="head">
				<div><h2 class="subheading">{m.consumption()}</h2><p class="mid">{consumption.value === null ? '–' : number(consumption.value, 1)}</p></div>
				<p class="caption muted">{m.consumption_hint()}</p>
			</div>
			<LineChart
				label={m.consumption()}
				height={160}
				ticks={consumptionTicks}
				tickLabel={(v) => number(v, 1)}
				points={periods.map((p) => ({
					key: p.key,
					label: label(p),
					title: title(p),
					value: p.consumption,
					text: p.consumption === null ? m.no_data() : `${number(p.consumption, 1)} ${literUnit}/100 km`
				}))}
			/>
			{#if consumption.doubtful}<p class="caption muted">{m.tanks_left_out({ count: consumption.doubtful })}</p>{/if}
		</section>
		{#if tags.length}
			<section class="card full">
				<div>
					<h2 class="subheading">{m.by_tag()}</h2>
					<p class="caption muted">{view === 'year' ? m.all_years({ from: String(stats.firstYear), to: String(stats.lastYear) }) : m.year_x({ year: String(year) })}</p>
				</div>
				<ul>
					{#each tags as [tag, value] (tag)}
						<li>
							<span class="tag-name">{tag || m.untagged()}</span>
							<span class="track"><i style:width="calc((100% - 96px) * {Math.max(value, 0) / tags[0][1]})"></i><span class="caption num">{money(value)}</span></span>
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	</div>
{/if}

<style>
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 12px 16px;
		margin-bottom: 20px;
	}
	.interval {
		flex: 1 1 170px;
	}
	.year {
		display: flex;
		align-items: center;
	}
	.year span {
		min-width: 44px;
		text-align: center;
		font-weight: 600;
	}
	.types {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.types button {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		min-height: 44px;
		padding: 0 13px;
		border-radius: 12px;
		box-shadow: inset 0 0 0 1px var(--border);
		font-size: 14px;
		font-weight: 500;
	}
	.types i {
		width: 10px;
		height: 10px;
		border-radius: 3px;
	}
	.types button[aria-pressed='false'] {
		color: var(--muted);
		text-decoration: line-through;
	}
	.types button[aria-pressed='false'] i {
		opacity: 0.35;
	}
	.table-toggle {
		margin-left: auto;
		font-size: 14px;
	}
	.charts {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 20px;
	}
	.card {
		display: flex;
		flex-direction: column;
		gap: 22px;
		padding: 18px;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: space-between;
		gap: 4px 20px;
	}
	.head > .caption {
		padding-top: 2px;
	}
	.big {
		font-size: 40px;
		line-height: 48px;
		font-weight: 500;
		letter-spacing: -0.02em;
	}
	.mid {
		font-size: 24px;
		line-height: 32px;
		font-weight: 500;
		letter-spacing: -0.01em;
	}
	ul {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 12px;
	}
	.tag-name {
		flex: 0 0 106px;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.track {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.track i {
		flex: none;
		min-width: 3px;
		height: 14px;
		border-radius: 0 4px 4px 0;
		background: var(--fg);
	}
	.scroll {
		display: block;
		overflow-x: auto;
		padding: 8px 12px;
	}
	table {
		width: 100%;
		min-width: 680px;
		border-collapse: collapse;
		font-variant-numeric: tabular-nums;
	}
	th,
	td {
		padding: 11px 12px;
		border-bottom: 1px solid var(--border);
		text-align: right;
		white-space: nowrap;
	}
	th:first-child {
		text-align: left;
	}
	tbody th {
		font-weight: 500;
	}
	tbody tr:last-child > * {
		border-bottom: 0;
	}
	thead th {
		font-size: 13px;
		line-height: 18px;
		font-weight: 500;
		color: var(--muted);
	}
	@media (min-width: 900px) {
		.interval {
			flex: 0 1 auto;
		}
		.charts {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.full {
			grid-column: 1 / -1;
		}
		.card:not(.scroll) {
			padding: 24px;
		}
	}
</style>
