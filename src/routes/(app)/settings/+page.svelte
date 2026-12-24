<script lang="ts">
	import { OIDC_NAME } from '$app/env/public';
	import { app } from '#lib/client/app.svelte.ts';
	import { entryTypeOptions } from '#lib/client/format.ts';
	import { chooseLocale, chosenLocale } from '#lib/client/locale.ts';
	import { newEntry } from '#lib/client/new-entry.svelte.ts';
	import { overview } from '#lib/client/overview.svelte.ts';
	import { theme } from '#lib/client/theme.svelte.ts';
	import Icon from '#lib/components/Icon.svelte';
	import PageHead from '#lib/components/PageHead.svelte';
	import Segmented from '#lib/components/Segmented.svelte';
	import { m } from '#lib/paraglide/messages.js';

	async function signOut() {
		if (app.offline) return app.notify(m.sign_out_offline());
		await app.syncNow();
		const waiting = app.db ? await app.db.records.where('pending').equals(1).count() : 0;
		if (!confirm(waiting ? m.sign_out_waiting({ count: waiting }) : m.sign_out_confirm())) return;
		await app.signOut().catch(() => app.notify(m.sign_out_offline()));
	}
</script>

<PageHead title={m.nav_settings()} text={m.settings_text()} />

<div class="card">
	<section>
		<div class="text"><h2 class="subheading">{m.appearance()}</h2><p class="muted">{m.appearance_text()}</p></div>
		<div class="choice">
			<Segmented
				label={m.appearance()}
				value={theme.choice}
				onchange={(v) => theme.set(v)}
				options={[{ value: 'system' as const, label: m.system() }, { value: 'light' as const, label: m.light() }, { value: 'dark' as const, label: m.dark() }]}
			/>
		</div>
	</section>
	<section>
		<div class="text"><h2 class="subheading">{m.language()}</h2><p class="muted">{m.language_text()}</p></div>
		<div class="choice">
			<Segmented label={m.language()} value={chosenLocale ?? 'system'} onchange={(v) => chooseLocale(v === 'system' ? null : v)} options={[{ value: 'system' as const, label: m.system() }, { value: 'de' as const, label: 'Deutsch', lang: 'de' }, { value: 'en' as const, label: 'English', lang: 'en' }]} />
		</div>
	</section>
	<section>
		<div class="text"><h2 class="subheading">{m.overview_period()}</h2><p class="muted">{m.overview_period_text()}</p></div>
		<div class="choice">
			<Segmented
				label={m.overview_period()}
				value={overview.period}
				onchange={(v) => overview.set(v)}
				options={[{ value: 'month' as const, label: m.this_month() }, { value: 'year' as const, label: m.this_year() }]}
			/>
		</div>
	</section>
	<section>
		<div class="text"><h2 class="subheading">{m.new_entry_type()}</h2><p class="muted">{m.new_entry_type_text()}</p></div>
		<div class="choice types">
			<Segmented label={m.new_entry_type()} value={newEntry.type} onchange={(v) => newEntry.set(v)} options={entryTypeOptions()} />
		</div>
	</section>
	<section>
		<div class="text"><h2 class="subheading">{m.import_title()}</h2><p class="muted">{m.import_text()}</p></div>
		<a class="button" href="/settings/import"><Icon name="import" size={18} />{m.import_start()}</a>
	</section>
	<section>
		<div class="text"><h2 class="subheading">{app.user?.name ? m.signed_in_as({ name: app.user.name }) : m.signed_in_with({ provider: OIDC_NAME })}</h2><p class="muted">{m.signed_in_text()}</p></div>
		<button type="button" class="button" onclick={signOut}><Icon name="out" size={18} />{m.sign_out()}</button>
	</section>
</div>

<style>
	.card {
		padding: 0 18px;
	}
	section {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 14px 32px;
		padding: 20px 0;
	}
	section + section {
		border-top: 1px solid var(--border);
	}
	.text {
		flex: 1 1 280px;
	}
	.choice {
		flex: 0 1 340px;
	}
	.types {
		--segment-padding: 8px;
	}
	@media (max-width: 899px) {
		.choice {
			flex: 1 1 100%;
		}
		/* Keeps the long German names on one line */
		.types {
			--segment-padding: 4px;
		}
	}
	@media (min-width: 900px) {
		.card {
			padding: 2px 24px;
		}
	}
</style>
