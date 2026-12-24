<script lang="ts">
	import { onMount } from 'svelte';
	import { app } from '#lib/client/app.svelte.ts';
	import { currentSubscription, deviceName, enablePush, loadPush, pushSupport, removeDevice, type PushDevice } from '#lib/client/push.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';
	import Switch from './Switch.svelte';

	const support = pushSupport();
	let publicKey = $state('');
	let devices = $state.raw<PushDevice[]>([]);
	let endpoint = $state<string | null>(null);
	let busy = $state(false);
	let blocked = $state(support === 'ok' && Notification.permission === 'denied');
	let tested = $state(false);
	let message = $state('');

	const mine = $derived(devices.find((d) => d.endpoint === endpoint));
	const others = $derived(devices.filter((d) => d !== mine));

	async function load() {
		const data = await loadPush();
		publicKey = data.publicKey;
		devices = data.devices;
		if (support === 'ok') endpoint = (await currentSubscription())?.endpoint ?? null;
	}

	async function run(action: () => Promise<unknown>) {
		if (busy) return;
		busy = true;
		message = '';
		try {
			await action();
			await load();
		} catch (error) {
			console.error(error);
			app.notifyProblem(m.push_failed());
		} finally {
			busy = false;
		}
	}

	onMount(() => void load().catch(() => {}));

	const toggleThis = (on: boolean) =>
		run(async () => {
			if (!on) return mine && removeDevice(mine);
			blocked = !(await enablePush(publicKey)) && Notification.permission === 'denied';
			if (blocked) message = m.push_blocked();
		});
</script>

<section>
	<h2 class="heading">{m.push_devices()}</h2>
	{#if support !== 'ok'}
		<p class="hint">{support === 'install' ? m.push_install() : m.push_unsupported()}</p>
	{:else}
		<div class="device">
			<span class="muted"><Icon name={/iPhone|iPad|Android/.test(deviceName()) ? 'phone' : 'laptop'} /></span>
			<span class="text" id="this-device"><span class="strong">{m.this_device()}</span><span class="caption muted">{mine ? m.push_on() : m.push_off()}</span></span>
			<Switch labelledby="this-device" checked={!!mine} disabled={blocked || !publicKey || app.offline} onchange={toggleThis} />
		</div>
		{#if blocked}<p class="hint">{m.push_blocked()}</p>{:else if app.offline}<p class="caption muted">{m.push_offline()}</p>{/if}
	{/if}
	{#each others as device (device.id)}
		<div class="device">
			<span class="muted"><Icon name={/iPhone|iPad|Android/.test(device.name) ? 'phone' : 'laptop'} /></span>
			<span class="text strong">{device.name}</span>
			<Switch label={m.push_on_device({ name: device.name })} checked disabled={app.offline} onchange={() => run(() => removeDevice(device))} />
		</div>
	{/each}
	{#if devices.length}
		<button
			type="button"
			class="button"
			disabled={app.offline}
			aria-disabled={busy}
			onclick={() =>
				run(async () => {
					await app.request('/api/push/test', { method: 'POST' });
					tested = true;
					message = m.push_test_sent();
				})}
		>
			{tested ? m.push_test_sent() : m.push_test()}
		</button>
	{/if}
	<span class="visually-hidden" role="status">{message}</span>
</section>

<style>
	section {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.device {
		display: flex;
		align-items: center;
		gap: 14px;
		min-height: 60px;
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.hint {
		padding: 12px 14px;
		border-radius: 12px;
		background: var(--fill);
	}
	.button {
		align-self: flex-start;
		margin-top: 4px;
	}
</style>
