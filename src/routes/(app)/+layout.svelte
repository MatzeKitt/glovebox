<script lang="ts">
	import { beforeNavigate, goto } from '$app/navigation';
	import { page, updated } from '$app/state';
	import { onMount } from 'svelte';
	import { app } from '#lib/client/app.svelte.ts';
	import { newEntry } from '#lib/client/new-entry.svelte.ts';
	import { closePanel, openPanel } from '#lib/client/panel.ts';
	import EntryForm from '#lib/components/EntryForm.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Logo from '#lib/components/Logo.svelte';
	import Nav from '#lib/components/Nav.svelte';
	import Panel from '#lib/components/Panel.svelte';
	import RecurringForm from '#lib/components/RecurringForm.svelte';
	import ReminderForm from '#lib/components/ReminderForm.svelte';
	import SyncPanel from '#lib/components/SyncPanel.svelte';
	import SyncStatus from '#lib/components/SyncStatus.svelte';
	import VehicleForm from '#lib/components/VehicleForm.svelte';
	import VehicleList from '#lib/components/VehicleList.svelte';
	import Welcome from '#lib/components/Welcome.svelte';
	import type { EntryType } from '#lib/domain/types.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { children } = $props();

	const panel = $derived(page.state.panel);
	const entry = $derived(panel?.name === 'entry' && panel.id ? app.entries.find((e) => e.id === panel.id) : undefined);
	const recurring = $derived(panel?.name === 'recurring' ? app.recurring.find((r) => r.id === panel.id) : undefined);
	const reminder = $derived(panel?.name === 'reminder' && panel.id ? app.reminders.find((r) => r.id === panel.id) : undefined);
	const vehicle = $derived(panel?.name === 'vehicle' && panel.id ? app.vehicles.find((v) => v.id === panel.id) : undefined);
	const importing = $derived(page.url.pathname.startsWith('/settings'));

	// Also counts the moment before the sync starts: a form shown in between would be cleared again
	const firstSync = $derived(!app.vehicle && !app.complete && (app.sync === 'syncing' || app.sync === 'synced'));

	onMount(() => {
		void app.start();
		const onmessage = (event: MessageEvent) => {
			if (event.data?.type === 'open') void goto(event.data.url);
		};
		navigator.serviceWorker?.addEventListener('message', onmessage);
		return () => navigator.serviceWorker?.removeEventListener('message', onmessage);
	});

	// The service worker still holds the old version until it is told to look for the new one
	$effect(() => {
		if (updated.current) void navigator.serviceWorker?.getRegistration().then((r) => r?.update());
	});

	// A new version is taken over with the next page change, never while something is being typed
	beforeNavigate(({ willUnload, to, shallow }) => {
		if (updated.current && !willUnload && !shallow && to?.url && navigator.onLine) location.href = to.url.href;
	});

	// A tapped notification says which vehicle it is about, and may ask for a new entry right away
	$effect(() => {
		if (!app.ready) return;
		const { searchParams, pathname } = page.url;
		const id = searchParams.get('vehicle');
		const add = searchParams.get('add') as EntryType | null;
		if (!id && !add) return;
		if (id && app.vehicles.some((v) => v.id === id)) app.selectVehicle(id);
		void goto(pathname as '/', { replace: true }).then(() => {
			if (add) openPanel({ name: 'entry', type: add });
		});
	});
</script>

<a class="skip" href="#content">{m.skip()}</a>

