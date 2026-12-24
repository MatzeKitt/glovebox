import * as v from 'valibot';
import { INTERVALS } from './dates.ts';

const id = v.pipe(v.string(), v.minLength(1), v.maxLength(120));
const date = v.pipe(v.string(), v.regex(/^\d{4}-\d{2}-\d{2}$/));
const text = (max: number) => v.pipe(v.string(), v.maxLength(max));
const count = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const cents = v.pipe(v.number(), v.safeInteger());
const tags = v.pipe(v.array(text(40)), v.maxLength(20));

export const vehicleSchema = v.object({
	name: v.pipe(text(80), v.minLength(1)),
	plate: text(20)
});

/** Money is in cents and fuel in milliliters, so sums never collect rounding errors. */
export const entrySchema = v.object({
	vehicleId: id,
	type: v.picklist(['odometer', 'fuel', 'service', 'cost']),
	date,
	title: text(200),
	odometer: v.nullable(count),
	fuel: v.nullable(count),
	cost: v.nullable(cents),
	fullTank: v.boolean(),
	/** A fueling before this one was not recorded, so consumption can't be worked out across it. */
	missedFueling: v.boolean(),
	tags,
	note: text(5000),
	recurringId: v.nullable(id)
});

export const recurringSchema = v.object({
	vehicleId: id,
	title: text(200),
	cost: cents,
	tags,
	note: text(5000),
	interval: v.picklist(INTERVALS),
	/** The first date. Every later one is counted from here, so the 31st never drifts to the 28th. */
	anchor: date,
	next: date
});

export const reminderSchema = v.object({
	vehicleId: id,
	title: text(200),
	/** Odometer reminders complete themselves when a reading is saved. */
	action: v.picklist(['odometer', 'none']),
	interval: v.nullable(v.picklist(INTERVALS)),
	anchor: date,
	/** Null once a reminder without an interval is done. */
	next: v.nullable(date),
	time: v.pipe(v.string(), v.regex(/^([01]\d|2[0-3]):[0-5]\d$/)),
	push: v.boolean(),
	note: text(5000)
});

export const schemas = {
	vehicle: vehicleSchema,
	entry: entrySchema,
	recurring: recurringSchema,
	reminder: reminderSchema
};

export type Kind = keyof typeof schemas;
export const KINDS = Object.keys(schemas) as Kind[];

export type VehicleData = v.InferOutput<typeof vehicleSchema>;
export type EntryData = v.InferOutput<typeof entrySchema>;
export type RecurringData = v.InferOutput<typeof recurringSchema>;
export type ReminderData = v.InferOutput<typeof reminderSchema>;

export interface DataOf {
	vehicle: VehicleData;
	entry: EntryData;
	recurring: RecurringData;
	reminder: ReminderData;
}

export type EntryType = EntryData['type'];
export type CostType = Exclude<EntryType, 'odometer'>;
export const COST_TYPES: CostType[] = ['fuel', 'service', 'cost'];

export type Vehicle = VehicleData & { id: string };
export type Entry = EntryData & { id: string };
export type Recurring = RecurringData & { id: string };
export type Reminder = ReminderData & { id: string };

/** One record as it travels between a device and the server. Deleting keeps the record without data. */
export const changeSchema = v.object({
	kind: v.picklist(KINDS),
	id,
	updatedAt: count,
	deleted: v.boolean(),
	data: v.nullable(v.record(v.string(), v.unknown()))
});
export type Change = v.InferOutput<typeof changeSchema>;

export const syncRequestSchema = v.object({
	cursor: count,
	changes: v.pipe(v.array(changeSchema), v.maxLength(500))
});
export type SyncRequest = v.InferOutput<typeof syncRequestSchema>;

export interface SyncResponse {
	cursor: number;
	more: boolean;
	now: number;
	changes: Change[];
	/** Changes the server can't store because they are malformed. Retrying would never help. */
	invalid: { kind: Kind; id: string }[];
}
