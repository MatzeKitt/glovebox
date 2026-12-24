import type { Change, SyncRequest, SyncResponse } from '../domain/types.ts';
import type { LocalDb } from './db.ts';
import { applyRemote } from './repo.ts';
import { recordKey } from './db.ts';

const BATCH = 300;
/** The server takes 512 KB at once. Long notes can fill that before the batch is full. */
const MAX_LENGTH = 300_000;

/** Sends waiting changes and fetches what is new, until both sides have everything. */
export async function runSync(db: LocalDb, request: (body: SyncRequest) => Promise<SyncResponse>) {
	for (;;) {
		const candidates = await db.records.where('pending').equals(1).limit(BATCH).toArray();
		let length = 0;
		const waiting = candidates.filter((r, i) => (length += JSON.stringify(r).length) < MAX_LENGTH || i === 0);
		const changes: Change[] = waiting.map(({ kind, id, updatedAt, deleted, data }) => ({
			kind,
			id,
			updatedAt,
			deleted: deleted === 1,
			data: data as Change['data']
		}));
		const cursor = ((await db.meta.get('cursor'))?.value as number) ?? 0;
		const started = Date.now();
		const response = await request({ cursor, changes });
		const finished = Date.now();

		await db.transaction('rw', db.records, db.meta, async () => {
			const current = await db.records.bulkGet(waiting.map((r) => r.key));
			await db.records.bulkPut(
				current.flatMap((r, i) =>
					// Edited again while the request was running: that version still has to be sent
					r && r.updatedAt === waiting[i].updatedAt ? [{ ...r, pending: 0 as const }] : []
				)
			);
			await applyRemote(db, response.changes);
			await db.meta.bulkPut([
				{ key: 'cursor', value: response.cursor },
				{ key: 'clockOffset', value: response.now - (started + finished) / 2 },
				{ key: 'syncedAt', value: finished }
			]);
		});
		for (const { kind, id } of response.invalid) console.error('The server refused', recordKey(kind, id));
		if (!response.more && (await db.records.where('pending').equals(1).count()) === 0) return;
	}
}
