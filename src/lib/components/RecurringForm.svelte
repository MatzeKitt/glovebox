<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { focusInvalid } from '#lib/client/form.ts';
	import { intervalNames, mediumDate, plain } from '#lib/client/format.ts';
	import { suggestedTags } from '#lib/client/tags.ts';
	import { INTERVALS } from '#lib/domain/dates.ts';
	import { parseDecimal, toCents } from '#lib/domain/numbers.ts';
	import type { Recurring } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Segmented from './Segmented.svelte';
	import TagInput from './TagInput.svelte';

	let { recurring, onclose }: { recurring: Recurring; onclose: () => void } = $props();

	// svelte-ignore state_referenced_locally
	const { id, ...original } = $state.snapshot(recurring);
	let title = $state(original.title);
	let cost = $state(plain(original.cost / 100, 2));
	let interval = $state(original.interval);
	let next = $state(original.next);
	let tags = $state<string[]>(original.tags);
	let note = $state(original.note);
	let submitted = $state(false);
	let tagInput: TagInput;

	const errors = $derived({
		title: title.trim() ? '' : m.error_title(),
		cost: parseDecimal(cost) === null ? m.error_amount({ example: plain(54.9, 2) }) : '',
		next: /^\d{4}-\d{2}-\d{2}$/.test(next) ? '' : m.error_date()
	});

	async function save(event: SubmitEvent) {
		event.preventDefault();
		tagInput.commit();
		submitted = true;
		if (Object.values(errors).some(Boolean)) return focusInvalid(event.currentTarget as HTMLFormElement);
		const moved = next !== original.next || interval !== original.interval;
		const data = {
			...original,
			title: title.trim(),
			cost: toCents(parseDecimal(cost)!),
			interval,
			next,
			// Dates are counted from here. Keeping it preserves the 31st across shorter months
			anchor: moved ? next : original.anchor,
			tags,
			note: note.trim()
		};
		if (!(await app.write([{ kind: 'recurring', id, data }]))) return;
		onclose();
		app.notifySaved();
	}

	async function stop() {
		onclose();
		await app.remove([{ kind: 'recurring', id, data: original }], m.recurring_deleted());
	}
</script>

<form onsubmit={save} novalidate>
	<div>
		<label class="label" for="title">{m.what_for()}</label>
		<input id="title" class="field" maxlength="200" bind:value={title} aria-required="true" aria-invalid={submitted && !!errors.title} aria-describedby={submitted && errors.title ? 'title-error' : undefined} />
		{#if submitted && errors.title}<p id="title-error" class="error">{errors.title}</p>{/if}
	</div>
	<div class="row">
		<div>
			<label class="label" for="cost">{m.cost()} (€)</label>
			<input id="cost" class="field num" inputmode="decimal" bind:value={cost} aria-required="true" aria-invalid={submitted && !!errors.cost} aria-describedby={submitted && errors.cost ? 'cost-error' : undefined} />
			{#if submitted && errors.cost}<p id="cost-error" class="error">{errors.cost}</p>{/if}
		</div>
		<div>
			<label class="label" for="next">{m.next_date()}</label>
			<input id="next" class="field" type="date" bind:value={next} aria-required="true" aria-invalid={submitted && !!errors.next} aria-describedby={submitted && errors.next ? 'next-error' : undefined} />
			{#if submitted && errors.next}<p id="next-error" class="error">{errors.next}</p>{/if}
		</div>
	</div>
	<div class="repeat">
		<span class="label">{m.repeats()}</span>
		<Segmented label={m.repeats()} value={interval} onchange={(v) => (interval = v)} options={INTERVALS.map((value) => ({ value, label: intervalNames[value]() }))} />
		{#if !errors.next}<p class="caption muted">{m.repeat_next({ date: mediumDate(next) })}</p>{/if}
	</div>
	<TagInput bind:this={tagInput} bind:tags suggestions={suggestedTags('cost', app.entries)} />
	<div>
		<label class="label" for="note">{m.note()}</label>
		<textarea id="note" class="field" maxlength="5000" bind:value={note}></textarea>
	</div>
	<p class="caption muted end">{m.recurring_delete_hint()}</p>
	<footer>
		<button type="button" class="button danger" onclick={stop}>{m.recurring_stop()}</button>
		<button type="submit" class="button primary">{m.save_changes()}</button>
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
	.end {
		margin-top: auto;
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