<div class="shell">
	<aside>
		<a class="brand" href="/" aria-label={m.home()}><Logo size={24} />Glovebox</a>
		<Nav />
		<div class="bottom"><SyncStatus /></div>
	</aside>

	<div class="main">
		<header>
			<a class="brand" href="/" aria-label={m.home()}><Logo size={30} />Glovebox</a>
			{#if app.vehicle}
				<button type="button" class="add" aria-label={m.add_entry()} onclick={() => openPanel({ name: 'entry' })}><Icon name="plus" size={22} /></button>
			{/if}
			<button type="button" class="icon-button menu" aria-label={m.menu_open()} onclick={() => openPanel({ name: 'menu' })}><Icon name="menu" size={22} /></button>
			{#if app.offline}<div class="offline" role="status"><Icon name="cloudoff" size={16} />{m.offline()}</div>{/if}
		</header>
		<main id="content" tabindex="-1">
			{#if !app.ready || firstSync}
				<p class="loading muted" role="status">{m.loading()}</p>
			{:else if !app.vehicle && !importing}
				<Welcome />
			{:else}
				{@render children()}
			{/if}
		</main>
	</div>
</div>

{#if panel?.name === 'entry' && app.vehicle && (entry || !panel.id)}
	<Panel title={entry ? m.edit_entry() : m.new_entry()} onclose={closePanel}>
		{#key panel.id}<EntryForm {entry} initialType={(panel.type as EntryType) ?? newEntry.type} onclose={closePanel} />{/key}
	</Panel>
{:else if recurring}
	<Panel title={m.edit_recurring()} onclose={closePanel}>{#key recurring.id}<RecurringForm {recurring} onclose={closePanel} />{/key}</Panel>
{:else if panel?.name === 'reminder' && app.vehicle && (reminder || !panel.id)}
	<Panel title={reminder ? m.edit_reminder() : m.new_reminder()} onclose={closePanel}>
		{#key panel.id}<ReminderForm {reminder} onclose={closePanel} />{/key}
	</Panel>
{:else if panel?.name === 'vehicle' && (vehicle || !panel.id)}
	<Panel title={vehicle ? m.vehicle_edit() : m.vehicle_add()} variant="sheet" onclose={closePanel}>
		{#key panel.id}<VehicleForm {vehicle} onsaved={closePanel} />{/key}
	</Panel>
{:else if panel?.name === 'vehicles'}
	<Panel title={m.vehicles()} variant="sheet" onclose={closePanel}><VehicleList /></Panel>
{:else if panel?.name === 'sync'}
	<Panel title={m.sync_title()} variant="sheet" onclose={closePanel}><SyncPanel /></Panel>
{:else if panel?.name === 'menu'}
	<Panel title={m.menu()} variant="menu" onclose={closePanel}>
		<Nav replace />
		<div class="bottom"><SyncStatus /></div>
	</Panel>
{/if}

<div class="toasts" role="status">
	{#if app.toast}
		{#key app.toast.id}
			<div class="toast">
				<span>{app.toast.text}</span>
				<button type="button" onclick={() => (app.toast?.undo ? app.toast.undo() : (app.toast = null))}>{app.toast.undo ? m.undo() : m.ok()}</button>
			</div>
		{/key}
	{/if}
</div>

<style>
	.skip {
		position: fixed;
		top: 8px;
		left: 8px;
		z-index: 20;
		padding: 10px 16px;
		border-radius: 12px;
		background: var(--primary);
		color: var(--on-primary);
		translate: 0 -80px;
	}
	.skip:focus {
		translate: none;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		font-weight: 600;
	}
	aside {
		display: none;
	}
	header {
		position: sticky;
		top: 0;
		z-index: 5;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: max(12px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) 10px max(20px, env(safe-area-inset-left));
		background: var(--canvas);
	}
	header .brand {
		min-height: 44px;
		margin-right: auto;
		font-size: 18px;
	}
	.add {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 44px;
		height: 44px;
		border-radius: 12px;
		background: var(--primary);
		color: var(--on-primary);
	}
	.menu {
		box-shadow: inset 0 0 0 1px var(--border);
	}
	.offline {
		position: absolute;
		left: 50%;
		bottom: 18px;
		translate: -50% 0;
		display: flex;
		align-items: center;
		gap: 6px;
		height: 28px;
		padding: 0 11px 0 9px;
		border-radius: 14px;
		background: var(--inverse);
		color: var(--inverse-fg);
		font-size: 13px;
		font-weight: 500;
		pointer-events: none;
	}
	main {
		padding: 14px max(20px, env(safe-area-inset-right)) max(40px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left));
		outline: none;
	}
	.loading {
		padding: 80px 0;
		text-align: center;
	}
	.bottom {
		margin-top: auto;
		padding-top: 12px;
	}
	.toasts {
		position: fixed;
		z-index: 10;
		inset: auto 16px max(24px, env(safe-area-inset-bottom));
		display: flex;
		justify-content: center;
		pointer-events: none;
	}
	.toast {
		pointer-events: auto;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 52px;
		padding: 6px 8px 6px 18px;
		border-radius: 16px;
		background: var(--inverse);
		color: var(--inverse-fg);
		box-shadow: var(--shadow);
		font-size: 14px;
		line-height: 20px;
	}
	.toast button {
		flex: none;
		min-height: 40px;
		padding: 0 12px;
		border-radius: 10px;
		font-weight: 600;
	}
	.toast button:focus-visible {
		outline-color: var(--inverse-fg);
	}

	@media (max-width: 899px) {
		.toast {
			width: 100%;
			max-width: 480px;
		}
	}

	@media (min-width: 900px) {
		.shell {
			display: grid;
			grid-template-columns: 256px minmax(0, 1fr);
			min-height: 100dvh;
		}
		aside {
			position: sticky;
			top: 0;
			height: 100dvh;
			overflow-y: auto;
			display: flex;
			flex-direction: column;
			gap: 20px;
			padding: 20px 12px 12px;
			background: var(--sidebar);
			border-right: 1px solid var(--border);
			--logo-cut: var(--sidebar);
		}
		aside .brand {
			height: 28px;
			padding: 0 12px;
		}
		header {
			display: none;
		}
		main {
			max-width: 1136px;
			margin: 0 auto;
			padding: 40px 48px 56px;
		}
	}
</style>
