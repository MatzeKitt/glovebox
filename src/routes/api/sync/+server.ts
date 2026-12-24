import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { syncRequestSchema } from '#lib/domain/types.ts';
import { getDb } from '#lib/server/db/index.ts';
import { sync } from '#lib/server/sync.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ locals, request }) => {
	// A device may still hold the data of someone who was signed in before
	if (request.headers.get('x-glovebox-user') !== encodeURIComponent(locals.user.id)) error(409, 'Different user');
	const body = v.safeParse(syncRequestSchema, await request.json().catch(() => null));
	if (!body.success) error(400, 'Invalid sync request');
	return json(sync(getDb(), locals.user.id, body.output.cursor, body.output.changes));
};
