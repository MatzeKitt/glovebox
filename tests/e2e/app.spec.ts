import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addVehicle, device, importSample, newUser, offlineReady, signIn, synced } from './helpers.ts';

const addButton = (page: Page) => page.getByRole('button', { name: 'Add entry' }).filter({ visible: true }).first();
const panel = (page: Page) => page.getByRole('dialog');
const isPhone = (page: Page) => page.viewportSize()!.width < 900;

/** Leaving the page before the panel has closed would cut off the save, which no person is fast enough to do. */
async function save(page: Page, name = 'Save') {
	await panel(page).getByRole('button', { name, exact: true }).click();
	await expect(panel(page)).toBeHidden();
}

async function addFueling(page: Page, odometer: string, liters: string, price: string) {
	await addButton(page).click();
	await panel(page).getByLabel('Odometer', { exact: true }).fill(odometer);
	await panel(page).getByLabel('Fuel', { exact: true }).fill(liters);
	await panel(page).getByLabel('Price per liter').fill(price);
}

test('sign in, first vehicle, first entries', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	await addFueling(page, '10.000', '40,00', '1.75');
	await expect(panel(page).getByText('€70.00')).toBeVisible();
	await save(page);
	await addFueling(page, '10,500', '30', '1,8');
	await expect(panel(page).getByText('6.0 L/100 km')).toBeVisible();
	await save(page);
	await expect(panel(page)).toBeHidden();
	await expect(page.getByText('€124.00').first()).toBeVisible();
	await expect(page.getByText('10,500 km').first()).toBeVisible();
});

test('a form explains what is missing and warns about unlikely readings', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	await addButton(page).click();
	await panel(page).getByRole('button', { name: 'Save' }).click();
	await expect(panel(page).getByText('Enter how much fuel you added')).toBeVisible();
	await expect(panel(page).getByLabel('Fuel', { exact: true })).toBeFocused();
	await panel(page).getByRole('button', { name: 'Odometer', exact: true }).click();
	await panel(page).getByLabel('Odometer', { exact: true }).fill('20000');
	await save(page);
	await addButton(page).click();
	await panel(page).getByLabel('Odometer', { exact: true }).fill('2000');
	await expect(panel(page).getByText('lower than your reading of 20,000 km')).toBeVisible();
	// The back button closes the panel instead of leaving the page
	await page.goBack();
	await expect(panel(page)).toBeHidden();
	await expect(page).toHaveURL('/');
});

test('a reading shows the distance since the one before', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	await addFueling(page, '10000', '40', '1.75');
	await save(page);
	for (const reading of ['10069', '11500']) {
		await addButton(page).click();
		await panel(page).getByRole('button', { name: 'Odometer', exact: true }).click();
		await panel(page).getByLabel('Odometer', { exact: true }).fill(reading);
		await save(page);
	}
	for (const path of ['/', '/log']) {
		await page.goto(path);
		await expect(page.getByText('+69 km', { exact: true })).toBeVisible();
		await expect(page.getByText('+1,431 km', { exact: true })).toBeVisible();
		await expect(page.getByText(/^[+-][\d,]+ km$/)).toHaveCount(2);
		await page.screenshot({ path: test.info().outputPath(`distance${path === '/' ? '' : '-log'}.png`) });
	}
});

test('works offline and syncs to another device afterwards', async ({ context, browser }) => {
	const user = newUser();
	const page = await signIn(context, user);
	await addVehicle(page);
	await synced(page);
	await offlineReady(page);
	await context.setOffline(true);

	// Every page opens without a connection, also after a restart of the app
	for (const [path, heading] of [['/log', 'Log'], ['/statistics', 'Statistics'], ['/reminders', 'Reminders'], ['/settings', 'Settings'], ['/', 'Passat Variant']]) {
		await page.goto(path);
		await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
	}
	if (isPhone(page)) await expect(page.getByText('Offline', { exact: true })).toBeVisible();

	await addFueling(page, '5000', '40', '1.7');
	await save(page);
	await expect(page.getByText('Saved on this device')).toBeVisible();
	await page.reload();
	await expect(page.getByText('Waiting', { exact: true })).toBeVisible();
	if (isPhone(page)) await page.getByRole('button', { name: 'Open menu' }).click();
	await page.getByRole('button', { name: /You are offline 1 entry waiting/ }).click();
	await expect(panel(page).getByText('nothing gets lost')).toBeVisible();
	await page.keyboard.press('Escape');

	await context.setOffline(false);
	await synced(page);
	await expect(page.getByText('Waiting', { exact: true })).toBeHidden();
	const other = await device(browser, user);
	await expect(other.getByText('€68.00').first()).toBeVisible();
	await other.context().close();
});

