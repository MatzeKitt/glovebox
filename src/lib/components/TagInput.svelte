<script lang="ts">
	import { tagName } from '#lib/domain/tags.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { tags = $bindable(), suggestions }: { tags: string[]; suggestions: string[] } = $props();

	let text = $state('');
	/** Read out, since the new tag shows up before the field and not after it. */
	let added = $state('');
	const known = $derived([...new Set([...suggestions, ...tags])]);

	/** Also takes over a tag that was typed but not added. */
	export function commit() {
		const typed = tagName(text.trim().slice(0, 40));
		const tag = known.find((t) => t.toLowerCase() === typed.toLowerCase()) ?? typed;
		if (tag && !tags.includes(tag) && tags.length < 20) tags = [...tags, tag];
		if (tag) added = tag;
		text = '';
	}
</script>

<div role="group" aria-label={m.tags()}>
	<span class="label">{m.tags()}</span>
	<div class="chips">
		{#each known as tag (tag)}
			<button
				type="button"
				aria-pressed={tags.includes(tag)}
				onclick={() => (tags = tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag])}
			>
				{tag}
			</button>
		{/each}
	</div>
	<div class="new">
		<input
			class="field"
			aria-label={m.new_tag()}
			placeholder={m.new_tag()}
			maxlength="40"
			autocapitalize="sentences"
			bind:value={text}
			onkeydown={(e) => {
				if (e.key !== 'Enter' || !text.trim()) return;
				e.preventDefault();
				commit();
			}}
		/>
		<button type="button" class="button" onclick={commit}>{m.add_tag()}</button>
	</div>
	<span class="visually-hidden" role="status">{added}</span>
</div>

<style>
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.chips button {
		min-height: 36px;
		padding: 0 13px;
		border-radius: 10px;
		box-shadow: inset 0 0 0 1px var(--border);
		font-size: 14px;
		font-weight: 500;
	}
	.chips button[aria-pressed='true'] {
		background: var(--primary);
		color: var(--on-primary);
		box-shadow: none;
	}
	.new {
		display: flex;
		gap: 8px;
		margin-top: 10px;
	}
	.new .button {
		flex: none;
		white-space: nowrap;
	}
	.new .field {
		height: 44px;
	}
</style>
