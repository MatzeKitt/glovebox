import { goto } from '$app/navigation';
import { liveQuery, type Subscription } from 'dexie';
import { nextOccurrence, today } from '../domain/dates.ts';
import { distances } from '../domain/stats.ts';
import { tidyTags } from '../domain/tags.ts';
import type { DataOf, Entry, Kind, Recurring, Reminder, SyncRequest, SyncResponse, Vehicle } from '../domain/types.ts';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { openLocalDb, type LocalDb, type StoredRecord } from './db.ts';
import { write, type Write } from './repo.ts';
import { runSync } from './sync-engine.ts';
import { smartDate } from './format.ts';

interface User {
	id: string;
	name: string;
}

class HttpError extends Error {
	constructor(
		readonly status: number,
		/** What the server gave as the reason, if anything. */
		readonly reason = ''
	) {
		super(`HTTP ${status} ${reason}`);
	}
}

export type SyncState = 'synced' | 'syncing' | 'offline' | 'signed-out' | 'failed';

const USER = 'glovebox.user';
const VEHICLE = 'glovebox.vehicle';

const readUser = (): User | null => {
	try {
		return JSON.parse(localStorage.getItem(USER) ?? 'null');
	} catch {
		return null;
	}
};

class App {
	user = $state<User | null>(null);
	/** True once the data on this device has been read. */
	ready = $state(false);
	/** False until the first sync, when an empty garage may just mean that nothing has arrived yet. */
	complete = $state(false);
	syncedAt = $state<number | null>(null);
	#network = $state(navigator.onLine);
	#problem = $state<'signed-out' | 'failed' | null>(null);
	#busy = $state(false);

	vehicles = $state.raw<Vehicle[]>([]);
	entries = $state.raw<Entry[]>([]);
	recurring = $state.raw<Recurring[]>([]);
	reminders = $state.raw<Reminder[]>([]);
	pending = $state.raw<Set<string>>(new Set());
	#vehicleId = $state(localStorage.getItem(VEHICLE) ?? '');

	toast = $state.raw<{ text: string; undo?: () => void; problem: boolean; id: number } | null>(null);

	db: LocalDb | null = null;
	#subscription: Subscription | null = null;
	#again = false;
	#timer: ReturnType<typeof setTimeout> | undefined;
	#toastTimer: ReturnType<typeof setTimeout> | undefined;
	#started = false;

	vehicle = $derived(this.vehicles.find((v) => v.id === this.#vehicleId) ?? this.vehicles[0] ?? null);
	/** Newest first, and only for the current vehicle. */
	log = $derived(this.entries.filter((e) => e.vehicleId === this.vehicle?.id));
	/** Kilometers since the reading before, by entry. */
	distances = $derived(distances(this.entries));
	lastReading = $derived.by(() => {
		let best: Entry | null = null;
		for (const e of this.log) if (e.odometer && (!best || e.odometer > best.odometer!)) best = e;
		return best;
	});
	vehicleRecurring = $derived(this.recurring.filter((r) => r.vehicleId === this.vehicle?.id));
	vehicleReminders = $derived(this.reminders.filter((r) => r.vehicleId === this.vehicle?.id && r.next));

	offline = $derived(!this.#network);
	sync = $derived<SyncState>(
		!this.#network ? 'offline' : this.#problem ? this.#problem : this.#busy ? 'syncing' : 'synced'
	);

	/** Opens the data on this device first, then asks the server who is signed in. */
	async start() {
		if (this.#started) return;
		this.#started = true;
		const known = readUser();
		if (known) this.#open(known);

		addEventListener('online', () => this.#wake());
		addEventListener('offline', () => (this.#network = false));
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState === 'visible') this.#wake();
		});
		setInterval(() => {
			if (document.visibilityState === 'visible') this.#wake();
		}, 60_000);
		await this.#identify();
	}

	#wake() {
		if (navigator.onLine) this.requestSync(0);
		else this.#network = false;
	}

	async #identify() {
		try {
			const me = (await this.#fetch('/api/me')) as User;
			if (me.id !== this.user?.id) this.#open(me);
			localStorage.setItem(USER, JSON.stringify(me));
			this.user = me;
			this.#problem = null;
			void this.#fetch('/api/me', {
				method: 'PATCH',
				body: JSON.stringify({ locale: getLocale(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })
			}).catch(() => {});
			void navigator.storage?.persist?.();
			await this.syncNow();
		} catch (error) {
			this.#note(error);
			if (!this.user) await goto('/sign-in', { replace: true });
		}
	}

	async #fetch(path: string, options: RequestInit = {}) {
		let response: Response;
		try {
			response = await fetch(path, {
				...options,
				headers: { 'content-type': 'application/json', ...options.headers },
				signal: AbortSignal.timeout(30_000)
			});
		} catch {
			this.#network = false;
			throw new HttpError(0);
		}
		// The proxy answers for a server that is down, which feels the same as being offline
		if ([502, 503, 504].includes(response.status) && !response.headers.get('content-type')?.includes('json')) {
			this.#network = false;
			throw new HttpError(0);
		}
		this.#network = true;
		if (!response.ok) throw new HttpError(response.status, ((await response.json().catch(() => null)) as { message?: string } | null)?.message);
		return response.status === 204 ? null : response.json();
	}

	#note(error: unknown) {
		const status = error instanceof HttpError ? error.status : -1;
		if (status === 0) return;
		this.#problem = status === 401 ? 'signed-out' : 'failed';
		if (status !== 401) console.error(error);
	}

