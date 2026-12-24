<script lang="ts">
	import { OIDC_NAME } from '$app/env/public';
	import { app } from '#lib/client/app.svelte.ts';
	import { m } from '#lib/paraglide/messages.js';
	import EntryList from './EntryList.svelte';

	const texts = {
		synced: m.synced_text,
		syncing: m.synced_text,
		offline: m.offline_text,
		'signed-out': m.signed_out_text,
		failed: m.sync_failed_text
	};
	const waiting = $derived(app.entries.filter((e) => app.pending.has(`entry/${e.id}`)));
</script>

<p class="muted">{texts[app.sync]()}</p>
{#if app.sync !== 'synced' && app.sync !== 'syncing'}
	{#if app.pending.size}
		<div>
			<p class="strong">{m.waiting({ count: app.pending.size })}</p>
			<EntryList entries={waiting.slice(0, 20)} />
		</div>
	{/if}
	{#if app.sync === 'signed-out'}
		<a class="button primary" href="/auth/login" rel="external">{m.sign_in_with({ provider: OIDC_NAME })}</a>
	{:else}
		<button type="button" class="button primary" onclick={() => app.syncNow()}>{m.sync_now()}</button>
	{/if}
{/if}
