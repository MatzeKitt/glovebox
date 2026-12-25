<script lang="ts">
	import { tick } from 'svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { app } from '#lib/client/app.svelte.ts';
	import { difference, entryTitle, intervalLower, liters, mediumDate, money, monthYear, number, typeNames } from '#lib/client/format.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import EntryList from '#lib/components/EntryList.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import TypeIcon from '#lib/components/TypeIcon.svelte';
	import type { Entry, EntryType } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	const STEP = 60;
	const wide = new MediaQuery('min-width: 900px');

	let type = $state<EntryType | 'all'>('all');
	let query = $state('');
	let limit = $state(STEP);
	let list = $state<HTMLElement>();

	const filters = [{ value: 'all' as const, label: m.type_all() }, ...(['odometer', 'fuel', 'service', 'cost'] as const).map((value) => ({ value, label: typeNames[value]() }))];

	const matches = $derived.by(() => {
		const q = query.trim().toLocaleLowerCase();
		return app.log.filter(
			(e) =>
				(type === 'all' || e.type === type) &&
				(!q || [entryTitle(e), e.note, ...e.tags].some((text) => text.toLocaleLowerCase().includes(q)))
		);
	});
	const shown = $derived(matches.slice(0, limit));
	const months = $derived.by(() => {
		const groups: { key: string; entries: Entry[]; sum: number }[] = [];
		for (const e of matches.slice(0, limit)) {
			const key = e.date.slice(0, 7);
			if (groups.at(-1)?.key !== key) groups.push({ key, entries: [], sum: 0 });
			groups.at(-1)!.entries.push(e);
		}
		for (const g of groups) g.sum = matches.reduce((a, e) => (e.date.startsWith(g.key) ? a + (e.cost ?? 0) : a), 0);
		return groups;
	});
	const sum = $derived(matches.reduce((a, e) => a + (e.cost ?? 0), 0));
	/** Goes on with the first new entry. The button itself may be gone by then. */
	async function showOlder() {
		const first = limit;
		limit += STEP;
		await tick();
		list?.querySelectorAll<HTMLElement>('tbody button, li > button')[first]?.focus();
	}

	const intervals = $derived(new Map(app.recurring.map((r) => [r.id, intervalLower[r.interval]()])));
</script>

