<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { intervalLower, intervalNames, mediumDate, money, sentence, untilDay } from '#lib/client/format.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import PushDevices from '#lib/components/PushDevices.svelte';
	import { today } from '#lib/domain/dates.ts';
	import type { Reminder } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	let heading: HTMLElement;

	const due = (r: Reminder) => r.next! <= today();

	function done(r: Reminder) {
		// Its button is about to disappear
		heading.focus({ preventScroll: true });
		void app.completeReminder(r);
	}
</script>

<PageHead title={m.nav_reminders()} text={m.reminders_text()}>
	{#snippet action()}
		<button type="button" class="button primary" onclick={() => openPanel({ name: 'reminder' })}><Icon name="plus" />{m.add_reminder()}</button>
	{/snippet}
</PageHead>

<div class="grid">
	<section>
		<h2 bind:this={heading} class="heading" tabindex="-1">{m.your_reminders()}</h2>
		{#if app.vehicleReminders.length}
			<ul>
				{#each app.vehicleReminders as r (r.id)}
					<li>
						<button type="button" class="row" onclick={() => openPanel({ name: 'reminder', id: r.id })}>
							<span class={{ muted: !r.push }}><Icon name="bell" /></span>
							<span class="text">
								<span id="reminder-{r.id}" class="strong">{r.title}</span>
								<span class="caption muted">{[mediumDate(r.next!), r.interval ? intervalLower[r.interval]() : '', r.push ? '' : m.in_app_only()].filter(Boolean).join(', ')}</span>
							</span>
							{#if !due(r)}<span class="caption muted nowrap">{untilDay(r.next!)}</span>{/if}
						</button>
						{#if due(r)}
							{#if r.action === 'odometer'}
								<button type="button" class="button" onclick={() => openPanel({ name: 'entry', type: 'odometer' })}>{m.update_reading()}</button>
							{:else}
								<button type="button" class="button" aria-describedby="reminder-{r.id}" onclick={() => done(r)}><Icon name="check" size={18} />{m.done()}</button>
							{/if}
							<p class="due caption">{sentence(untilDay(r.next!))}</p>
						{/if}
					</li>
				{/each}
			</ul>
		{:else}
			<p class="muted">{m.no_reminders()}</p>
		{/if}
	</section>
	<section>
		<h2 class="heading">{m.recurring_costs()}</h2>
		<p class="muted">{app.vehicleRecurring.length ? m.recurring_text() : m.no_recurring()}</p>
		<ul>
			{#each app.vehicleRecurring as r (r.id)}
				<li>
					<button type="button" class="row" onclick={() => openPanel({ name: 'recurring', id: r.id })}>
						<span class="cost"><Icon name="repeat" /></span>
						<span class="text">
							<span class="strong">{r.title}</span>
							<span class="caption muted">{m.next_on({ interval: intervalNames[r.interval](), date: mediumDate(r.next) })}</span>
						</span>
						<span class="strong num">{money(r.cost)}</span>
					</button>
				</li>
			{/each}
		</ul>
	</section>
	<PushDevices />
</div>

<style>
	.grid {
		display: grid;
		gap: 32px;
	}
	section {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
	}
	ul {
		margin: 0 -10px;
	}
	li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0 8px;
	}
	.row {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 14px;
		min-height: 62px;
		padding: 9px 10px;
		border-radius: 12px;
	}
	.row:hover {
		background: var(--fill);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.cost {
		color: var(--cost);
	}
	.due {
		flex-basis: 100%;
		padding: 0 10px 8px 44px;
		color: var(--warn);
		font-weight: 500;
	}
	@media (min-width: 900px) {
		.grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 40px 56px;
			align-items: start;
		}
	}
</style>
