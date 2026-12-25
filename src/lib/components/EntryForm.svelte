<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { focusInvalid } from '#lib/client/form.ts';
	import { entryTypeOptions, intervalNames, literUnit, mediumDate, money, number, plain, relativeDay } from '#lib/client/format.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import type { Write } from '#lib/client/repo.ts';
	import { suggestedTags } from '#lib/client/tags.ts';
	import { INTERVALS, addDays, nextOccurrence, today, type Interval } from '#lib/domain/dates.ts';
	import { newId, recurringEntryId } from '#lib/domain/ids.ts';
	import { fuelCost, parseDecimal, parseWhole, pricePerLiter, toCents, toMilliliters } from '#lib/domain/numbers.ts';
	import { tanks } from '#lib/domain/stats.ts';
	import type { Entry, EntryData, EntryType } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';
	import Segmented from './Segmented.svelte';
	import Switch from './Switch.svelte';
	import TagInput from './TagInput.svelte';

	let { entry, initialType, onclose }: { entry?: Entry; initialType: EntryType; onclose: () => void } = $props();

	// The form works on a copy: a sync in the background must not change what is being typed
	// svelte-ignore state_referenced_locally
	const original = entry ? $state.snapshot(entry) : undefined;
	const originalPrice = original?.cost && original.fuel ? plain(pricePerLiter(original.cost, original.fuel), 3) : '';

	// svelte-ignore state_referenced_locally
	let type = $state<EntryType>(original?.type ?? initialType);
	let date = $state(original?.date ?? today());
	let odometer = $state(original?.odometer ? number(original.odometer) : '');
	let title = $state(original?.title ?? '');
	let cost = $state(original?.cost != null ? plain(original.cost / 100, 2) : '');
	let fuel = $state(original?.fuel ? plain(original.fuel / 1000, 2) : '');
	let price = $state(originalPrice);
	let fullTank = $state(original ? original.fullTank : true);
	let missedFueling = $state(original?.missedFueling ?? false);
	let tags = $state<string[]>(original?.tags ?? []);
	let note = $state(original?.note ?? '');
	let repeat = $state<Interval | 'once'>('once');

	let submitted = $state(false);
	let saving = $state(false);
	let tagInput = $state<TagInput>();

	const vehicle = $derived(app.vehicles.find((v) => v.id === original?.vehicleId) ?? app.vehicle);
	const others = $derived(app.entries.filter((e) => e.vehicleId === vehicle?.id && e.id !== original?.id));
	const km = $derived(parseWhole(odometer));
	const ml = $derived(toMilliliters(parseDecimal(fuel) ?? 0));
	const pricePaid = $derived(parseDecimal(price));
	const fuelTotal = $derived.by(() => {
		// Untouched numbers keep the exact amount that was paid, which a rounded price can't reproduce
		if (original?.type === 'fuel' && price === originalPrice && ml === original.fuel) return original.cost ?? 0;
		return pricePaid === null ? 0 : fuelCost(ml, pricePaid);
	});

	/** Only put on the page after a first try to save: even a hidden text would be read out with its field. */
	const errors = $derived({
		date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? '' : m.error_date(),
		// Only an odometer reading needs the kilometers
		odometer: type !== 'cost' && (odometer.trim() || type === 'odometer') && km === null ? m.error_odometer() : '',
		title: (type === 'service' || type === 'cost') && !title.trim() ? m.error_title() : '',
		cost: (type === 'service' || type === 'cost') && parseDecimal(cost) === null ? m.error_amount({ example: plain(189.9, 2) }) : '',
		fuel: type === 'fuel' && ml <= 0 ? m.error_liters({ example: plain(40.39, 2) }) : '',
		price: type === 'fuel' && pricePaid === null ? m.error_amount({ example: plain(1.759, 3) }) : ''
	});
	const valid = $derived(Object.values(errors).every((e) => !e));

	/** Compares with the readings before and after this date, so entering an old one is fine too. */
	const doubt = $derived.by(() => {
		if (km === null || type === 'cost') return '';
		let before: Entry | undefined;
		let after: Entry | undefined;
		for (const e of others) {
			if (!e.odometer) continue;
			if (e.date <= date && (!before || e.odometer > before.odometer!)) before = e;
			if (e.date > date && (!after || e.odometer < after.odometer!)) after = e;
		}
		if (before && km < before.odometer!) return m.odo_low({ km: number(before.odometer!), date: mediumDate(before.date) });
		if (after && km > after.odometer!) return m.odo_high({ km: number(after.odometer!), date: mediumDate(after.date) });
		return '';
	});

	const last = $derived.by(() => {
		let best: Entry | undefined;
		for (const e of others) if (e.odometer && e.date <= date && (!best || e.odometer > best.odometer!)) best = e;
		return best;
	});

	const consumption = $derived.by(() => {
		if (!fullTank) return m.not_full();
		if (type !== 'fuel' || !km || ml <= 0) return m.not_enough();
		const draft = { ...build(), id: '#draft' };
		const tank = tanks([...others, draft]).find((t) => t.id === '#draft');
		return tank ? `${number(tank.ml / 10 / tank.km, 1)} ${literUnit}/100 km` : m.not_enough();
	});

	const upcoming = $derived(repeat === 'once' || errors.date ? '' : date > today() ? date : nextOccurrence(date, repeat, date));

	function build(): EntryData {
		const costs = type === 'service' || type === 'cost';
		return {
			vehicleId: vehicle!.id,
			type,
			date,
			title: costs ? title.trim() : '',
			odometer: type === 'cost' ? null : km || null,
			fuel: type === 'fuel' ? ml : null,
			cost: type === 'fuel' ? fuelTotal : costs ? toCents(parseDecimal(cost) ?? 0) : null,
			fullTank: type === 'fuel' && fullTank,
			missedFueling: type === 'fuel' && missedFueling,
			tags: costs ? tags : [],
			note: note.trim(),
			recurringId: original?.recurringId ?? null
		};
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		tagInput?.commit();
		submitted = true;
		if (!valid || saving) {
			focusInvalid(event.currentTarget as HTMLFormElement);
			return;
		}
		saving = true;
		const data = build();
		const writes: Write[] = [];
		if (type === 'cost' && repeat !== 'once') {
			const recurringId = newId();
			writes.push({
				kind: 'recurring',
				id: recurringId,
				data: {
					vehicleId: data.vehicleId,
					title: data.title,
					cost: data.cost!,
					tags: data.tags,
					note: data.note,
					interval: repeat,
					anchor: date,
					next: date > today() ? date : nextOccurrence(date, repeat, date)
				}
			});
			// A first date in the future is added by the server when it comes
			if (original) writes.push({ kind: 'entry', id: original.id, data: { ...data, recurringId } });
			else if (date <= today()) writes.push({ kind: 'entry', id: recurringEntryId(recurringId, date), data: { ...data, recurringId } });
		} else {
			writes.push({ kind: 'entry', id: original?.id ?? newId(), data });
		}
		if (type === 'odometer' && !original) {
			// A reading from three days before counts, so nobody is reminded of what they just did
			for (const r of app.reminders) {
				if (r.action === 'odometer' && r.vehicleId === data.vehicleId && r.next && r.next <= addDays(date, 3)) {
					writes.push(app.doneWrite(r, date));
				}
			}
		}
		const ok = await app.write(writes);
		saving = false;
		if (!ok) return;
		onclose();
		app.notifySaved();
	}

	async function remove() {
		const { id, ...data } = original!;
		onclose();
		await app.remove([{ kind: 'entry', id, data }], m.entry_deleted());
	}