test('edit, delete, and undo', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	await addButton(page).click();
	await panel(page).getByRole('button', { name: 'Service', exact: true }).click();
	await panel(page).getByLabel('What was done?').fill('New battery');
	await panel(page).getByLabel('Cost').fill('189.9');
	await panel(page).getByRole('button', { name: 'Repair', exact: true }).click();
	await panel(page).getByLabel('New tag').fill('winter');
	await save(page);
	await page.goto('/log');
	await page.getByRole('button', { name: 'New battery' }).click();
	await expect(panel(page).getByRole('button', { name: 'Winter', exact: true })).toHaveAttribute('aria-pressed', 'true');
	await panel(page).getByLabel('Cost').fill('199');
	await save(page, 'Save changes');
	await expect(page.getByText('€199.00').first()).toBeVisible();
	await page.getByRole('button', { name: 'New battery' }).click();
	await panel(page).getByRole('button', { name: 'Delete' }).click();
	await expect(page.getByText('No entries yet')).toBeVisible();
	await page.getByRole('button', { name: 'Undo' }).click();
	await expect(page.getByRole('button', { name: 'New battery' })).toBeVisible();
});

test('a long title stays next to its icon in the log', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	const titles = ['Brake pads and discs replaced at the front and rear, brake fluid changed, and wheels balanced', 'Donaudampfschifffahrtsgesellschaft'.repeat(4)];
	for (const title of titles) {
		await addButton(page).click();
		await panel(page).getByRole('button', { name: 'Service', exact: true }).click();
		await panel(page).getByLabel('What was done?').fill(title);
		await panel(page).getByLabel('Cost').fill('480');
		await panel(page).getByRole('button', { name: 'Repair', exact: true }).click();
		await save(page);
	}
	await page.goto('/log');
	for (const title of titles) {
		const text = (await page.getByText(title, { exact: true }).boundingBox())!;
		const row = page.locator(isPhone(page) ? 'main li' : 'tbody tr').filter({ hasText: title });
		const icon = (await row.locator('svg').first().boundingBox())!;
		expect(icon.x + icon.width).toBeLessThan(text.x);
		expect(icon.y).toBeLessThan(text.y + text.height);
		expect(icon.y + icon.height).toBeGreaterThan(text.y);
	}
	expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
	await page.screenshot({ path: test.info().outputPath('log.png') });
});

test('recurring costs and reminders', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	await addButton(page).click();
	await panel(page).getByRole('button', { name: 'Other', exact: true }).click();
	await panel(page).getByLabel('What was it for?').fill('Insurance');
	await panel(page).getByLabel('Cost').fill('54,90');
	await panel(page).getByLabel('Date').fill('2026-12-01');
	await panel(page).getByRole('button', { name: 'Monthly' }).click();
	await expect(panel(page).getByText('Added again on Jan 1, 2027')).toBeVisible();
	await save(page);
	await page.goto('/reminders');
	await expect(page.getByText('Monthly, next on Jan 1, 2027')).toBeVisible();
	await expect(page.getByText('Dec 31, 2026, monthly')).toBeVisible();

	// A reading close to the date takes care of the reminder
	await page.goto('/');
	await addButton(page).click();
	await panel(page).getByRole('button', { name: 'Odometer', exact: true }).click();
	await panel(page).getByLabel('Date').fill('2026-12-30');
	await panel(page).getByLabel('Odometer', { exact: true }).fill('84000');
	await save(page);
	await page.goto('/reminders');
	await expect(page.getByText('Jan 31, 2027, monthly')).toBeVisible();

	await page.getByRole('button', { name: 'Add reminder' }).click();
	await panel(page).getByRole('button', { name: 'Something else' }).click();
	await panel(page).getByLabel('Remind me to').fill('Check tires');
	await panel(page).getByLabel('Date').fill('2026-12-20');
	await save(page, 'Save reminder');
	await expect(page.getByText('3 days overdue')).toBeVisible();
	await page.getByRole('button', { name: 'Done' }).click();
	await expect(page.getByText('Check tires')).toBeHidden();
});

