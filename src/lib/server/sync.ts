import { and, asc, eq, gt, max } from 'drizzle-orm';
import * as v from 'valibot';
import { schemas, type Change, type Kind, type SyncResponse } from '../domain/types.ts';
import type { Db } from './db/open.ts';
import { record } from './db/schema.ts';

const PAGE = 1000;

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

const nextRev = (tx: Tx, userId: string) =>
	(tx.select({ rev: max(record.rev) }).from(record).where(eq(record.userId, userId)).get()?.rev ?? 0) + 1;

function store(tx: Tx, userId: string, change: Change) {
	const values = {
		data: change.deleted ? null : change.data,
		updatedAt: change.updatedAt,
		deleted: change.deleted,
		rev: nextRev(tx, userId)
	};
	tx.insert(record)
		.values({ userId, kind: change.kind, id: change.id, ...values })
		.onConflictDoUpdate({ target: [record.userId, record.kind, record.id], set: values })
		.run();
}

const find = (tx: Tx, userId: string, kind: Kind, id: string) =>
	tx
		.select()
		.from(record)
		.where(and(eq(record.userId, userId), eq(record.kind, kind), eq(record.id, id)))
		.get();

const toChange = (r: typeof record.$inferSelect): Change => ({
	kind: r.kind,
	id: r.id,
	updatedAt: r.updatedAt,
	deleted: r.deleted,
	data: r.data
});

/** Stores what a device sends, where the newest edit wins, and returns what the device is missing. */
export function sync(db: Db, userId: string, cursor: number, changes: Change[], now = Date.now()): SyncResponse {
	return db.transaction((tx) => {
		const invalid: SyncResponse['invalid'] = [];
		const lost: Change[] = [];
		for (const change of changes) {
			let data: Change['data'] = null;
			if (!change.deleted) {
				const parsed = v.safeParse(schemas[change.kind], change.data);
				if (!parsed.success) {
					invalid.push({ kind: change.kind, id: change.id });
					continue;
				}
				data = parsed.output;
			}
			// A clock that runs ahead must not win every future conflict
			const updatedAt = Math.min(change.updatedAt, now);
			const existing = find(tx, userId, change.kind, change.id);
			if (existing && existing.updatedAt >= updatedAt) {
				// The device may have seen the winner already and moved its cursor past it
				lost.push(toChange(existing));
				continue;
			}
			store(tx, userId, { ...change, data, updatedAt });
		}
		const rows = tx
			.select()
			.from(record)
			.where(and(eq(record.userId, userId), gt(record.rev, cursor)))
			.orderBy(asc(record.rev))
			.limit(PAGE)
			.all();
		return {
			cursor: rows.at(-1)?.rev ?? cursor,
			more: rows.length === PAGE,
			now,
			changes: [...lost, ...rows.map(toChange)],
			invalid
		};
	});
}

/** Writes a record from the server itself. Returns false if it exists and may not be replaced. */
export function put(db: Db, userId: string, kind: Kind, id: string, data: Change['data'], now: number, replace: boolean) {
	return db.transaction((tx) => {
		const existing = find(tx, userId, kind, id);
		if (existing && !replace) return false;
		store(tx, userId, {
			kind,
			id,
			data,
			deleted: false,
			updatedAt: Math.max(now, (existing?.updatedAt ?? 0) + 1)
		});
		return true;
	});
}

export function list<T>(db: Db, userId: string, kind: Kind): (T & { id: string })[] {
	return db
		.select()
		.from(record)
		.where(and(eq(record.userId, userId), eq(record.kind, kind), eq(record.deleted, false)))
		.all()
		.map((r) => ({ ...(r.data as T), id: r.id }));
}
