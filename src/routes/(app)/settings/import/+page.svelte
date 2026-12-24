<script lang="ts">
	import { tick } from 'svelte';
	import Papa from 'papaparse';
	import { app, HttpError } from '#lib/client/app.svelte.ts';
	import type { Write } from '#lib/client/repo.ts';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import Segmented from '#lib/components/Segmented.svelte';
	import { newId } from '#lib/domain/ids.ts';
	import { GROUPS, contentIds, convert, dateOrder, detectGroup, isByMileage, type Group, type ImportedVehicle } from '#lib/domain/lubelogger.ts';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import { m } from '#lib/paraglide/messages.js';

	interface CsvFile {
		name: string;
		rows: Record<string, unknown>[];
		group: Group | '';
		/** Service, repair, and upgrade files have the same columns, so only the person knows. */
		ask: boolean;
	}

	let step = $state<1 | 2 | 3>(1);
	let stage: HTMLElement;
	const stepNames = [m.step_connect(), m.step_review(), m.step_done()];
	let source = $state<'server' | 'files'>('server');
	let address = $state('');
	let key = $state('');
	let files = $state<CsvFile[]>([]);
	let problem = $state('');
	let busy = $state(false);
	let vehicles = $state.raw<ImportedVehicle[]>([]);
	let targets = $state<Record<string, string>>({});
	let skipped = $state<Group[]>([]);
	let imported = $state(0);

	const groupTags: Partial<Record<Group, string>> = {
		service: m.tag_maintenance(),
		repair: m.tag_repair(),
		upgrade: m.tag_upgrade(),
		tax: m.tag_tax()
	};
	const rows: { group: Group; name: string; becomes: string }[] = [
		{ group: 'odometer', name: m.g_odometer(), becomes: m.type_odometer() },
		{ group: 'fuel', name: m.g_fuel(), becomes: m.type_fuel() },
		{ group: 'service', name: m.g_service(), becomes: m.type_service() },
		{ group: 'repair', name: m.g_repair(), becomes: m.type_service() },
		{ group: 'upgrade', name: m.g_upgrade(), becomes: m.type_service() },
		{ group: 'tax', name: m.g_tax(), becomes: m.type_cost() },
		{ group: 'reminder', name: m.g_reminder(), becomes: m.nav_reminders() }
	];
	const problems: Record<string, () => string> = {
		unreachable: m.err_unreachable,
		denied: m.err_denied,
		unexpected: m.err_unexpected,
		invalid: m.err_invalid,
		offline: m.err_offline,
		empty: m.err_empty
	};

	/** Everything that was ever imported, deleted records included: what was thrown away stays away. */
	let known = $state.raw<Set<string>>(new Set());
	const isKnown = (group: Group, id: string) => known.has(`${group === 'reminder' ? 'reminder' : 'entry'}/${id}`);

	const fresh = $derived(
		vehicles
			.filter((v) => targets[v.id] !== 'skip')
			.flatMap((v) => v.records.filter((r) => !skipped.includes(r.group) && !isKnown(r.group, r.id)).map((r) => ({ vehicle: v, record: r })))
	);
	const count = (group: Group) => vehicles.reduce((a, v) => a + v.records.filter((r) => r.group === group).length, 0);
	const countNew = (group: Group) => vehicles.reduce((a, v) => a + v.records.filter((r) => r.group === group && !isKnown(group, r.id)).length, 0);
	const unusable = $derived(vehicles.reduce((a, v) => a + v.skipped, 0));
	const byMileage = $derived(vehicles.reduce((a, v) => a + v.byMileage, 0));

	/** Each step replaces the one before, along with the button that was just pressed. */
	async function goTo(next: typeof step) {
		step = next;
		await tick();
		stage.focus();
	}

	async function review(found: ImportedVehicle[]) {
		if (!found.length) {
			problem = 'empty';
			return;
		}
		known = new Set(await app.db!.records.toCollection().primaryKeys());
		const plate = (s: string) => s.replace(/[\s-]/g, '').toUpperCase();
		targets = Object.fromEntries(
			found.map((v) => {
				const same = app.vehicles.find((x) => x.id === v.id) ?? app.vehicles.find((x) => x.plate && plate(x.plate) === plate(v.plate));
				return [v.id, same?.id ?? (source === 'files' && app.vehicle ? app.vehicle.id : 'new')];
			})
		);
		vehicles = found;
		await goTo(2);
	}

	async function check(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		problem = '';
		busy = true;
		try {
			if (source === 'files') await review(fromFiles());
			else {
				const found = await app.request('/api/import/lubelogger', { method: 'POST', body: JSON.stringify({ address: address.trim(), key: key.trim(), tags: groupTags }) });
				await review(found as ImportedVehicle[]);
				key = '';
			}
		} catch (error) {
			problem = !(error instanceof HttpError) ? 'unexpected' : error.status === 0 ? 'offline' : error.status === 400 ? 'invalid' : error.reason || 'unexpected';
		} finally {
			busy = false;
		}
	}

	async function read(list: FileList | null) {
		problem = '';
		const next: CsvFile[] = [];
		for (const file of list ?? []) {
			const { data, meta } = Papa.parse<Record<string, unknown>>(await file.text(), { header: true, skipEmptyLines: 'greedy' });
			const headers = (meta.fields ?? []).map((h) => h.trim().toLowerCase());
			const usable = data.length > 0 && (headers.includes('date') || headers.includes('duedate'));
			const group = usable ? detectGroup(headers) : null;
			next.push({ name: file.name, rows: usable ? data : [], group: group ?? '', ask: usable && !group });
		}
		files = next;
	}

	const filesReady = $derived(files.some((f) => f.rows.length) && files.every((f) => !f.rows.length || f.group));

	function fromFiles(): ImportedVehicle[] {
		const vehicle: ImportedVehicle = { id: 'files', name: 'LubeLogger', plate: '', records: [], skipped: 0, byMileage: 0 };
		for (const { rows, group } of files) {
			if (!group || !rows.length) continue;
			const dates = rows.map((r) => String(Object.entries(r).find(([k]) => /^(due)?date$/i.test(k.trim()))?.[1] ?? ''));
			const order = dateOrder(dates, getLocale() === 'de' ? 'dmy' : 'mdy');
			const ids = contentIds(`csv-${group}`, rows);
			rows.forEach((row, i) => {
				const data = convert(group, row, order, groupTags);
				if (data) vehicle.records.push({ id: ids[i], group, data });
				else if (group === 'reminder' && isByMileage(row)) vehicle.byMileage++;
				else vehicle.skipped++;
			});
		}
		return [vehicle];
	}

	async function run() {
		if (busy) return;
		busy = true;
		const writes: Write[] = [];
		const ids: Record<string, string> = {};
		for (const v of vehicles) {
			if (targets[v.id] !== 'new') {
				ids[v.id] = targets[v.id];
				continue;
			}
			if (!fresh.some((f) => f.vehicle === v)) continue;
			ids[v.id] = v.id === 'files' || known.has(`vehicle/${v.id}`) ? newId() : v.id;
			writes.push({ kind: 'vehicle', id: ids[v.id], data: { name: v.name, plate: v.plate } });
		}
		for (const { vehicle, record } of fresh) {
			const data = { ...record.data, vehicleId: ids[vehicle.id] };
			writes.push({ kind: record.group === 'reminder' ? 'reminder' : 'entry', id: record.id, data } as Write);
		}
		const total = fresh.length;
		const first = fresh[0] ? ids[fresh[0].vehicle.id] : null;
		const ok = await app.write(writes);
		busy = false;
		if (!ok) return;
		if (first) app.selectVehicle(first);
		imported = total;
		await goTo(3);
	}