	#open(user: User) {
		this.#subscription?.unsubscribe();
		this.db?.close();
		this.ready = false;
		this.user = user;
		const db = openLocalDb(user.id);
		this.db = db;
		this.#subscription = liveQuery(() =>
			Promise.all([db.records.toArray(), db.meta.get('syncedAt')])
		).subscribe({
			next: ([records, syncedAt]) => {
				this.#load(records);
				this.syncedAt = (syncedAt?.value as number) ?? null;
				this.complete = this.syncedAt !== null;
				this.ready = true;
			},
			error: (error) => console.error(error)
		});
	}

	#load(records: StoredRecord[]) {
		const of = <K extends Kind>(kind: K) =>
			records.filter((r) => r.kind === kind && !r.deleted).map((r) => ({ ...(r.data as DataOf[K]), id: r.id }));
		// Older entries and imports may still hold lowercase tags. Saving an entry stores the tidy ones
		const tidy = <T extends { tags: string[] }>(r: T): T => ({ ...r, tags: tidyTags(r.tags) });
		const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
		const changed = new Map(records.map((r) => [r.key, r.updatedAt]));
		this.vehicles = of('vehicle').sort((a, b) => a.name.localeCompare(b.name));
		this.entries = of('entry').map(tidy).sort(
			(a, b) =>
				compare(b.date, a.date) ||
				(a.odometer && b.odometer ? b.odometer - a.odometer : 0) ||
				(changed.get(`entry/${b.id}`) ?? 0) - (changed.get(`entry/${a.id}`) ?? 0)
		);
		this.recurring = of('recurring').map(tidy).sort((a, b) => compare(a.next, b.next));
		this.reminders = of('reminder').sort((a, b) => compare(a.next ?? '9', b.next ?? '9'));
		this.pending = new Set(records.filter((r) => r.pending).map((r) => r.key));
	}

	selectVehicle(id: string) {
		this.#vehicleId = id;
		localStorage.setItem(VEHICLE, id);
	}

	requestSync(delay = 250) {
		clearTimeout(this.#timer);
		this.#timer = setTimeout(() => void (this.#problem === 'signed-out' ? this.#identify() : this.syncNow()), delay);
	}

	async syncNow() {
		if (!this.db || !this.user) return this.#identify();
		if (this.#busy) {
			this.#again = true;
			return;
		}
		this.#busy = true;
		const { db, user } = this;
		try {
			await runSync(
				db,
				(body: SyncRequest) =>
					this.#fetch('/api/sync', {
						method: 'POST',
						body: JSON.stringify(body),
						headers: { 'x-glovebox-user': encodeURIComponent(user.id) }
					}) as Promise<SyncResponse>
			);
			this.#problem = null;
		} catch (error) {
			if (this.db !== db) return;
			this.#note(error);
			// Someone else is signed in by now: switch to their data instead of mixing the two
			if (error instanceof HttpError && error.status === 409) setTimeout(() => void this.#identify());
		} finally {
			this.#busy = false;
			if (this.#again) {
				this.#again = false;
				this.requestSync();
			}
		}
	}

	/** Every change goes through here: saved on this device at once, sent when possible. */
	async write(writes: Write[]) {
		if (!this.db) return false;
		try {
			await write(this.db, writes);
		} catch (error) {
			console.error(error);
			this.notifyProblem(m.save_failed());
			return false;
		}
		this.requestSync();
		return true;
	}

	notify(text: string, undo?: () => void) {
		this.toast = { text, undo, problem: false, id: Date.now() };
		this.releaseToast();
	}

	/** Stays until it is closed, and also shows on top of an open panel. */
	notifyProblem(text: string) {
		this.holdToast();
		this.toast = { text, problem: true, id: Date.now() };
	}

	/** Nobody loses the undo button while they are on their way to it. */
	holdToast() {
		clearTimeout(this.#toastTimer);
	}

	releaseToast() {
		clearTimeout(this.#toastTimer);
		if (this.toast?.problem) return;
		this.#toastTimer = setTimeout(() => (this.toast = null), this.toast?.undo ? 10_000 : 4000);
	}

	notifySaved() {
		this.notify(this.offline ? m.saved_offline() : m.saved());
	}

	/** Deletes with a way back. */
	async remove(records: { kind: Kind; id: string; data: DataOf[Kind] }[], text: string) {
		if (!(await this.write(records.map(({ kind, id }) => ({ kind, id, data: null }))))) return;
		this.notify(text, () => {
			this.toast = null;
			void this.write(records);
		});
	}

	/** Moves a reminder to its next date, or removes it if it doesn't repeat. */
	doneWrite({ id, ...r }: Reminder, on: string): Write {
		if (!r.interval) return { kind: 'reminder', id, data: null };
		return {
			kind: 'reminder',
			id,
			data: { ...r, next: nextOccurrence(r.anchor, r.interval, r.next && r.next > on ? r.next : on) }
		};
	}

	async completeReminder(reminder: Reminder) {
		const change = this.doneWrite(reminder, today());
		const { id, ...data } = reminder;
		if (!(await this.write([change]))) return;
		const next = (change.data as Reminder | null)?.next;
		this.notify(next ? m.reminder_done({ date: smartDate(next) }) : m.reminder_done_once(), () => {
			this.toast = null;
			void this.write([{ kind: 'reminder', id, data }]);
		});
	}

	/** Ends the session and removes the data from this device. */
	async signOut() {
		await this.#fetch('/auth/logout', { method: 'POST' });
		this.#subscription?.unsubscribe();
		await this.db?.delete();
		localStorage.removeItem(USER);
		localStorage.removeItem(VEHICLE);
		location.href = '/sign-in';
	}

	request(path: string, options?: RequestInit) {
		return this.#fetch(path, options);
	}
}

export const app = new App();
export { HttpError };
