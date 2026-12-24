<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { focusInvalid } from '#lib/client/form.ts';
	import { clock, intervalNames, number, sentence, shortDate, weekdayDate } from '#lib/client/format.ts';
	import { INTERVALS, addMonths, endOfMonth, isMonthEnd, monthEndAnchor, today, type Interval } from '#lib/domain/dates.ts';
	import { newId } from '#lib/domain/ids.ts';
	import type { Reminder, ReminderData } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';
	import Logo from './Logo.svelte';
	import Segmented from './Segmented.svelte';
	import Switch from './Switch.svelte';

	let { reminder, onclose }: { reminder?: Reminder; onclose: () => void } = $props();

	// svelte-ignore state_referenced_locally
	const original = reminder ? $state.snapshot(reminder) : undefined;
	let action = $state<ReminderData['action']>(original?.action ?? 'odometer');
	let title = $state(original && original.action === 'none' ? original.title : '');
	let interval = $state<Interval | 'once'>(original ? (original.interval ?? 'once') : 'monthly');
	let date = $state(original?.next ?? endOfMonth(today()));
	let time = $state(original?.time ?? '18:00');
	let push = $state(original?.push ?? true);
	let submitted = $state(false);

	const errors = $derived({
		title: action === 'none' && !title.trim() ? m.error_title() : '',
		date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? '' : m.error_date(),
		time: /^\d{2}:\d{2}/.test(time) ? '' : m.error_time()
	});
	const whenError = $derived([errors.date, errors.time].filter(Boolean).join(' '));
	const monthly = $derived(interval !== 'once' && interval !== 'yearly');
	const day = $derived(
		whenError || !monthly ? '' : isMonthEnd(date) ? m.last_day() : Number(date.slice(8)) > 28 ? m.shorter_months() : ''
	);
	const last = $derived(app.lastReading);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		submitted = true;
		if (Object.values(errors).some(Boolean) || !app.vehicle) return focusInvalid(event.currentTarget as HTMLFormElement);
		const moved = !original || date !== original.next || (original.interval ?? 'once') !== interval;
		const data: ReminderData = {
			vehicleId: original?.vehicleId ?? app.vehicle.id,
			title: action === 'odometer' ? m.reminder_odometer_title() : title.trim(),
			action,
			interval: interval === 'once' ? null : interval,
			anchor: !moved ? original.anchor : interval === 'once' ? date : monthEndAnchor(date, interval),
			next: date,
			time: time.slice(0, 5),
			push,
			note: original?.note ?? ''
		};
		if (!(await app.write([{ kind: 'reminder', id: original?.id ?? newId(), data }]))) return;
		onclose();
		app.notifySaved();
	}

	async function remove() {
		const { id, ...data } = original!;
		onclose();
		await app.remove([{ kind: 'reminder', id, data }], m.reminder_deleted());
	}
</script>

<form onsubmit={save} novalidate>
	<div>
		<span class="label">{m.remind_about()}</span>
		<Segmented
			label={m.remind_about()}
			value={action}
			onchange={(v) => {
				action = v;
				if (!original) {
					interval = v === 'odometer' ? 'monthly' : 'once';
					date = v === 'odometer' ? endOfMonth(today()) : addMonths(today(), 1);
				}
			}}
			options={[{ value: 'odometer' as const, label: m.remind_odometer() }, { value: 'none' as const, label: m.remind_other() }]}
		/>
		{#if action === 'odometer'}<p class="caption muted hint">{m.reminder_odometer_hint()}</p>{/if}
	</div>
	{#if action === 'none'}
		<div>
			<label class="label" for="title">{m.remind_to()}</label>
			<input id="title" class="field" maxlength="200" placeholder={m.remind_to_hint()} bind:value={title} aria-required="true" aria-invalid={submitted && !!errors.title} aria-describedby={submitted && errors.title ? 'title-error' : undefined} />
			{#if submitted && errors.title}<p id="title-error" class="error">{errors.title}</p>{/if}
		</div>
	{/if}
	<div class="repeat">
		<span class="label">{m.repeats()}</span>
		<Segmented
			label={m.repeats()}
			value={interval}
			onchange={(v) => (interval = v)}
			options={[{ value: 'once' as const, label: m.once() }, ...INTERVALS.map((value) => ({ value, label: intervalNames[value]() }))]}
		/>
	</div>
	<div>
		<div class="row">
			<div class="wide">
				<label class="label" for="date">{interval === 'once' ? m.date() : m.next_date()}</label>
				<input id="date" class="field" type="date" bind:value={date} aria-required="true" aria-invalid={submitted && !!errors.date} aria-describedby="when" />
			</div>
			<div>
				<label class="label" for="time">{m.time()}</label>
				<input id="time" class="field" type="time" bind:value={time} aria-required="true" aria-invalid={submitted && !!errors.time} aria-describedby="when" />
			</div>
		</div>
		{#if whenError}
			{#if submitted}<p id="when" class="error">{whenError}</p>{/if}
		{:else}
			<p id="when" class="caption muted hint">
				{sentence(m.reminder_when({ date: weekdayDate(date), time: clock(time.slice(0, 5)) }))}
				{day}
			</p>
		{/if}
	</div>
	<div class="option">
		<span id="push-label"><span class="strong">{m.push_notification()}</span><br /><span class="caption muted">{m.push_hint()}</span></span>
		<Switch labelledby="push-label" checked={push} onchange={(v) => (push = v)} />
	</div>
	{#if push && !whenError}
		<div class="preview" aria-hidden="true">
			<div class="notification">
				<span class="app"><Logo size={24} /></span>
				<span class="text">
					<span class="top">
						<strong>{action === 'odometer' ? m.push_odometer_title() : title || m.remind_to_hint()}</strong>
						<span class="caption muted nowrap">{clock(time.slice(0, 5))}</span>
					</span>
					{#if action === 'none'}
						{m.push_reminder_body({ vehicle: app.vehicle?.name ?? '' })}
					{:else if last}
						{m.push_odometer_body({ vehicle: app.vehicle?.name ?? '', km: number(last.odometer!), date: shortDate(last.date) })}
					{:else}
						{m.push_odometer_body_first({ vehicle: app.vehicle?.name ?? '' })}
					{/if}
				</span>
			</div>
		</div>
	{/if}
	<footer>
		{#if original}<button type="button" class="button danger" onclick={remove}><Icon name="trash" />{m.delete()}</button>{/if}
		<button type="submit" class="button primary">{m.save_reminder()}</button>
	</footer>
</form>

<style>
	form {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.repeat {
		--segment-padding: 8px;
	}
	.hint {
		margin-top: 8px;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
	}
	.row > div {
		flex: 2 1 110px;
		min-width: 0;
	}
	.row > .wide {
		flex: 3 1 150px;
	}
	.option {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
	}
	.preview {
		padding: 16px;
		border-radius: 16px;
		background: var(--fill);
	}
	.notification {
		display: flex;
		gap: 12px;
		padding: 13px 14px;
		border-radius: 14px;
		background: var(--raised);
		box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
	}
	.app {
		--logo-cut: var(--inverse);
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 38px;
		height: 38px;
		border-radius: 9px;
		background: var(--inverse);
		color: var(--inverse-fg);
	}
	.text {
		flex: 1;
		min-width: 0;
		font-size: 14px;
		line-height: 20px;
	}
	.top {
		display: flex;
		justify-content: space-between;
		gap: 8px;
	}
	strong {
		font-weight: 600;
	}
	footer {
		display: flex;
		gap: 10px;
		margin-top: auto;
	}
	footer .primary {
		flex: 1;
		min-height: 48px;
	}
</style>
