import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { openLocalDb, recordKey, type LocalDb } from '../../src/lib/client/db.ts';
import { write } from '../../src/lib/client/repo.ts';
import { runSync } from '../../src/lib/client/sync-engine.ts';
import type { EntryData, RecurringData, ReminderData, SyncRequest } from '../../src/lib/domain/types.ts';
import { openDatabase, type Db } from '../../src/lib/server/db/open.ts';
import { device, user } from '../../src/lib/server/db/schema.ts';
import { addRecurringCosts, dueDate, runSchedule } from '../../src/lib/server/scheduler.ts';
import { list, put, sync } from '../../src/lib/server/sync.ts';

const entry = (e: Partial<EntryData> = {}): EntryData => ({
	vehicleId: 'v', type: 'cost', date: '2026-12-23', title: 'Wash', odometer: null, fuel: null, cost: 1400,
	fullTank: false, missedFueling: false, tags: [], note: '', recurringId: null, ...e
});

let server: Db;
let phone: LocalDb;
let laptop: LocalDb;
let n = 0;
const online = (body: SyncRequest) => Promise.resolve(sync(server, 'u', body.cursor, JSON.parse(JSON.stringify(body.changes))));
const title = async (db: LocalDb, id = 'e') => ((await db.records.get(recordKey('entry', id)))?.data as EntryData | null)?.title;

beforeEach(() => {
	server = openDatabase(null);
	server.insert(user).values([{ id: 'u', name: 'U', createdAt: 0 }, { id: 'other', name: 'O', createdAt: 0 }]).run();
	phone = openLocalDb(`phone${n}`);
	laptop = openLocalDb(`laptop${n++}`);
	return () => vi.useRealTimers();
});

describe('two devices', () => {
	test('an entry reaches the other device, and only this user', async () => {
		await write(phone, [{ kind: 'entry', id: 'e', data: entry() }]);
		await runSync(phone, online);
		await runSync(laptop, online);
		expect(await title(laptop)).toBe('Wash');
		expect(await phone.records.where('pending').equals(1).count()).toBe(0);
		expect(sync(server, 'other', 0, []).changes).toEqual([]);
	});

	test('the newest edit wins, whichever device syncs first', async () => {
		await write(phone, [{ kind: 'entry', id: 'e', data: entry() }]);
		await runSync(phone, online);
		await runSync(laptop, online);
		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 1000 });
		await write(laptop, [{ kind: 'entry', id: 'e', data: entry({ title: 'older' }) }]);
		vi.setSystemTime(Date.now() + 1000);
		await write(phone, [{ kind: 'entry', id: 'e', data: entry({ title: 'newer' }) }]);
		await runSync(phone, online);
		await runSync(laptop, online);
		await runSync(phone, online);
		expect([await title(phone), await title(laptop)]).toEqual(['newer', 'newer']);
	});

	test('a deletion travels and beats an older edit', async () => {
		await write(phone, [{ kind: 'entry', id: 'e', data: entry() }]);
		await runSync(phone, online);
		await runSync(laptop, online);
		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 1000 });
		await write(laptop, [{ kind: 'entry', id: 'e', data: entry({ title: 'older' }) }]);
		vi.setSystemTime(Date.now() + 1000);
		await write(phone, [{ kind: 'entry', id: 'e', data: null }]);
		await runSync(phone, online);
		await runSync(laptop, online);
		expect((await laptop.records.get('entry/e'))?.deleted).toBe(1);
		expect(list(server, 'u', 'entry')).toEqual([]);
	});

	test('an edit made while a request is running is not lost', async () => {
		await write(phone, [{ kind: 'entry', id: 'e', data: entry() }]);
		let first = true;
		await runSync(phone, async (body) => {
			const response = await online(body);
			if (first) await write(phone, [{ kind: 'entry', id: 'e', data: entry({ title: 'during' }) }]);
			first = false;
			return response;
		});
		await runSync(laptop, online);
		expect(await title(laptop)).toBe('during');
	});

	test('a lost response is repaired by simply trying again', async () => {
		await write(phone, [{ kind: 'entry', id: 'e', data: entry() }]);
		await expect(runSync(phone, async (body) => { await online(body); throw new Error('offline'); })).rejects.toThrow();
		await runSync(phone, online);
		expect(await phone.records.where('pending').equals(1).count()).toBe(0);
		expect(list(server, 'u', 'entry')).toHaveLength(1);
	});

	test('a clock running ahead does not win forever', async () => {
		vi.useFakeTimers({ toFake: ['Date'], now: 1_000_000 });
		sync(server, 'u', 0, [{ kind: 'entry', id: 'e', updatedAt: 9_000_000, deleted: false, data: entry({ title: 'future' }) }], 1_000_000);
		vi.setSystemTime(1_000_500);
		await runSync(laptop, online);
		await write(laptop, [{ kind: 'entry', id: 'e', data: entry({ title: 'fixed' }) }]);
		vi.setSystemTime(1_001_000);
		await runSync(laptop, online);
		expect(list<EntryData>(server, 'u', 'entry')[0].title).toBe('fixed');
	});

	// The server answers with 1,000 records at most
	test('more records than fit in one request', { timeout: 20_000 }, async () => {
		await write(phone, Array.from({ length: 1050 }, (_, i) => ({ kind: 'entry' as const, id: `e${i}`, data: entry() })));
		await runSync(phone, online);
		await runSync(laptop, online);
		expect(await laptop.records.count()).toBe(1050);
	});

	test('long notes are split into requests the server accepts', async () => {
		await write(phone, Array.from({ length: 200 }, (_, i) => ({ kind: 'entry' as const, id: `e${i}`, data: entry({ note: 'x'.repeat(5000) }) })));
		const sizes: number[] = [];
		await runSync(phone, (body) => {
			sizes.push(JSON.stringify(body).length);
			return online(body);
		});
		expect(Math.max(...sizes)).toBeLessThan(512 * 1024);
		expect(list(server, 'u', 'entry')).toHaveLength(200);
	});

	test('malformed data is refused without blocking the rest', () => {
		const r = sync(server, 'u', 0, [
			{ kind: 'entry', id: 'bad', updatedAt: 1, deleted: false, data: { title: 5 } },
			{ kind: 'entry', id: 'good', updatedAt: 1, deleted: false, data: entry() }
		]);
		expect(r.invalid).toEqual([{ kind: 'entry', id: 'bad' }]);
		expect(r.changes.map((c) => c.id)).toEqual(['good']);
	});
});