test('import from the LubeLogger server, twice', async ({ context }) => {
	const page = await signIn(context);
	await page.getByRole('link', { name: /bring your history/ }).click();
	await page.getByLabel('LubeLogger address').fill('http://localhost:9101');
	await page.getByLabel('API key').fill('wrong');
	await page.getByRole('button', { name: 'Check what is there' }).click();
	await expect(page.getByRole('alert')).toContainText('did not accept the key');
	await importSample(page);
	await expect(page.getByText('€226.30')).toBeVisible();
	await expect(page.getByText('83,694 km').first()).toBeVisible();

	await page.goto('/statistics');
	await expect(page.getByText('€3,137.57')).toBeVisible();
	await expect(page.getByText('12,067 km', { exact: true })).toBeVisible();
	await page.getByRole('button', { name: 'Yearly' }).click();
	await expect(page.getByText('€16,211.15')).toBeVisible();
	await expect(page.getByText('71,854 km', { exact: true })).toBeVisible();

	await synced(page);
	await page.goto('/settings/import');
	await page.getByLabel('LubeLogger address').fill('http://localhost:9101');
	await page.getByLabel('API key').fill('secret');
	await page.getByRole('button', { name: 'Check what is there' }).click();
	await expect(page.getByRole('group', { name: 'Review' })).toBeFocused();
	await expect(page.getByLabel(/Import into/)).toHaveValue('ll-vehicle-1');
	await expect(page.getByRole('button', { name: 'Nothing new to import' })).toBeDisabled();
});

test('a slow first sync does not clear a form', async ({ context }) => {
	const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
	await context.route('**/api/me', async (route) => {
		if (route.request().method() === 'GET') await wait(700);
		await route.continue();
	});
	await context.route('**/api/sync', async (route) => {
		await wait(1000);
		await route.continue();
	});
	const page = await signIn(context);
	// The device knows who is signed in, but leaves the page before the first sync is done
	await page.waitForFunction(() => localStorage.getItem('glovebox.user'));
	const firstSync = page.waitForResponse('**/api/sync');
	await page.goto('/settings/import');
	const address = page.getByLabel('LubeLogger address');
	await address.fill('http://localhost:9101');
	await firstSync;
	await expect(address).toHaveValue('http://localhost:9101');
});

test('import from CSV files', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	await page.goto('/settings/import');
	await page.getByRole('button', { name: 'From CSV files' }).click();
	const file = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
	await page.getByLabel('Choose your CSV files').setInputFiles([
		file('fuel.csv', 'date,odometer,fuelconsumed,cost,fueleconomy,isfilltofull,missedfuelup,notes,tags\n13.12.2026,83.000,"40,5","70,88 €",0,True,False,,\n'),
		file('unclear.csv', 'date,description,cost,notes,odometer,tags\n14.12.2026,Bumper,"1.250,00 €",,83.100,\n'),
		file('other.csv', 'a,b\n1,2\n')
	]);
	await expect(page.getByText('other.csv does not look like')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Check what is there' })).toBeDisabled();
	await page.getByLabel('What is in unclear.csv?').selectOption('repair');
	await page.getByRole('button', { name: 'Check what is there' }).click();
	await page.getByRole('button', { name: 'Import 2 records' }).click();
	await expect(page.getByRole('heading', { name: '2 records imported' })).toBeVisible();
	await page.goto('/log');
	await expect(page.getByText('€1,250.00').first()).toBeVisible();
	await expect(page.getByText('€70.88').first()).toBeVisible();
});

test('a push message shows a notification, and its link opens the right form', async ({ context }) => {
	await context.grantPermissions(['notifications']);
	const page = await signIn(context);
	await addVehicle(page);
	await offlineReady(page);
	// Chromium sometimes leaves a notification out of getNotifications(), so this records what is shown
	const worker = context.serviceWorkers()[0];
	await worker.evaluate(() => {
		const scope = self as unknown as { registration: ServiceWorkerRegistration; shown: unknown[] };
		const show = scope.registration.showNotification.bind(scope.registration);
		scope.shown = [];
		scope.registration.showNotification = async (title, options) => {
			await show(title, options);
			scope.shown.push([title, options?.data.url]);
		};
	});
	const cdp = await context.newCDPSession(page);
	const registration = new Promise<string>((resolve) =>
		cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => e.registrations[0] && resolve(e.registrations[0].registrationId))
	);
	await cdp.send('ServiceWorker.enable');
	await cdp.send('ServiceWorker.deliverPushMessage', {
		origin: new URL(page.url()).origin,
		registrationId: await registration,
		data: JSON.stringify({ title: 'What does the odometer say?', body: 'Tap', url: '/?add=odometer', tag: 'x' })
	});
	await expect
		.poll(() => worker.evaluate(() => (self as unknown as { shown: unknown[] }).shown))
		.toEqual([['What does the odometer say?', '/?add=odometer']]);
	await page.goto('/?add=odometer');
	await expect(panel(page).getByLabel('Odometer', { exact: true })).toBeVisible();
	await page.goBack();
	await expect(panel(page)).toBeHidden();
	await expect(page).toHaveURL('/');
});

