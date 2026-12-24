import Dexie, { type EntityTable, type Table } from 'dexie';
import type { DataOf, Kind } from '../domain/types.ts';

export interface StoredRecord<K extends Kind = Kind> {
	key: string;
	kind: K;
	id: string;
	/** Kept next to the data, so a vehicle's records can be found without reading everything. */
	vehicleId: string;
	updatedAt: number;
	deleted: 0 | 1;
	/** 1 until the server has confirmed this version. */
	pending: 0 | 1;
	data: DataOf[K] | null;
}

export type LocalDb = Dexie & {
	records: EntityTable<StoredRecord, 'key'>;
	meta: Table<{ key: string; value: unknown }, string>;
};

export const recordKey = (kind: Kind, id: string) => `${kind}/${id}`;

/** Each person gets their own database, so a shared device never mixes two garages. */
export function openLocalDb(userId: string): LocalDb {
	const db = new Dexie(`glovebox-${userId}`) as LocalDb;
	db.version(1).stores({ records: 'key, pending, [kind+deleted]', meta: 'key' });
	return db;
}
