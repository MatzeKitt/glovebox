import { error, json } from '@sveltejs/kit';
import { and, eq } from 'drizzle-orm';
import * as v from 'valibot';
import { getDb } from '#lib/server/db/index.ts';
import { device } from '#lib/server/db/schema.ts';
import { vapidKeys } from '#lib/server/push.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => {
	const db = getDb();
	return json({
		publicKey: vapidKeys(db).publicKey,
		devices: db
			.select({ id: device.id, name: device.name, endpoint: device.endpoint })
			.from(device)
			.where(eq(device.userId, locals.user.id))
			.all()
	});
};

const schema = v.object({
	endpoint: v.pipe(v.string(), v.url(), v.startsWith('https://'), v.maxLength(1000)),
	keys: v.object({ p256dh: v.pipe(v.string(), v.maxLength(200)), auth: v.pipe(v.string(), v.maxLength(100)) }),
	name: v.pipe(v.string(), v.maxLength(60))
});

export const POST: RequestHandler = async ({ locals, request }) => {
	const body = v.safeParse(schema, await request.json().catch(() => null));
	if (!body.success) error(400, 'Invalid subscription');
	const { endpoint, keys, name } = body.output;
	const values = { userId: locals.user.id, name, ...keys };
	getDb()
		.insert(device)
		.values({ id: crypto.randomUUID(), endpoint, createdAt: Date.now(), ...values })
		.onConflictDoUpdate({ target: device.endpoint, set: values })
		.run();
	return new Response(null, { status: 204 });
};

export const DELETE: RequestHandler = ({ locals, url }) => {
	getDb()
		.delete(device)
		.where(and(eq(device.id, url.searchParams.get('id') ?? ''), eq(device.userId, locals.user.id)))
		.run();
	return new Response(null, { status: 204 });
};