test('the distance bars show their value', async ({ context }) => {
	const page = await signIn(context);
	await importSample(page);
	// Forgets where the mouse was during the import, which would end a tap at once
	await page.goto('/');
	const bar = page.getByRole('button', { name: /^November 2026: [\d,]+ km$/ });
	const text = (await bar.textContent())!.trim();
	await (isPhone(page) ? bar.tap() : bar.hover());
	await expect(page.locator('.tip')).toHaveText(/^November 2026\s*[\d,]+ km$/);
	expect(text).toContain((await page.locator('.tip .num').textContent())!);
});

test('a chart is one stop for the Tab key, and its value can be hovered', async ({ context }) => {
	const page = await signIn(context);
	await importSample(page);
	await page.goto('/statistics');
	for (const [name, next] of [['Costs', 'Distance'], ['Distance', 'Fuel consumption']]) {
		const bars = page.getByRole('toolbar', { name }).getByRole('button');
		await bars.last().focus();
		await page.keyboard.press('ArrowLeft');
		await expect(bars.nth(10)).toBeFocused();
		await expect(page.locator('.tip')).toContainText('November 2026');
		await page.keyboard.press('Home');
		await expect(bars.first()).toBeFocused();
		await page.keyboard.press('Tab');
		await expect(page.getByRole('toolbar', { name: next }).getByRole('button').last()).toBeFocused();
		await page.keyboard.press('Shift+Tab');
		await expect(bars.first()).toBeFocused();
	}
	if (isPhone(page)) return;
	await page.evaluate(() => (document.activeElement as HTMLElement).blur());
	for (const path of ['/statistics', '/']) {
		await page.goto(path);
		const bars = page.getByRole('toolbar').first().getByRole('button');
		await bars.nth(3).hover();
		const from = (await bars.nth(3).boundingBox())!;
		const tip = (await page.locator('.tip').boundingBox())!;
		await page.mouse.move(from.x + from.width / 2, tip.y + 8, { steps: 25 });
		await expect(page.locator('.tip')).toContainText('April 2026');
		await page.keyboard.press('Escape');
		await expect(page.locator('.tip')).toBeHidden();
	}
});