<PageHead title={m.nav_log()} text={wide.current ? m.log_text({ vehicle: app.vehicle!.name }) : undefined}>
	{#snippet action()}
		{#if wide.current}
			<button type="button" class="button primary" onclick={() => openPanel({ name: 'entry' })}><Icon name="plus" />{m.add_entry()}</button>
		{/if}
	{/snippet}
</PageHead>

<div class="tools">
	<div class="filters" role="group" aria-label={m.entry_type()}>
		{#each filters as f (f.value)}
			<button
				type="button"
				aria-pressed={type === f.value}
				onclick={() => {
					type = f.value;
					limit = STEP;
				}}
			>
				{f.label}
			</button>
		{/each}
	</div>
	<div class="search">
		<Icon name="search" />
		<input class="field" type="search" aria-label={m.search()} placeholder={m.search()} bind:value={query} />
	</div>
</div>

<div bind:this={list}>
	{#if wide.current && matches.length}
		<table>
			<thead>
				<tr>
					<th scope="col">{m.col_entry()}</th>
					<th scope="col">{m.date()}</th>
					<th scope="col" class="end">{m.odometer()}</th>
					<th scope="col" class="end">{m.col_fuel()}</th>
					<th scope="col" class="end">{m.cost()}</th>
				</tr>
			</thead>
			<tbody>
				{#each shown as e (e.id)}
					<tr>
						<th scope="row">
							<span class="entry">
								<TypeIcon type={e.type} />
								{#if e.title}<span class="visually-hidden">{entryTitle({ title: '', type: e.type })}: </span>{/if}
								<span class="text">
									<button type="button" class="strong" onclick={() => openPanel({ name: 'entry', id: e.id })}>{entryTitle(e)}</button>
									{#each e.tags.slice(0, 3) as tag (tag)}<span class="tag">{tag}</span>{/each}
									{#if e.recurringId && intervals.has(e.recurringId)}<span class="caption muted repeat"><Icon name="repeat" size={15} />{intervals.get(e.recurringId)}</span>{/if}
								</span>
							</span>
						</th>
						<td class="muted nowrap">{mediumDate(e.date)}</td>
						<td class="num end nowrap">
							{e.odometer ? `${number(e.odometer)} km` : ''}
							{#if app.distances.has(e.id)}<span class="caption muted difference">{difference(app.distances.get(e.id)!)}</span>{/if}
						</td>
						<td class="num end nowrap">{e.fuel ? liters(e.fuel) : ''}</td>
						<td class="num end strong nowrap">{e.cost !== null ? money(e.cost) : ''}</td>
					</tr>
				{/each}
			</tbody>
		</table>
	{:else}
		<div class="months">
			{#each months as g (g.key)}
				<section>
					<div class="month"><h2>{monthYear(`${g.key}-15`)}</h2><span class="caption muted num">{money(g.sum)}</span></div>
					<EntryList entries={g.entries} />
				</section>
			{/each}
		</div>
	{/if}
</div>

<div class={['foot', { empty: !matches.length }]}>
	<!-- Always here, so a screen reader hears what the search or the type leaves over -->
	<p class={['muted num', { caption: matches.length }]} role="status">
		{matches.length ? m.log_summary({ count: matches.length, amount: money(sum) }) : app.log.length ? m.no_match() : m.no_entries()}
	</p>
	{#if matches.length > limit}<button type="button" class="button" onclick={showOlder}>{m.show_older()}</button>{/if}
</div>

<style>
	.tools {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-bottom: 18px;
	}
	.filters {
		display: flex;
		gap: 8px;
		margin: 0 -20px;
		/* Room for the focus ring, which would be cut off */
		padding: 4px 20px;
		overflow-x: auto;
		scrollbar-width: none;
	}
	.filters button {
		flex: none;
		min-height: 44px;
		padding: 0 14px;
		border-radius: 12px;
		box-shadow: inset 0 0 0 1px var(--border);
		font-size: 14px;
		font-weight: 500;
	}
	.filters button[aria-pressed='true'] {
		background: var(--primary);
		color: var(--on-primary);
		box-shadow: none;
	}
	.search {
		position: relative;
		color: var(--muted);
	}
	.search :global(svg) {
		position: absolute;
		left: 13px;
		top: 12px;
	}
	.search .field {
		height: 44px;
		padding-left: 42px;
		color: var(--fg);
	}
	.months {
		display: flex;
		flex-direction: column;
		gap: 20px;
	}
	.month {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
	}
	h2 {
		font-size: 17px;
		line-height: 24px;
		font-weight: 600;
	}
	table {
		width: 100%;
		border-collapse: collapse;
	}
	th,
	td {
		padding: 11px 12px;
		border-bottom: 1px solid var(--border);
		text-align: left;
	}
	thead th {
		padding: 10px 12px;
		font-size: 13px;
		line-height: 18px;
		font-weight: 500;
		color: var(--muted);
	}
	tbody th {
		width: 46%;
		font-weight: 400;
	}
	tbody tr {
		position: relative;
	}
	tbody tr:hover {
		background: color-mix(in srgb, var(--fill) 55%, transparent);
	}
	.end {
		text-align: right;
	}
	.difference {
		display: block;
	}
	.entry {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	/* A long title wraps in here, next to the icon instead of below it */
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px 10px;
	}
	.entry button {
		overflow-wrap: anywhere;
	}
	/* The whole row opens the entry, with one real button for the keyboard */
	.entry button::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.entry button:focus-visible {
		outline: none;
	}
	.entry button:focus-visible::after {
		outline: 2px solid var(--fg);
		outline-offset: -2px;
		border-radius: 8px;
	}
	.repeat {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}
	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 18px 0;
	}
	@media (min-width: 900px) {
		.tools {
			flex-direction: row;
			align-items: center;
		}
		.filters {
			margin: 0;
			padding: 3px;
			gap: 2px;
			border-radius: 12px;
			background: var(--fill);
		}
		.filters button {
			min-height: 38px;
			border-radius: 9px;
			box-shadow: none;
			color: var(--muted);
		}
		.filters button[aria-pressed='true'] {
			background: var(--raised);
			color: var(--fg);
			box-shadow: inset 0 0 0 1px var(--control);
		}
		:global(.dark) .filters button[aria-pressed='true'] {
			background: #2b2b2b;
		}
		.search {
			flex: 1;
		}
		.foot {
			padding: 18px 12px;
		}
	}
	.foot.empty {
		justify-content: center;
		padding: 48px 12px;
		text-align: center;
	}
</style>
