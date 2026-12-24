<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { focusInvalid } from '#lib/client/form.ts';
	import type { Write } from '#lib/client/repo.ts';
	import { endOfMonth, monthEndAnchor, today } from '#lib/domain/dates.ts';
	import { newId } from '#lib/domain/ids.ts';
	import type { DataOf, Kind, Vehicle } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';

	let { vehicle, onsaved }: { vehicle?: Vehicle; onsaved: () => void } = $props();

	// svelte-ignore state_referenced_locally
	const original = vehicle ? $state.snapshot(vehicle) : undefined;
	let name = $state(original?.name ?? '');
	let plate = $state(original?.plate ?? '');
	let remind = $state(true);
	let submitted = $state(false);

	async function save(event: SubmitEvent) {
		event.preventDefault();
		submitted = true;
		if (!name.trim()) return focusInvalid(event.currentTarget as HTMLFormElement);
		const id = original?.id ?? newId();
		const writes: Write[] = [{ kind: 'vehicle', id, data: { name: name.trim(), plate: plate.trim().toUpperCase() } }];
		if (!original && remind) {
			const end = endOfMonth(today());
			writes.push({
				kind: 'reminder',
				id: newId(),
				data: {
					vehicleId: id,
					title: m.reminder_odometer_title(),
					action: 'odometer',
					interval: 'monthly',
					anchor: monthEndAnchor(end, 'monthly'),
					next: end,
					time: '18:00',
					push: true,
					note: ''
				}
			});
		}
		if (!(await app.write(writes))) return;
		if (!original) app.selectVehicle(id);
		onsaved();
	}

	async function remove() {
		if (!original || !confirm(m.vehicle_delete_confirm({ name: original.name }))) return;
		const own = [
			...app.entries.map((r) => ({ kind: 'entry' as Kind, ...r })),
			...app.recurring.map((r) => ({ kind: 'recurring' as Kind, ...r })),
			...app.reminders.map((r) => ({ kind: 'reminder' as Kind, ...r }))
		].filter((r) => r.vehicleId === original.id);
		const { id, ...data } = original;
		onsaved();
		await app.remove(
			[{ kind: 'vehicle', id, data }, ...own.map(({ kind, id, ...data }) => ({ kind, id, data: data as DataOf[Kind] }))],
			m.entry_deleted()
		);
	}
</script>

<form onsubmit={save} novalidate>
	<div>
		<label class="label" for="vehicle-name">{m.vehicle_name()}</label>
		<input id="vehicle-name" class="field" maxlength="80" autocomplete="off" placeholder={m.vehicle_name_hint()} bind:value={name} aria-required="true" aria-invalid={submitted && !name.trim()} aria-describedby={submitted && !name.trim() ? 'vehicle-name-error' : undefined} />
		{#if submitted && !name.trim()}<p id="vehicle-name-error" class="error">{m.error_title()}</p>{/if}
	</div>
	<div>
		<label class="label" for="vehicle-plate">{m.vehicle_plate()}</label>
		<input id="vehicle-plate" class="field" maxlength="20" autocomplete="off" autocapitalize="characters" bind:value={plate} />
	</div>
	{#if !original}
		<label class="check"><input type="checkbox" bind:checked={remind} />{m.vehicle_reminder()}</label>
	{/if}
	<footer>
		{#if original}<button type="button" class="button danger" onclick={remove}><Icon name="trash" />{m.delete()}</button>{/if}
		<button type="submit" class="button primary">{original ? m.save_changes() : m.vehicle_add()}</button>
	</footer>
</form>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 12px;
		cursor: pointer;
	}
	.check input {
		flex: none;
		width: 20px;
		height: 20px;
		accent-color: var(--primary);
	}
	footer {
		display: flex;
		gap: 10px;
	}
	footer .primary {
		flex: 1;
		min-height: 48px;
	}
</style>