</script>

<PageHead title={m.import_title()} text={m.import_intro()} />

<ol class="steps">
	{#each stepNames as name, i (name)}
		<li class={{ current: step === i + 1 }} aria-current={step === i + 1 ? 'step' : undefined}><span>{i + 1}</span>{name}</li>
	{/each}
</ol>

<div bind:this={stage} role="group" aria-label={stepNames[step - 1]} tabindex="-1">
	{#if step === 1}
		<form class="card" onsubmit={check} novalidate>
			<Segmented
				label={m.source()}
				value={source}
				onchange={(v) => {
					source = v;
					problem = '';
				}}
				options={[{ value: 'server' as const, label: m.from_server() }, { value: 'files' as const, label: m.from_files() }]}
			/>
			{#if source === 'server'}
				<div>
					<label class="label" for="address">{m.ll_address()}</label>
					<input id="address" class="field" type="url" autocapitalize="none" autocomplete="off" placeholder="https://lubelogger.example.com" bind:value={address} />
				</div>
				<div>
					<label class="label" for="key">{m.ll_key()}</label>
					<input id="key" class="field" type="password" autocomplete="off" bind:value={key} />
					<p class="caption muted hint">{m.ll_key_hint()}</p>
				</div>
			{:else}
				<label class="drop">
					<Icon name="import" size={24} />
					<span class="strong">{m.drop_files()}</span>
					<span class="caption muted">{m.drop_files_hint()}</span>
					<input type="file" accept=".csv,text/csv" multiple onchange={(e) => read(e.currentTarget.files)} />
				</label>
				{#each files as file, i (file.name)}
					{#if !file.rows.length}
						<p class="error" role="alert">{m.file_unknown({ file: file.name })}</p>
					{:else}
						<div>
							<label class="label" for="group-{i}">{m.file_group({ file: file.name })}</label>
							<select id="group-{i}" class="field" bind:value={file.group}>
								{#if file.ask}<option value="" disabled>{m.choose()}</option>{/if}
								{#each rows as row (row.group)}<option value={row.group}>{row.name}</option>{/each}
							</select>
						</div>
					{/if}
				{/each}
			{/if}
			{#if problem}<p class="problem" role="alert">{(problems[problem] ?? m.err_unexpected)()}</p>{/if}
			<button type="submit" class="button primary" aria-disabled={busy} disabled={source === 'files' && !filesReady}>{busy ? m.checking() : m.check()}</button>
		</form>
	{:else if step === 2}
		<div class="review">
			<p class="muted">{m.review_text()}</p>
			{#each vehicles as v (v.id)}
				<div class="target">
					<label class="label" for="target-{v.id}">{v.id === 'files' ? '' : `${v.name}${v.plate ? `, ${v.plate}` : ''}: `}{m.import_into()}</label>
					<select id="target-{v.id}" class="field" bind:value={targets[v.id]}>
						<option value="new">{m.new_vehicle({ name: v.name })}</option>
						{#each app.vehicles as own (own.id)}<option value={own.id}>{own.name}{own.plate ? `, ${own.plate}` : ''}</option>{/each}
					</select>
				</div>
			{/each}
			<!-- Focusable, so the arrow keys can scroll it -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div class="scroll" role="region" aria-label={m.step_review()} tabindex="0">
				<table>
					<thead>
						<tr>
							<th scope="col">{m.col_ll()}</th>
							<th scope="col" class="end">{m.col_records()}</th>
							<th scope="col" class="end">{m.col_new()}</th>
							<th scope="col">{m.col_gb()}</th>
							<th scope="col">{m.col_tag()}</th>
						</tr>
					</thead>
					<tbody>
						{#each rows as row (row.group)}
							{#if count(row.group)}
								<tr>
									<th scope="row">
										<label>
											<input
												type="checkbox"
												checked={!skipped.includes(row.group)}
												onchange={() => (skipped = skipped.includes(row.group) ? skipped.filter((g) => g !== row.group) : [...skipped, row.group])}
											/>
											{row.name}
										</label>
									</th>
									<td class="num end">{count(row.group)}</td>
									<td class="num end">{countNew(row.group)}</td>
									<td>{row.becomes}</td>
									<td>{#if groupTags[row.group]}<span class="tag">{groupTags[row.group]}</span>{/if}</td>
								</tr>
							{/if}
						{/each}
					</tbody>
				</table>
			</div>
			<ul class="muted notes">
				{#if unusable}<li>{m.note_skipped({ count: unusable })}</li>{/if}
				{#if byMileage}<li>{m.note_mileage({ count: byMileage })}</li>{/if}
				<li>{m.note_keep()}</li>
				{#if count('reminder')}<li>{m.note_reminders()}</li>{/if}
				<li>{m.note_left()}</li>
				<li>{m.note_safe()}</li>
			</ul>
			<div class="actions">
				<button type="button" class="button" onclick={() => goTo(1)}>{m.back()}</button>
				<button type="button" class="button primary" aria-disabled={busy} disabled={!fresh.length} onclick={run}>{fresh.length ? m.import_button({ count: fresh.length }) : m.import_nothing()}</button>
			</div>
		</div>
	{:else}
		<div class="card done">
			<span class="ok"><Icon name="check" size={26} /></span>
			<h2 class="display">{m.imported({ count: imported })}</h2>
			<p class="muted">{m.imported_text()}</p>
			<a class="button primary" href="/">{m.to_overview()}</a>
		</div>
	{/if}
</div>

<style>
	.steps {
		display: flex;
		flex-wrap: wrap;
		gap: 12px 24px;
		margin-bottom: 24px;
	}
	.steps li {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 14px;
		font-weight: 500;
		color: var(--muted);
	}
	.steps span {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background: var(--fill);
		font-size: 13px;
	}
	.steps .current {
		color: var(--fg);
	}
	.steps .current span {
		background: var(--primary);
		color: var(--on-primary);
	}
	form.card,
	.done {
		max-width: 560px;
		padding: 20px;
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	form .primary {
		min-height: 48px;
	}
	.hint {
		margin-top: 8px;
	}
	.drop {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: 32px 20px;
		border: 1.5px dashed var(--control);
		border-radius: 14px;
		text-align: center;
		cursor: pointer;
	}
	/* Covers the area, so files can also be dropped on it */
	.drop input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: pointer;
	}
	.drop:focus-within {
		outline: 2px solid var(--fg);
		outline-offset: 2px;
	}
	.problem {
		padding: 12px 14px;
		border-radius: 12px;
		background: var(--danger-soft);
		color: var(--danger);
	}
	.review {
		display: flex;
		flex-direction: column;
		gap: 18px;
	}
	.target {
		max-width: 420px;
	}
	.scroll {
		overflow-x: auto;
	}
	table {
		width: 100%;
		min-width: 560px;
		border-collapse: collapse;
	}
	th,
	td {
		padding: 12px;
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
		font-weight: 500;
	}
	th label {
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 24px;
		cursor: pointer;
	}
	th input {
		width: 18px;
		height: 18px;
		accent-color: var(--primary);
	}
	.end {
		text-align: right;
	}
	.notes {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
	}
	.ok {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		border-radius: 14px;
		background: var(--ok-soft);
		color: var(--ok);
	}
	.done .button {
		align-self: flex-start;
	}
</style>