test('language and theme are remembered', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	await page.goto('/settings');
	await page.getByRole('button', { name: 'Dark', exact: true }).click();
	await page.getByRole('button', { name: 'Deutsch' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Einstellungen' })).toBeVisible();
	await expect(page.locator('html')).toHaveClass(/dark/);
	await expect(page.locator('html')).toHaveAttribute('lang', 'de');
	await page.goto('/');
	await expect(page.getByText('0,00 €').filter({ visible: true }).first()).toBeVisible();
});

test('the focus returns to where it was when a panel closes', async ({ context }) => {
	const page = await signIn(context);
	await expect(page).toHaveTitle('Welcome to Glovebox');
	await addVehicle(page);
	await addButton(page).press('Enter');
	await expect(panel(page)).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(panel(page)).toBeHidden();
	await expect(addButton(page)).toBeFocused();
	if (!isPhone(page)) return;
	// Also when one panel took the place of another
	const menu = page.getByRole('button', { name: 'Open menu' });
	await menu.press('Enter');
	await panel(page).getByRole('button', { name: /^Switch vehicle/ }).press('Enter');
	await expect(page.getByRole('heading', { name: 'Vehicles' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(panel(page)).toBeHidden();
	await expect(menu).toBeFocused();
});

test('a problem while saving shows inside the open panel', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	await addButton(page).click();
	await panel(page).getByRole('button', { name: 'Odometer', exact: true }).click();
	await panel(page).getByLabel('Odometer', { exact: true }).fill('100');
	await page.evaluate(() => {
		IDBObjectStore.prototype.put = () => { throw new Error('No storage left'); };
	});
	await panel(page).getByRole('button', { name: 'Save', exact: true }).click();
	const status = panel(page).getByRole('status').filter({ hasText: 'could not be saved' });
	await expect(status).toBeVisible();
	await status.getByRole('button', { name: 'OK' }).click();
	await expect(page.getByText('could not be saved')).toBeHidden();
});

test('fields are described by their unit, and by an error only once there is one', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	await addButton(page).click();
	const fuel = panel(page).getByLabel('Fuel', { exact: true });
	await expect(fuel).toHaveAccessibleDescription('L');
	await panel(page).getByRole('button', { name: 'Save' }).click();
	await expect(fuel).toHaveAccessibleDescription(/^L Enter how much fuel you added/);
	await page.goto('/reminders');
	await page.getByRole('button', { name: 'Add reminder' }).click();
	await panel(page).getByRole('button', { name: 'Something else' }).click();
	const title = panel(page).getByLabel('Remind me to');
	await expect(title).toHaveAccessibleDescription('');
	await panel(page).getByRole('button', { name: 'Save reminder' }).click();
	await expect(title).toBeFocused();
	await expect(title).toHaveAccessibleDescription('Enter a short name.');
});

test('the log says what a search leaves over, and goes on at the first older entry', async ({ context }) => {
	const page = await signIn(context);
	await importSample(page);
	await page.goto('/log');
	const status = page.getByRole('main').getByRole('status');
	await expect(status).toHaveText(/^\d+ entries, €[\d,.]+ in total$/);
	const entries = page.locator(isPhone(page) ? 'main li > button' : 'tbody button');
	await expect(entries).toHaveCount(60);
	await page.getByRole('button', { name: 'Show older entries' }).press('Enter');
	await expect(entries.nth(60)).toBeFocused();
	await page.getByRole('searchbox').fill('nothing like this');
	await expect(status).toHaveText(/^No entries match/);
});

test('high contrast mode still shows what is selected and switched on', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	await page.emulateMedia({ forcedColors: 'active' });
	await page.goto('/reminders');
	await page.getByRole('button', { name: 'Add reminder' }).click();
	const background = (name: string, role: 'button' | 'switch' = 'button') =>
		panel(page).getByRole(role, { name, exact: role === 'button' }).evaluate((e) => getComputedStyle(e).backgroundColor);
	expect(await background('Monthly')).not.toBe(await background('Yearly'));
	const on = await background('Push notification', 'switch');
	await panel(page).getByRole('switch').click();
	await expect.poll(() => background('Push notification', 'switch')).not.toBe(on);
});

test('the overview can show the whole year', async ({ context }) => {
	const page = await signIn(context);
	await importSample(page);
	await expect(page.getByRole('heading', { name: 'December so far' })).toBeVisible();
	await expect(page.getByText('€226.30')).toBeVisible();
	await page.goto('/settings');
	await page.getByRole('button', { name: 'This year' }).click();
	await page.goto('/');
	await expect(page.getByRole('heading', { name: '2026 so far' })).toBeVisible();
	await expect(page.getByText('€3,137.57')).toBeVisible();
	await expect(page.getByText(/^2025 was €/).filter({ visible: true })).toBeVisible();
	if (!isPhone(page)) await expect(page.getByText('12,067 km so far in 2026')).toBeVisible();
	await page.goto('/settings');
	await page.getByRole('button', { name: 'This month' }).click();
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'December so far' })).toBeVisible();
});

test('new entries start with the chosen type', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	const startsWith = async (type: string) => {
		await addButton(page).click();
		await expect(panel(page).getByRole('button', { name: type, exact: true })).toHaveAttribute('aria-pressed', 'true');
		await page.goBack();
		await expect(panel(page)).toBeHidden();
	};
	await startsWith('Fuel');
	await page.goto('/settings');
	const choice = page.getByRole('group', { name: 'New entries start with' });
	await expect(choice.getByRole('button', { name: 'Fuel' })).toHaveAttribute('aria-pressed', 'true');
	await choice.getByRole('button', { name: 'Service' }).click();
	await page.goto('/');
	await startsWith('Service');
	// A button for a certain type still opens that type
	await page.getByRole('button', { name: /^Update( reading)?$/ }).filter({ visible: true }).click();
	await expect(panel(page).getByRole('button', { name: 'Odometer', exact: true })).toHaveAttribute('aria-pressed', 'true');
	await page.goBack();
	await page.goto('/settings');
	await choice.getByRole('button', { name: 'Fuel' }).click();
	await page.goto('/');
	await startsWith('Fuel');
});

