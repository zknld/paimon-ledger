# Paimon's Ledger

Paimon's Ledger is a self-hosted savings planner for Genshin Impact. Set character and weapon goals, keep a history of your Primogems, wishes, and banner pity, and see how your current savings compare with your plans.

> Forecasts and the built-in version schedule are estimates. Keep regular backups of your data.

## What it does

- Plan for featured characters and weapons, including character constellations and target game versions.
- Track multiple goals, with one active goal at a time.
- Record dated balances and banner state, including Primogems, wishes, character pity and guarantee, Capturing Radiance state, and weapon pity and Fate Points.
- Review savings progress, history, and forecasts on the dashboard; search and manage past entries in the logbook.
- Optionally personalize character and weapon forecasts with your own banner statistics.
- Browse the in-app version schedule and export or restore your data as a JSON backup.

## Docker Compose

### Requirements

Docker Engine and the Docker Compose plugin (Compose v2).

### Install

1. Create a folder for the installation and place the project's [Docker Compose file](docker-compose.yaml) in it.
2. Open `docker-compose.yaml` and replace `your_secure_password` with a strong, private password.
3. From that folder, start the app:

	```sh
	docker compose up -d
	```

4. Open [http://localhost:3000](http://localhost:3000) and sign in with the password you configured.

The Compose file uses the published `stable` image and publishes port `3000`. Persistent application data, including the SQLite database and session key, is stored in the `./data` folder beside the Compose file. Keep this folder when upgrading or moving the installation.

### Update and stop

To pull the latest stable image and recreate the container:

```sh
docker compose pull
docker compose up -d
```

To stop the app without deleting its data:

```sh
docker compose down
```

### Network access

For access beyond your own machine, put the app behind HTTPS and restrict access to a network you trust. If using a trusted reverse proxy, you may set `APP_TRUSTED_CLIENT_IP_HEADER` in the Compose file to a header that the proxy overwrites with the visitor's IP address (for example, `x-real-ip`). Leave it unset for direct access; do not trust a client-supplied header.

## Data and forecasts

Use **Settings** to export a JSON backup or restore one. Restoring replaces the data in that installation. Docker data also lives in `./data`; back up both the app data directory and, periodically, an export from Settings.

Paimon's Ledger does not connect to your game account or import wish history. Forecasts are estimates, not guarantees, and game rules or the version schedule may change. Check the in-game Wish Details for current banner rules.

## Project information

See the [changelog](CHANGELOG.md) for release history. Paimon's Ledger is distributed under a [custom non-commercial share-alike license](LICENSE); it is source-available, not an OSI-approved Open Source license.

## Disclaimer

Paimon's Ledger is an independent project and is not affiliated with or endorsed by HoYoverse. Genshin Impact and related names belong to their respective owners. Projections are for guidance only.