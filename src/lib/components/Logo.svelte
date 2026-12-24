<script lang="ts">
	let { size = 24 }: { size?: number } = $props();
</script>

<svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24">
	<rect x="2" y="4" width="20" height="16" rx="5" fill="currentColor" />
	<path d="M5.5 11.5h13" stroke="var(--logo-cut, var(--canvas))" stroke-width="1.6" stroke-linecap="round" />
	<rect x="10" y="10" width="4" height="5" rx="1.5" fill="var(--logo-cut, var(--canvas))" />
</svg>
