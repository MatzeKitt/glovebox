<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { timeOf } from '#lib/client/format.ts';
	import { openPanel } from '#lib/client/panel.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';

	const titles = {
		synced: m.synced,
		syncing: m.syncing,
		offline: m.you_are_offline,
		'signed-out': m.signed_out,
		failed: m.sync_failed
	};
	const good = $derived(app.sync === 'synced' || app.sync === 'syncing');
</script>

<button type="button" onclick={() => openPanel({ name: 'sync' })}>
	<span style:color={good ? 'var(--ok)' : 'var(--warn)'}><Icon name={good ? 'cloudok' : 'cloudoff'} size={22} /></span>
	<span class="text">
		<span class="strong">{titles[app.sync]()}</span>
		<span class="caption muted">
			{#if app.pending.size && !good}{m.waiting({ count: app.pending.size })}{:else if app.syncedAt}{timeOf(app.syncedAt)}{:else}{m.nothing_waiting()}{/if}
		</span>
	</span>
	<span class="muted"><Icon name="chev" size={18} /></span>
</button>

<style>
	button {
		width: 100%;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 56px;
		padding: 8px 12px;
		border-radius: 12px;
		font-size: 14px;
	}
	button:hover {
		background: var(--fill);
	}
	.text {
		flex: 1;
		display: flex;
		flex-direction: column;
	}
</style>
