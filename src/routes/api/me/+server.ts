import { error, json } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import * as v from 'valibot';
import { isTimeZone } from '#lib/domain/dates.ts';
import { getDb } from '#lib/server/db/index.ts';
import { user } from '#lib/server/db/schema.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = ({ locals }) => json({ id: locals.user.id, name: locals.user.name });

const schema = v.object({
	locale: v.picklist(['en', 'de']),
	timeZone: v.pipe(v.string(), v.maxLength(60), v.check(isTimeZone))
});

/** Language and time zone are only needed for notifications, which the server writes and times. */
export const PATCH: RequestHandler = async ({ locals, request }) => {
	const body = v.safeParse(schema, await request.json().catch(() => null));
	if (!body.success) error(400, 'Invalid settings');
	getDb().update(user).set(body.output).where(eq(user.id, locals.user.id)).run();
	return new Response(null, { status: 204 });
};
