import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = 'http://localhost:4173';

export default defineConfig({
	testDir: 'tests/e2e',
	fullyParallel: true,
	workers: '40%',
	timeout: 30_000,
	expect: { timeout: 7_000 },
	reporter: 'line',
	use: { baseURL: url, locale: 'en-US', timezoneId: 'Europe/Berlin', trace: 'retain-on-failure', serviceWorkers: 'allow' },
	// The full browser, because the lighter headless shell can't show notifications
	projects: [
		{ name: 'desktop', use: { ...devices['Desktop Chrome'], channel: 'chromium', viewport: { width: 1360, height: 900 } } },
		{ name: 'phone', use: { ...devices['Pixel 7'], channel: 'chromium', viewport: { width: 390, height: 844 } } }
	],
	webServer: [
		{ command: 'node tests/e2e/mock-servers.mjs', url: 'http://localhost:9100/jwks', reuseExistingServer: true },
		{
			command: 'node build',
			url: `${url}/sign-in`,
			reuseExistingServer: true,
			env: {
				PORT: '4173',
				ORIGIN: url,
				OIDC_ISSUER: 'http://localhost:9100',
				OIDC_CLIENT_ID: 'glovebox',
				OIDC_CLIENT_SECRET: 'secret',
				OIDC_NAME: 'Mock ID',
				DATA_DIR: mkdtempSync(join(tmpdir(), 'glovebox-test-'))
			}
		}
	]
});