describe('schedule', () => {
	const recurring: RecurringData = { vehicleId: 'v', title: 'Insurance', cost: 5490, tags: ['insurance'], note: '', interval: 'monthly', anchor: '2026-10-31', next: '2026-10-31' };
	const reminder: ReminderData = { vehicleId: 'v', title: 'Reading', action: 'odometer', interval: 'monthly', anchor: '2026-12-31', next: '2026-12-31', time: '18:00', push: true, note: '' };

	test('recurring costs catch up once and leave deleted entries alone', () => {
		put(server, 'u', 'recurring', 'r', recurring, 1, true);
		addRecurringCosts(server, 'u', '2026-12-31', 2);
		expect(list<EntryData>(server, 'u', 'entry').map((e) => e.date)).toEqual(['2026-10-31', '2026-11-30', '2026-12-31']);
		expect(list<RecurringData>(server, 'u', 'recurring')[0].next).toBe('2027-01-31');
		sync(server, 'u', 0, [{ kind: 'entry', id: 'r:2026-11-30', updatedAt: 5, deleted: true, data: null }, { kind: 'recurring', id: 'r', updatedAt: 5, deleted: false, data: recurring }], 10);
		addRecurringCosts(server, 'u', '2026-12-31', 11);
		expect(list(server, 'u', 'entry')).toHaveLength(2);
	});

	test('when a reminder is due', () => {
		expect(dueDate(reminder, { date: '2026-12-31', time: '17:59' })).toBeNull();
		expect(dueDate(reminder, { date: '2026-12-31', time: '18:00' })).toBe('2026-12-31');
		expect(dueDate(reminder, { date: '2027-01-01', time: '17:59' })).toBe('2026-12-31');
		expect(dueDate(reminder, { date: '2027-01-01', time: '18:01' })).toBeNull();
		expect(dueDate(reminder, { date: '2027-02-28', time: '18:00' })).toBe('2027-02-28');
		expect(dueDate({ ...reminder, interval: null, next: null }, { date: '2026-12-31', time: '19:00' })).toBeNull();
	});

	test('one notification per due date, in the user’s time zone, again after a failure', async () => {
		put(server, 'u', 'vehicle', 'v', { name: 'Passat', plate: '' }, 1, true);
		put(server, 'u', 'reminder', 'm', reminder, 1, true);
		put(server, 'u', 'entry', 'e', entry({ type: 'odometer', odometer: 83694, date: '2026-12-22', cost: null }), 1, true);
		const at = new Date('2026-12-31T17:00:30Z'); // 18:00 in Berlin
		const notify = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(undefined);
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await runSchedule(server, notify, at);
		expect(notify).toHaveBeenCalledTimes(0);
		server.insert(device).values({ id: 'd', userId: 'u', endpoint: 'https://push.test/1', p256dh: '', auth: '', name: '', createdAt: 0 }).run();
		await runSchedule(server, notify, new Date(at.getTime() - 60_000));
		expect(notify).toHaveBeenCalledTimes(0);
		for (let i = 0; i < 4; i++) await runSchedule(server, notify, at);
		expect(notify).toHaveBeenCalledTimes(2);
		expect(notify.mock.lastCall![1]).toMatchObject({ vehicle: 'Passat', odometer: 83694, readOn: '2026-12-22' });
	});
});
