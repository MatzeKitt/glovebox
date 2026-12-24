import { and, eq } from 'drizzle-orm';
import { addDays, nextOccurrence, occurrences, wallClock } from '../domain/dates.ts';
import { recurringEntryId } from '../domain/ids.ts';
import type { EntryData, RecurringData, Reminder, ReminderData, VehicleData } from '../domain/types.ts';
import type { Db } from './db/open.ts';
import { device, notified, user } from './db/schema.ts';
import { list, put } from './sync.ts';

export interface DueReminder {
	reminder: Reminder;
	vehicle: string;
	odometer: number | null;
	readOn: string | null;
}

export type Notify = (who: typeof user.$inferSelect, due: DueReminder) => Promise<void>;

/** Adds entries for recurring costs whose date has come. */
export function addRecurringCosts(db: Db, userId: string, today: string, now: number) {
	for (const { id, ...r } of list<RecurringData>(db, userId, 'recurring')) {
		if (r.next > today) continue;
		for (const date of occurrences(r.anchor, r.interval, r.next, today)) {
			const entry: EntryData = {
				vehicleId: r.vehicleId,
				type: 'cost',
				date,
				title: r.title,
				odometer: null,
				fuel: null,
				cost: r.cost,
				fullTank: false,
				missedFueling: false,
				tags: r.tags,
				note: r.note,
				recurringId: id
			};
			// Never replaced: the user may have edited or deleted this one already
			put(db, userId, 'entry', recurringEntryId(id, date), entry, now, false);
		}
		put(db, userId, 'recurring', id, { ...r, next: nextOccurrence(r.anchor, r.interval, today) }, now, true);
	}
}

/** The latest moment a reminder became due, if that was within the last 24 hours. */
export function dueDate(r: ReminderData, clock: { date: string; time: string }): string | null {
	if (!r.next) return null;
	const dates = r.interval ? occurrences(r.anchor, r.interval, r.next, clock.date) : [r.next];
	const past = dates.filter((d) => d < clock.date || (d === clock.date && r.time <= clock.time));
	const last = past.at(-1);
	const yesterday = addDays(clock.date, -1);
	if (!last || last < yesterday || (last === yesterday && r.time < clock.time)) return null;
	return last;
}

export async function runSchedule(db: Db, notify: Notify, at = new Date()) {
	for (const who of db.select().from(user).all()) {
		const clock = wallClock(at, who.timeZone);
		addRecurringCosts(db, who.id, clock.date, at.getTime());

		const reminders = list<ReminderData>(db, who.id, 'reminder').filter((r) => r.push);
		if (!reminders.length) continue;
		if (!db.select({ id: device.id }).from(device).where(eq(device.userId, who.id)).get()) continue;
		for (const reminder of reminders) {
			const date = dueDate(reminder, clock);
			if (!date) continue;
			const key = { userId: who.id, reminderId: reminder.id, date };
			// Marked first, so a crash while sending can't repeat the notification every minute
			const { changes } = db.insert(notified).values(key).onConflictDoNothing().run();
			if (!changes) continue;
			const vehicle = list<VehicleData>(db, who.id, 'vehicle').find((x) => x.id === reminder.vehicleId);
			if (!vehicle) continue;
			const latest = list<EntryData>(db, who.id, 'entry')
				.filter((e) => e.vehicleId === reminder.vehicleId && e.odometer)
				.sort((a, b) => b.odometer! - a.odometer!)[0];
			try {
				await notify(who, {
					reminder,
					vehicle: vehicle.name,
					odometer: latest?.odometer ?? null,
					readOn: latest?.date ?? null
				});
			} catch (error) {
				console.error('Reminder could not be sent', error);
				db.delete(notified)
					.where(and(eq(notified.userId, who.id), eq(notified.reminderId, reminder.id), eq(notified.date, date)))
					.run();
			}
		}
	}
}

export function startScheduler(db: Db, notify: Notify) {
	let running = false;
	const tick = async () => {
		if (running) return;
		running = true;
		try {
			await runSchedule(db, notify);
		} catch (error) {
			console.error('Scheduler failed', error);
		} finally {
			running = false;
		}
	};
	void tick();
	const timer = setInterval(tick, 30_000);
	timer.unref();
	return () => clearInterval(timer);
}