test('an expired session keeps the data and asks to sign in again', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	await synced(page);
	await context.clearCookies({ name: 'glovebox_session' });
	await page.reload();
	await expect(page.getByRole('heading', { level: 1, name: 'Passat Variant' })).toBeVisible();
	if (isPhone(page)) await page.getByRole('button', { name: 'Open menu' }).click();
	await page.getByRole('button', { name: /Sign in to sync/ }).click();
	await panel(page).getByRole('link', { name: 'Sign in with Mock ID' }).click();
	await expect(page.getByRole('heading', { level: 1, name: 'Passat Variant' })).toBeVisible();
});

test('the name comes from the profile if the ID token has none', async ({ context, browser }) => {
	const page = await signIn(context, `slim-${newUser()}`);
	await page.goto('/settings');
	await expect(page.getByText('Signed in as Slim Driver')).toBeVisible();
	const silent = await device(browser, `slim-private-${newUser()}`);
	await silent.goto('/settings');
	await expect(silent.getByText('Signed in with Mock ID')).toBeVisible();
	await silent.context().close();
});

test('the sign-in page follows the browser language until one is chosen', async ({ browser }) => {
	const context = await browser.newContext({ locale: 'fr-FR' });
	const page = await context.newPage();
	await page.goto('/sign-in');
	await expect(page.getByRole('link', { name: 'Sign in with Mock ID' })).toBeVisible();
	// The same browser is switched to German later
	await page.addInitScript(() => Object.defineProperty(navigator, 'languages', { get: () => ['fr-FR', 'de-AT', 'en'] }));
	await page.reload();
	await expect(page.getByRole('link', { name: 'Mit Mock ID anmelden' })).toBeVisible();
	await expect(page.locator('html')).toHaveAttribute('lang', 'de');
	await page.evaluate(() => localStorage.setItem('glovebox.language', 'en'));
	await page.reload();
	await expect(page.getByRole('link', { name: 'Sign in with Mock ID' })).toBeVisible();
	await context.close();
});

test('signing out removes the data from the device', async ({ context }) => {
	const page = await signIn(context);
	await addVehicle(page);
	await synced(page);
	await page.goto('/settings');
	page.on('dialog', (d) => d.accept());
	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL('/sign-in');
	expect(await page.evaluate(async () => (await indexedDB.databases()).filter((d) => d.name?.startsWith('glovebox-')).length)).toBe(0);
	await page.goto('/');
	await expect(page).toHaveURL('/sign-in');
});

test('the API is closed without a session', async ({ request }) => {
	for (const [method, path] of [['GET', '/api/me'], ['POST', '/api/sync'], ['GET', '/api/push'], ['POST', '/api/import/lubelogger']] as const) {
		expect((await request.fetch(path, { method, data: method === 'POST' ? {} : undefined })).status()).toBe(401);
	}
});

for (const scheme of ['light', 'dark'] as const) {
	test(`accessibility, ${scheme}`, async ({ browser }, info) => {
		const context = await browser.newContext({ ...info.project.use, colorScheme: scheme, reducedMotion: 'reduce' });
		const page = await signIn(context);
		await importSample(page);
		const check = async (where: string) => {
			const { violations } = await new AxeBuilder({ page }).analyze();
			expect.soft(violations.map((v) => `${where}: ${v.id} ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([]);
		};
		for (const path of ['/', '/log', '/statistics', '/reminders', '/settings', '/settings/import']) {
			await page.goto(path);
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
			await check(path);
		}
		await page.goto('/');
		await addButton(page).click();
		await check('entry form');
		await panel(page).getByRole('button', { name: 'Other', exact: true }).click();
		await check('cost form');
		await page.goto('/statistics');
		await page.getByRole('button', { name: 'Show table' }).click();
		await check('statistics table');
		await page.goto('/reminders');
		await page.getByRole('button', { name: 'Add reminder' }).click();
		await panel(page).getByRole('button', { name: 'Something else' }).click();
		await panel(page).getByRole('button', { name: 'Save reminder' }).click();
		await check('reminder form with errors');
		await context.close();
	});
}
