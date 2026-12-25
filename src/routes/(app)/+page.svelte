<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { intervalLower, money, monthName, number, relativeDay, sentence, smartDate, untilDay } from '#lib/client/format.ts';
	import { overview } from '#lib/client/overview.svelte.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import DistanceStrip from '#lib/components/DistanceStrip.svelte';
	import EntryList from '#lib/components/EntryList.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import TypeIcon from '#lib/components/TypeIcon.svelte';
	import { addMonths, today } from '#lib/domain/dates.ts';
	import { computeStats, total, type Period } from '#lib/domain/stats.ts';
	import { m } from '#lib/paraglide/messages.js';

	const month = $derived(today().slice(0, 7));
	const stats = $derived(computeStats(app.log, today()));
	const find = (list: Period[], key: string): Period =>
		list.find((p) => p.key === key) ?? { key, fuel: 0, service: 0, cost: 0, km: 0, consumption: null, active: false };
	const months = $derived(Array.from({ length: 12 }, (_, i) => find(stats.months, addMonths(`${month}-01`, i - 11).slice(0, 7))));
	const yearly = $derived(overview.period === 'year');
	const year = $derived(Number(month.slice(0, 4)));
	const current = $derived(yearly ? find(stats.years, String(year)) : months[11]);
	const previous = $derived(yearly ? find(stats.years, String(year - 1)) : months[10]);
	const periodName = (p: Period) => (yearly ? p.key : monthName(`${p.key}-15`));
	const previousText = $derived(m.last_period_was({ period: periodName(previous), amount: money(total(previous)) }));
	const parts = $derived(
		(
			[
				['fuel', m.type_fuel()],
				['service', m.type_service()],
				['cost', m.type_cost()]
			] as const
		).map(([type, label]) => ({ type, label, value: current[type] }))
	);

	const upcoming = $derived(
		[
			...app.vehicleReminders.map((r) => ({
				key: r.id,
				date: r.next!,
				title: r.title,
				detail: r.interval ? intervalLower[r.interval]() : '',
				icon: r.action === 'odometer' ? ('odometer' as const) : ('reminder' as const),
				end: untilDay(r.next!),
				open: () => (r.action === 'odometer' && r.next! <= today() ? openPanel({ name: 'entry', type: 'odometer' }) : openPanel({ name: 'reminder', id: r.id }))
			})),
			...app.vehicleRecurring.map((r) => ({
				key: r.id,
				date: r.next,
				title: r.title,
				detail: `${intervalLower[r.interval]()}, ${m.added_for_you()}`,
				icon: 'cost' as const,
				end: money(r.cost),
				open: () => openPanel({ name: 'recurring', id: r.id })
			}))
		].sort((a, b) => (a.date < b.date ? -1 : 1))
	);
	const next = $derived(upcoming.find((u) => u.icon !== 'cost'));
</script>

