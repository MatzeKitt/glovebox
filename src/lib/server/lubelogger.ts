import { API_PATHS, GROUPS, convertVehicle, type Group, type ImportedVehicle } from '../domain/lubelogger.ts';

export type ImportProblem = 'unreachable' | 'denied' | 'unexpected';

export class ImportError extends Error {
	constructor(readonly problem: ImportProblem) {
		super(problem);
	}
}

/** Reads every vehicle and its records. Nothing is written to LubeLogger. */
export async function readLubeLogger(
	address: string,
	key: string,
	groupTags: Partial<Record<Group, string>>
): Promise<ImportedVehicle[]> {
	const base = address.replace(/\/+$/, '');

	const get = async (path: string): Promise<Record<string, unknown>[]> => {
		let response: Response;
		try {
			response = await fetch(`${base}${path}`, {
				// Asks for plain dates and numbers, whatever language the server runs in
				headers: { 'x-api-key': key, 'culture-invariant': 'true', accept: 'application/json' },
				redirect: 'manual',
				signal: AbortSignal.timeout(20_000)
			});
		} catch {
			throw new ImportError('unreachable');
		}
		// Without a valid key, LubeLogger redirects to its sign-in page
		if ([301, 302, 303, 307, 308, 401, 403].includes(response.status)) throw new ImportError('denied');
		const body = response.ok ? await response.json().catch(() => null) : null;
		if (!Array.isArray(body)) throw new ImportError('unexpected');
		return body;
	};

	const vehicles = await get('/api/vehicles');
	const result: ImportedVehicle[] = [];
	for (const vehicle of vehicles) {
		const id = Number(vehicle.id ?? vehicle.Id);
		if (!Number.isInteger(id)) throw new ImportError('unexpected');
		const lists = await Promise.all(
			GROUPS.map(async (g) => [g, await get(`/api/vehicle/${API_PATHS[g]}?vehicleId=${id}`)] as const)
		);
		result.push(convertVehicle({ ...vehicle, id }, Object.fromEntries(lists), groupTags));
	}
	return result;
}
