import { beforeEach, expect, test, vi } from 'vitest';
import { openDatabase, type Db } from '../../src/lib/server/db/open.ts';
import { device, user } from '../../src/lib/server/db/schema.ts';
import { reminderMessage, send, vapidKeys } from '../../src/lib/server/push.ts';

const sendNotification = vi.hoisted(() => vi.fn());
vi.mock('web-push', async (original) => ({ ...(await original<object>()), sendNotification }));

let db: Db;
const message = { title: 't', body: 'b', url: '/', tag: 'x' };

beforeEach(() => {
	sendNotification.mockReset();
	db = openDatabase(null);
	db.insert(user).values({ id: 'u', name: '', createdAt: 0 }).run();
	for (const id of ['a', 'b']) {
		db.insert(device).values({ id, userId: 'u', endpoint: `https://push.test/${id}`, p256dh: 'k', auth: 's', name: id, createdAt: 0 }).run();
	}
});

test('keys are created once', () => expect(vapidKeys(db)).toEqual(vapidKeys(db)));

test('every device gets the message, expired ones are forgotten', async () => {
	sendNotification.mockImplementation(async ({ endpoint }) => {
		if (endpoint.endsWith('b')) throw Object.assign(new Error('gone'), { statusCode: 410 });
	});
	expect(await send(db, 'https://glovebox.test', 'u', message)).toBe(1);
	expect(sendNotification).toHaveBeenCalledTimes(2);
	expect(db.select().from(device).all().map((d) => d.id)).toEqual(['a']);
});

test('fails only if nobody was reached, so the reminder is tried again', async () => {
	sendNotification.mockRejectedValue(Object.assign(new Error('down'), { statusCode: 500 }));
	await expect(send(db, 'https://glovebox.test', 'u', message)).rejects.toThrow('down');
	sendNotification.mockReset().mockRejectedValueOnce(new Error('down')).mockResolvedValue({});
	expect(await send(db, 'https://glovebox.test', 'u', message)).toBe(1);
	expect(db.select().from(device).all()).toHaveLength(2);
});

test('the text follows the person’s language', () => {
	const due = {
		reminder: { id: 'r', vehicleId: 'v', title: '', action: 'odometer' as const, interval: null, anchor: '2026-12-31', next: '2026-12-31', time: '18:00', push: true, note: '' },
		vehicle: 'Passat',
		odometer: 83694,
		readOn: '2026-12-22'
	};
	expect(reminderMessage({ locale: 'de' }, due).body).toBe('Passat hatte am 22. Dez. 83.694 km. Tippe, um den neuen Stand einzutragen.');
	expect(reminderMessage({ locale: 'en' }, due)).toMatchObject({ body: 'Passat was at 83,694 km on Dec 22. Tap to enter the new reading.', url: '/?add=odometer&vehicle=v' });
});
