import { schemas, type Change, type DataOf, type Kind } from '../domain/types.ts';
import * as v from 'valibot';
import { recordKey, type LocalDb, type StoredRecord } from './db.ts';

/** The server's clock as seen from here, so a device with a wrong clock can't win or lose every conflict. */
export async function now(db: LocalDb) {
	return Date.now() + (((await db.meta.get('clockOffset'))?.value as number) ?? 0);
}

const vehicleOf = (kind: Kind, id: string, data: unknown) =>
	kind === 'vehicle' ? id : ((data as { vehicleId?: string } | null)?.vehicleId ?? '');

export type Write<K extends Kind = Kind> = { kind: K; id: string; data: DataOf[K] | null };

/** Saves on this device and marks the records for the next sync. Without data, a record is deleted. */
export async function write(db: LocalDb, writes: Write[]) {
	const time = await now(db);
	const checked = writes.map((w) => ({
		...w,
		data: w.data ? (v.parse(schemas[w.kind], w.data) as DataOf[Kind]) : null
	}));
	await db.transaction('rw', db.records, async () => {
		const existing = await db.records.bulkGet(checked.map((w) => recordKey(w.kind, w.id)));
		await db.records.bulkPut(
			checked.map((w, i) => ({
				key: recordKey(w.kind, w.id),
				kind: w.kind,
				id: w.id,
				vehicleId: w.data ? vehicleOf(w.kind, w.id, w.data) : (existing[i]?.vehicleId ?? ''),
				// Always later than the version this edit is based on
				updatedAt: Math.max(Math.round(time), (existing[i]?.updatedAt ?? 0) + 1),
				deleted: w.data ? 0 : 1,
				pending: 1,
				data: w.data
			}))
		);
	});
}

/** Takes over what the server sent, except where this device has a newer edit waiting. */
export async function applyRemote(db: LocalDb, changes: Change[]) {
	if (!changes.length) return;
	await db.transaction('rw', db.records, async () => {
		const local = await db.records.bulkGet(changes.map((c) => recordKey(c.kind, c.id)));
		const accepted: StoredRecord[] = [];
		changes.forEach((c, i) => {
			const mine = local[i];
			if (mine?.pending && mine.updatedAt > c.updatedAt) return;
			accepted.push({
				key: recordKey(c.kind, c.id),
				kind: c.kind,
				id: c.id,
				vehicleId: c.deleted ? (mine?.vehicleId ?? '') : vehicleOf(c.kind, c.id, c.data),
				updatedAt: c.updatedAt,
				deleted: c.deleted ? 1 : 0,
				pending: 0,
				data: c.data as DataOf[Kind] | null
			});
		});
		await db.records.bulkPut(accepted);
	});
}
