<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import VehicleForm from './VehicleForm.svelte';
</script>

<svelte:head><title>{m.welcome()}</title></svelte:head>
<div>
	<h1 class="display">{m.welcome()}</h1>
	<p class="muted">{m.welcome_text()}</p>
	<VehicleForm onsaved={() => document.getElementById('content')?.focus()} />
	<a class="button" href="/settings/import">{m.welcome_import()}</a>
</div>

<style>
	div {
		max-width: 460px;
		margin: min(8vh, 60px) auto 0;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	h1 {
		font-size: 32px;
		line-height: 40px;
	}
	p {
		margin-bottom: 10px;
	}
</style>