<PageHead title={app.vehicle!.name} text={next ? m.next_up({ title: next.title, when: untilDay(next.date) }) : m.all_quiet()}>
	{#snippet action()}
		<button type="button" class="button primary wide" onclick={() => openPanel({ name: 'entry' })}><Icon name="plus" />{m.add_entry()}</button>
	{/snippet}
</PageHead>

<div class="grid cards">
	<section class="card odometer">
		<h2 class="subheading wide">{m.odometer()}</h2>
		<div class="reading">
			<div class="figure">
				<span class="big">{app.lastReading ? number(app.lastReading.odometer!) : '–'} <small>km</small></span>
				<span class="muted">{app.lastReading ? m.read_on({ when: relativeDay(app.lastReading.date) }) : m.no_reading()}</span>
			</div>
			<button type="button" class="button narrow" aria-label={m.update_reading()} onclick={() => openPanel({ name: 'entry', type: 'odometer' })}>{m.update()}</button>
		</div>
		<DistanceStrip {months} />
		<div class="foot wide">
			<span class="muted">{yearly ? m.km_this_year({ km: number(current.km), year }) : m.km_this_month({ km: number(current.km), month: periodName(current) })}</span>
			<button type="button" class="button" onclick={() => openPanel({ name: 'entry', type: 'odometer' })}>{m.update_reading()}</button>
		</div>
	</section>

	<section class="card costs">
		<div class="head">
			<h2 class="subheading">{m.period_so_far({ period: periodName(current) })}</h2>
			<a class="more wide" href="/statistics">{m.all_statistics()}</a>
			<span class="caption muted num narrow">{previousText}</span>
		</div>
		<div class="figure">
			<span class="big num">{money(total(current))}</span>
			<span class="muted num wide">{previousText}</span>
		</div>
		<div class="split" aria-hidden="true">
			{#each parts as p (p.type)}{#if p.value > 0}<i style:flex-grow={p.value} style:background="var(--{p.type})"></i>{/if}{/each}
			{#if !total(current)}<i style:flex-grow={1} style:background="var(--fill)"></i>{/if}
		</div>
		<ul>
			{#each parts as p (p.type)}
				<li><i style:background="var(--{p.type})"></i><span>{p.label}</span><span class="num">{money(p.value)}</span></li>
			{/each}
		</ul>
	</section>
</div>

<div class="grid lists">
	<section>
		<div class="head">
			<h2 class="heading">{m.latest_entries()}</h2>
			{#if app.log.length}<a class="more" href="/log">{m.open_log()}</a>{/if}
		</div>
		{#if app.log.length}<EntryList entries={app.log.slice(0, 4)} />{:else}<p class="muted">{m.no_entries()}</p>{/if}
	</section>
	<section>
		<div class="head">
			<h2 class="heading">{m.coming_up()}</h2>
			<a class="more" href="/reminders">{m.nav_reminders()}</a>
		</div>
		{#if upcoming.length}
			<ul class="upcoming">
				{#each upcoming.slice(0, 4) as u (u.key)}
					<li>
						<button type="button" onclick={u.open}>
							<TypeIcon type={u.icon} />
							<span class="text">
								<span class="strong">{u.title}</span>
								<span class="caption muted">{sentence([smartDate(u.date), u.detail].filter(Boolean).join(', '))}</span>
							</span>
							<span class={['num nowrap', { late: u.date < today(), strong: u.icon === 'cost', muted: u.icon !== 'cost' && u.date >= today() }]}>{u.end}</span>
						</button>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">{m.nothing_coming()}</p>
		{/if}
	</section>
</div>

<style>
	.grid {
		display: grid;
		gap: 26px;
	}
	.cards {
		margin-bottom: 26px;
	}
	.card {
		padding: 18px;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	/* On the phone, the reading stands on the page itself */
	.odometer {
		padding: 0;
		border: 0;
		gap: 18px;
	}
	.reading {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 12px;
	}
	.figure {
		display: flex;
		flex-direction: column;
	}
	.big {
		font-size: 42px;
		line-height: 50px;
		font-weight: 500;
		letter-spacing: -0.02em;
		white-space: nowrap;
	}
	.odometer .big {
		font-size: clamp(40px, 13vw, 52px);
		line-height: 58px;
	}
	.big small {
		font-size: 20px;
		font-weight: 400;
		letter-spacing: 0;
		color: var(--muted);
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
	}
	.more {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		color: var(--muted);
		font-size: 14px;
		font-weight: 500;
	}
	.more:hover {
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.split {
		display: flex;
		gap: 2px;
		height: 8px;
	}
	.split i {
		flex-basis: 0;
		min-width: 4px;
		border-radius: 4px;
	}
	.costs li {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 30px;
	}
	.costs li i {
		width: 10px;
		height: 10px;
		border-radius: 3px;
	}
	.costs li span:first-of-type {
		flex: 1;
	}
	.lists section {
		min-width: 0;
	}
	.upcoming {
		margin: 0 -8px;
	}
	.upcoming button {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 60px;
		padding: 9px 8px;
		border-radius: 12px;
	}
	.upcoming button:hover {
		background: var(--fill);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.late {
		color: var(--warn);
		font-weight: 500;
	}
	@media (max-width: 899px) {
		.wide,
		:global(.button.wide) {
			display: none;
		}
	}
	@media (min-width: 900px) {
		.narrow {
			display: none;
		}
		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 20px;
		}
		.lists {
			gap: 44px;
			padding: 0 4px;
		}
		.card,
		.odometer {
			padding: 24px;
			border: 1px solid var(--border);
			gap: 20px;
		}
		.big,
		.odometer .big {
			font-size: 48px;
			line-height: 56px;
		}
		.figure {
			flex-direction: row;
			flex-wrap: wrap;
			align-items: baseline;
			gap: 4px 14px;
		}
		.card .head {
			min-height: 22px;
		}
		.card .more {
			min-height: 22px;
		}
		.foot {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: 8px;
			margin-top: auto;
		}
	}
</style>
