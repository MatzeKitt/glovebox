<div align="center">
	<picture>
		<source media="(prefers-color-scheme: dark)" srcset="static/icons/icon-512-light.png">
		<img src="static/icons/icon-512.png" alt="Glovebox logo" height="128" width="128">
	</picture>

<h1>Glovebox</h1>

<p>Keeps track of your car: odometer, fuel, service, other costs, and reminders. Works completely offline as an installed app and syncs between your devices.</p>

<p>
	<picture>
		<source media="(prefers-color-scheme: dark)" srcset=".github/assets/glovebox-overview-dark.png">
		<img src=".github/assets/glovebox-overview.png" alt="Overview in Glovebox with the odometer reading, the distance and costs of the month, the latest entries, and what is coming up." height="400" width="604">
	</picture>
	<picture>
		<source media="(prefers-color-scheme: dark)" srcset=".github/assets/glovebox-statistics-dark.png">
		<img src=".github/assets/glovebox-statistics.png" alt="Statistics page on a phone, with the costs of each month by type and the distance driven." height="400" width="174">
	</picture>
</p>
</div>

## Set up

You need Docker, an HTTPS proxy, and an OpenID Connect provider for signing in, such as [Pocket ID](https://pocket-id.org), Authelia, Authentik, or Keycloak. Glovebox has no passwords of its own.

1. In your provider, create an OIDC client with the callback URL `https://glovebox.example.com/auth/callback`. If it asks, choose a confidential client, the authorization code flow, the scopes `openid` and `profile`, and `client_secret_post` for sending the secret. PKCE (S256) is always used. Everyone who may use this client can sign in and gets their own, empty garage. Restrict it to a group if you want to limit that.
2. Copy `.env.example` to `.env` and fill it in. With a provider other than Pocket ID, set `OIDC_NAME`, so the sign-in button shows its name.
3. Run `docker compose up -d --build`.
4. Point your proxy to `127.0.0.1:3000`.

HTTPS is not optional: browsers only allow offline use and push notifications on secure addresses.

### Use the published image

Pushing a version tag runs all tests with GitHub Actions, then builds an image for x86 and ARM64 and publishes it to the GitHub registry:

```sh
git tag v0.3.0 && git push origin v0.3.0
```

On your server, replace `build: .` in `compose.yaml` with `image: ghcr.io/matzekitt/glovebox:latest`. It then only needs `compose.yaml` and `.env`.

### On your phone

Open Glovebox in the browser and add it to the home screen. On iPhone and iPad, push notifications only work from there. Turn them on under Reminders.

### Import from LubeLogger

Settings, then Import from LubeLogger. Glovebox reads your server with an API key that has view access, or takes the CSV files that LubeLogger exports. You can repeat the import: records you already have are skipped. The Glovebox server must be able to reach the LubeLogger address.

### Update and backup

- **Update:** get the new code and run `docker compose up -d --build`. With the published image, run `docker compose pull && docker compose up -d`. The database is migrated when the app starts.
- **Backup:** everything is in `glovebox.db` in the `glovebox` volume. Copy it while the container is stopped, or together with the `-wal` file next to it. The file also holds the keys for push notifications.

## Develop

Requires Node.js 22.17 or later.

```sh
npm install
cp .env.example .env   # ORIGIN=http://localhost:5173
npm run dev
```

| Command | What it does |
|---|---|
| `npm run check` | Checks types |
| `npm test` | Tests syncing, dates, statistics, and the import |
| `npm run test:e2e` | Builds the app and tests it in a browser, with stand-ins for the sign-in provider and LubeLogger. Run `npx playwright install chromium` once before |
| `npm run db:generate` | Creates a migration after a change to `src/lib/server/db/schema.ts` |
| `npm run icons` | Draws the app icons again |

### How it works

- **`src/lib/domain`** holds the logic that both sides share, without any dependency on the browser or the server.
- **`src/lib/client`** keeps all data in IndexedDB. Pages only ever read from there. Every change is stored first and synced afterwards.
- **`src/lib/server`** stores each record as JSON with a counter. A device asks for everything after the last counter it has seen. If a record was changed twice, the newest edit wins, and deleting counts as an edit.
- **`src/service-worker`** keeps the app itself on the device and shows push notifications.
- Every 30 seconds, the server adds recurring costs that are due and sends reminders, in the time zone of each person.
- Texts are in `messages/en.json` and `messages/de.json`.

## License

[MIT](LICENSE)