</script>

<form onsubmit={save} novalidate>
	{#if !original}
		<div class="types">
			<Segmented
				label={m.entry_type()}
				value={type}
				onchange={(v) => {
					type = v;
					submitted = false;
				}}
				options={entryTypeOptions()}
			/>
		</div>
	{/if}

	{#if type === 'odometer'}
		<div class="reading">
			<span class="big">{km === null ? '–' : number(km)} <small>km</small></span>
			<span class="muted">
				{#if last && km !== null && km >= last.odometer!}
					{m.odo_diff({ km: number(km - last.odometer!), date: relativeDay(last.date) })}
				{:else if last}
					{number(last.odometer!)} km, {relativeDay(last.date)}
				{:else}
					{m.odo_first()}
				{/if}
			</span>
		</div>
	{/if}

	{#if type === 'service' || type === 'cost'}
		<div>
			<label class="label" for="title">{type === 'cost' ? m.what_for() : m.what_done()}</label>
			<input
				id="title"
				class="field"
				maxlength="200"
				placeholder={type === 'cost' ? m.what_for_hint() : m.what_done_hint()}
				bind:value={title}
				aria-required="true"
				aria-invalid={submitted && !!errors.title}
				aria-describedby="title-error"
			/>
			<p id="title-error" class="error" hidden={!submitted || !errors.title}>{submitted ? errors.title : ''}</p>
		</div>
	{/if}

	<div class="row">
		<div>
			<label class="label" for="date">{m.date()}</label>
			<input id="date" class="field" type="date" required bind:value={date} aria-invalid={submitted && !!errors.date} aria-describedby="date-error" />
			<p id="date-error" class="error" hidden={!submitted || !errors.date}>{submitted ? errors.date : ''}</p>
		</div>
		{#if type !== 'cost'}
			<div>
				<label class="label" for="odometer">{m.odometer()}</label>
				<div class="unit">
					<!-- svelte-ignore a11y_autofocus -->
					<input
						id="odometer"
						class="field num"
						inputmode="numeric"
						autocomplete="off"
						autofocus={!original && type === 'odometer'}
						bind:value={odometer}
						onblur={() => {
							if (km !== null) odometer = number(km);
						}}
						aria-invalid={submitted && !!errors.odometer}
						aria-required={type === 'odometer'}
						aria-describedby="odometer-unit odometer-error odometer-doubt"
					/>
					<span id="odometer-unit">km</span>
				</div>
				<p id="odometer-error" class="error" hidden={!submitted || !errors.odometer}>{submitted ? errors.odometer : ''}</p>
			</div>
		{/if}
		{#if type === 'service' || type === 'cost'}
			<div>
				<label class="label" for="cost">{m.cost()}</label>
				<div class="unit">
					<input id="cost" class="field num" inputmode="decimal" autocomplete="off" bind:value={cost} aria-invalid={submitted && !!errors.cost} aria-required="true" aria-describedby="cost-unit cost-error" />
					<span id="cost-unit">€</span>
				</div>
				<p id="cost-error" class="error" hidden={!submitted || !errors.cost}>{submitted ? errors.cost : ''}</p>
			</div>
		{/if}
	</div>

	<p id="odometer-doubt" class="doubt" role="status" hidden={!doubt}>{doubt}</p>

	{#if type === 'fuel'}
		<div class="row">
			<div>
				<label class="label" for="fuel">{m.liters()}</label>
				<div class="unit">
					<input id="fuel" class="field num" inputmode="decimal" autocomplete="off" bind:value={fuel} aria-invalid={submitted && !!errors.fuel} aria-required="true" aria-describedby="fuel-unit fuel-error" />
					<span id="fuel-unit">{literUnit}</span>
				</div>
				<p id="fuel-error" class="error" hidden={!submitted || !errors.fuel}>{submitted ? errors.fuel : ''}</p>
			</div>
			<div>
				<label class="label" for="price">{m.price_per_liter()}</label>
				<div class="unit">
					<input id="price" class="field num" inputmode="decimal" autocomplete="off" bind:value={price} aria-invalid={submitted && !!errors.price} aria-required="true" aria-describedby="price-unit price-error" />
					<span id="price-unit">€</span>
				</div>
				<p id="price-error" class="error" hidden={!submitted || !errors.price}>{submitted ? errors.price : ''}</p>
			</div>
		</div>
		<div class="result">
			<span><span class="caption muted">{m.total()}</span><output class="amount num">{money(fuelTotal)}</output></span>
			<span class="end"><span class="caption muted">{m.since_full()}</span><output class="strong">{consumption}</output></span>
		</div>
		<div class="option">
			<span id="full-label"><span class="strong">{m.filled_full()}</span><br /><span class="caption muted">{m.filled_full_hint()}</span></span>
			<Switch labelledby="full-label" checked={fullTank} onchange={(v) => (fullTank = v)} />
		</div>
		<label class="missed"><input type="checkbox" bind:checked={missedFueling} />{m.missed()}</label>
	{/if}

	{#if type === 'service' || type === 'cost'}
		<TagInput bind:this={tagInput} bind:tags suggestions={suggestedTags(type, app.entries)} />
	{/if}

	{#if type === 'cost'}
		{#if original?.recurringId && app.recurring.some((r) => r.id === original.recurringId)}
			<div class="option">
				<span><span class="strong">{m.part_of_recurring()}</span></span>
				<button type="button" class="button" onclick={() => openPanel({ name: 'recurring', id: original.recurringId! })}>{m.edit()}</button>
			</div>
		{:else}
			<div class="repeat">
				<span class="label">{m.repeats()}</span>
				<Segmented
					label={m.repeats()}
					value={repeat}
					onchange={(v) => (repeat = v)}
					options={[{ value: 'once' as const, label: m.once() }, ...INTERVALS.map((value) => ({ value, label: intervalNames[value]() }))]}
				/>
				<p class="caption muted">
					{#if !upcoming}{m.repeat_hint()}{:else if date > today()}{m.repeat_first({ date: mediumDate(upcoming) })}{:else}{m.repeat_next({ date: mediumDate(upcoming) })}{/if}
				</p>
			</div>
		{/if}
	{/if}

	<div>
		<label class="label" for="note">{m.note()}</label>
		<textarea id="note" class="field" maxlength="5000" bind:value={note}></textarea>
	</div>

	<footer>
		{#if original}
			<button type="button" class="button danger" onclick={remove}><Icon name="trash" />{m.delete()}</button>
		{/if}
		<button type="submit" class="button primary" disabled={saving}>{original ? m.save_changes() : m.save()}</button>
	</footer>
</form>

<style>
	form {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.types,
	.repeat {
		--segment-padding: 8px;
	}
	.repeat p {
		margin-top: 8px;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 12px;
	}
	.row > div {
		flex: 1 1 140px;
		min-width: 0;
	}
	.unit {
		position: relative;
	}
	.unit span {
		position: absolute;
		right: 14px;
		top: 13px;
		color: var(--muted);
		pointer-events: none;
	}
	.unit .field {
		padding-right: 40px;
	}
	.reading {
		padding: 16px 18px;
		border-radius: 14px;
		background: var(--fill);
	}
	.big {
		display: block;
		font-size: 44px;
		line-height: 52px;
		font-weight: 500;
		letter-spacing: -0.02em;
	}
	.big small {
		font-size: 20px;
		font-weight: 400;
		letter-spacing: 0;
		color: var(--muted);
	}
	.doubt {
		padding: 10px 12px;
		border-radius: 10px;
		background: var(--warn-soft);
		color: var(--warn);
		font-size: 13px;
		line-height: 18px;
	}
	.result {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		padding: 14px 16px;
		border-radius: 12px;
		background: var(--fill);
	}
	.result > span {
		display: flex;
		flex-direction: column;
	}
	.result .end {
		align-items: flex-end;
		text-align: right;
	}
	.amount {
		font-size: 26px;
		line-height: 32px;
		font-weight: 500;
	}
	.option {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 16px;
		min-height: 44px;
	}
	.missed {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 32px;
		cursor: pointer;
	}
	.missed input {
		width: 20px;
		height: 20px;
		accent-color: var(--primary);
	}
	footer {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: auto;
		padding-top: 4px;
	}
	footer .primary {
		flex: 1;
		min-height: 48px;
	}
</style>
