<script lang="ts">
	import { app } from '#lib/client/app.svelte.ts';
	import { closePanel, openPanel } from '#lib/client/panel.ts';
	import { m } from '#lib/paraglide/messages.js';
	import Icon from './Icon.svelte';
	import Plate from './Plate.svelte';
</script>

<ul>
	{#each app.vehicles as vehicle (vehicle.id)}
		<li>
			<button
				type="button"
				class="vehicle"
				aria-pressed={vehicle.id === app.vehicle?.id}
				onclick={() => {
					app.selectVehicle(vehicle.id);
					closePanel();
				}}
			>
				<span class="text"><span class="strong">{vehicle.name}</span><Plate text={vehicle.plate} /></span>
				{#if vehicle.id === app.vehicle?.id}<Icon name="check" />{/if}
			</button>
			<button type="button" class="icon-button" aria-label={m.vehicle_edit_named({ name: vehicle.name })} onclick={() => openPanel({ name: 'vehicle', id: vehicle.id })}><Icon name="pencil" /></button>
		</li>
	{/each}
</ul>
<button type="button" class="button" onclick={() => openPanel({ name: 'vehicle' })}><Icon name="plus" />{m.vehicle_add()}</button>

<style>
	ul {
		display: flex;
		flex-direction: column;
		gap: 4px;
		margin: 0 -12px;
	}
	li {
		display: flex;
		align-items: center;
		gap: 4px;
	}
	.vehicle {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 12px;
		min-height: 64px;
		padding: 8px 12px;
		border-radius: 12px;
	}
	.vehicle:hover,
	.vehicle[aria-pressed='true'] {
		background: var(--fill);
	}
	.text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
	}
</style>
