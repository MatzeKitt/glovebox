import { error, json } from '@sveltejs/kit';
import * as v from 'valibot';
import { GROUPS } from '#lib/domain/lubelogger.ts';
import { ImportError, readLubeLogger } from '#lib/server/lubelogger.ts';
import type { RequestHandler } from './$types';

const schema = v.object({
	address: v.pipe(v.string(), v.trim(), v.url(), v.regex(/^https?:\/\//i), v.maxLength(300)),
	key: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(300)),
	tags: v.record(v.picklist(GROUPS), v.pipe(v.string(), v.maxLength(40)))
});

/** The key is only used for this request and never stored. */
export const POST: RequestHandler = async ({ request }) => {
	const body = v.safeParse(schema, await request.json().catch(() => null));
	if (!body.success) error(400, 'invalid');
	try {
		return json(await readLubeLogger(body.output.address, body.output.key, body.output.tags));
	} catch (cause) {
		if (cause instanceof ImportError) error(502, cause.problem);
		throw cause;
	}
};
