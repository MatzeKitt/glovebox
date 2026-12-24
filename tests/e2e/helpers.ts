import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

export const newUser = () => `user-${crypto.randomUUID()}`;

/** The browser believes it is this moment, so the sample data stays recent forever. */
export const NOW = new Date('2026-12-23T20:00:00+01:00');

export async function signIn(context: BrowserContext, user = newUser()): Promise<Page> {
	await context.addCookies([{ name: 'mock_user', value: user, url: 'http://localhost:9100' }]);
	const page = await context.newPage();
	await page.clock.setFixedTime(NOW);
	await page.goto('/');
	await page.getByRole('link', { name: 'Sign in with Mock ID' }).click();
	await expect(page).toHaveURL('/');
	return page;
}

export async function addVehicle(page: Page, name = 'Passat Variant') {
	await page.getByLabel('Name').fill(name);
	await page.getByLabel('License plate').fill('gl ov 180');
	await page.getByRole('button', { name: 'Add vehicle' }).click();
	await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

export async function importSample(page: Page) {
	await page.goto('/settings/import');
	await page.getByLabel('LubeLogger address').fill('http://localhost:9101/');
	await page.getByLabel('API key').fill('secret');
	await page.getByRole('button', { name: 'Check what is there' }).click();
	await page.getByRole('button', { name: /^Import \d+ records/ }).click();
	await expect(page.getByRole('heading', { name: /records imported/ })).toBeVisible();
	await page.getByRole('link', { name: 'Go to overview', exact: true }).click();
}

/** Waits until the service worker has everything it needs to work without a connection. */
export const offlineReady = (page: Page) => page.evaluate(async () => { await navigator.serviceWorker.ready; });

export const synced = async (page: Page) =>
	expect
		.poll(() =>
			page.evaluate(
				() =>
					new Promise<number>((resolve, reject) => {
						const user = JSON.parse(localStorage.getItem('glovebox.user')!);
						const open = indexedDB.open(`glovebox-${user.id}`);
						open.onerror = () => reject(open.error);
						open.onsuccess = () => {
							const count = open.result.transaction('records').objectStore('records').index('pending').count(1);
							count.onsuccess = () => {
								open.result.close();
								resolve(count.result);
							};
						};
					})
			)
		)
		.toBe(0);

export const device = async (browser: Browser, user: string) => signIn(await browser.newContext(), user);
