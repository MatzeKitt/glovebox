import { eq } from 'drizzle-orm';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { m } from '../paraglide/messages.js';
import type { Db } from './db/open.ts';
import { device, setting, type user } from './db/schema.ts';
import type { DueReminder } from './scheduler.ts';

interface Message {
	title: string;
	body: string;
	url: string;
	tag: string;
}

/** Created once and kept with the data, so there is nothing to configure. */
export function vapidKeys(db: Db): { publicKey: string; privateKey: string } {
	const stored = db.select().from(setting).where(eq(setting.key, 'vapid')).get();
	if (stored) return JSON.parse(stored.value);
	const keys = generateVAPIDKeys();
	db.insert(setting).values({ key: 'vapid', value: JSON.stringify(keys) }).run();
	return keys;
}

/** Sends to every device of a user. Fails only if no device could be reached for a temporary reason. */
export async function send(db: Db, origin: string, userId: string, message: Message) {
	const devices = db.select().from(device).where(eq(device.userId, userId)).all();
	const vapidDetails = { subject: origin, ...vapidKeys(db) };
	let sent = 0;
	let failure: unknown;
	await Promise.all(
		devices.map(async (d) => {
			try {
				await sendNotification(
					{ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } },
					JSON.stringify(message),
					{ vapidDetails, TTL: 86_400, timeout: 15_000 }
				);
				sent++;
			} catch (error) {
				const status = (error as { statusCode?: number }).statusCode;
				if (status === 404 || status === 410) db.delete(device).where(eq(device.id, d.id)).run();
				else failure = error;
			}
		})
	);
	if (!sent && failure) throw failure;
	return sent;
}

export function reminderMessage(who: Pick<typeof user.$inferSelect, 'locale'>, due: DueReminder): Message {
	const options = { locale: who.locale };
	const { reminder, vehicle, odometer, readOn } = due;
	if (reminder.action === 'odometer') {
		return {
			title: m.push_odometer_title({}, options),
			body:
				odometer && readOn
					? m.push_odometer_body(
							{
								vehicle,
								km: odometer.toLocaleString(who.locale),
								date: new Date(`${readOn}T12:00:00Z`).toLocaleDateString(who.locale, { month: 'short', day: 'numeric' })
							},
							options
						)
					: m.push_odometer_body_first({ vehicle }, options),
			url: `/?add=odometer&vehicle=${encodeURIComponent(reminder.vehicleId)}`,
			tag: reminder.id
		};
	}
	return {
		title: reminder.title,
		body: m.push_reminder_body({ vehicle }, options),
		url: `/reminders?vehicle=${encodeURIComponent(reminder.vehicleId)}`,
		tag: reminder.id
	};
}
