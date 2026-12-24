<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { difference, entryTitle, liters, money, number, relativeDay, sentence } from '#lib/client/format.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import type { Entry } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';
	import TypeIcon from './TypeIcon.svelte';

	let { entries }: { entries: Entry[] } = $props();

	const details = (e: Entry) => [relativeDay(e.date), e.fuel ? liters(e.fuel) : '', ...e.tags].filter(Boolean).join(', ');
</script>

<ul>
	{#each entries as entry (entry.id)}
		<li>
			<button type="button" onclick={() => openPanel({ name: 'entry', id: entry.id })}>
				<TypeIcon type={entry.type} />
				{#if entry.title}<span class="visually-hidden">{entryTitle({ title: '', type: entry.type })}: </span>{/if}
				<span class="main">
					<span class="strong title">{entryTitle(entry)}</span>
					<span class="caption muted title">{sentence(details(entry))}</span>
				</span>
				<span class="end">
					<span class="strong num nowrap">{entry.type === 'odometer' ? `${number(entry.odometer ?? 0)} km` : money(entry.cost ?? 0)}</span>
					{#if entry.type === 'odometer' && app.distances.has(entry.id)}
						<span class="caption muted num nowrap">{difference(app.distances.get(entry.id)!)}</span>
					{/if}
					{#if app.pending.has(`entry/${entry.id}`) && app.sync !== 'syncing' && app.sync !== 'synced'}
						<span class="caption waiting"><Icon name="clock" size={14} />{m.waiting_badge()}</span>
					{/if}
				</span>
			</button>
		</li>
	{/each}
</ul>

<style>
	ul {
		margin: 0 -8px;
	}
	button {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 60px;
		padding: 9px 8px;
		border-radius: 12px;
	}
	button:hover {
		background: var(--fill);
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.title {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.end {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
	}
	.waiting {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		color: var(--warn);
	}
</style>
