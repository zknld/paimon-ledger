<div align="center">

<img src="./public/assets/wish.png" alt="Paimon's Ledger icon" width="128">

# Paimon's Ledger

Paimon's Ledger is a self-hosted savings planner for Genshin Impact. Set character and weapon goals, keep a history of your Primogems, wishes, and banner pity, and see how your current savings compare with your plans.

[What it does](#what-it-does) · [Docker Compose](#docker-compose) · [Data & forecasts](#data-and-forecasts) · [Project info](#project-information) · [GitHub](https://github.com/zknld/paimon-ledger)

</div>

---

> Forecasts and the built-in version schedule are estimates. Keep regular backups of your data.

> [!IMPORTANT]
> **Important notice:** Paimon's Ledger is a personal project developed with the assistance of AI. I am not a professional software developer, and the code has not been independently audited. I cannot guarantee that it is robust, suitable for production use, or secure. Use it at your own discretion and keep regular backups of your data.
>
> Probability forecasts are estimates based on research into publicly available information and modeled game mechanics. They may be incomplete or inaccurate and do not guarantee any outcome in-game. I cannot guarantee that the application or its calculations are error-free.
>
> *More Metatron, less Phanes — give me servers and networks to manage, not code to write.*

> [!NOTE]
> **Repository and Docker image:** The project is hosted on [GitHub](https://github.com/zknld/paimon-ledger), with releases and the published container image on GitHub Container Registry at `ghcr.io/zknld/paimon-ledger`. The image package must be public for anonymous pulls; if it is private, authenticate to `ghcr.io` before starting Compose. This is a personal, non-production service and is not intended for general public use. If you cannot access the published image, use the separate `docker-compose.local.yaml` to build from the included `Dockerfile`.

## What it does

### Goals & tracking
- **Goal planning:** Plan for featured characters and weapons, including current and target character constellations and target game versions.
- **Multiple goals:** Track multiple goals, with one active goal at a time. Every goal uses the same savings logbook.
- **Manual snapshots:** Record dated savings snapshots independently of goals. Entries remain in the shared logbook if a goal is deleted, and include game versions and banner state such as Primogems, direct wishes, character pity and guarantee, Capturing Radiance state, and weapon pity and Fate Points.

### Dashboard & forecasts
- **Dashboard & trends:** Review goal progress, recent entries, and an interactive savings trend on the dashboard. The trend supports 7-day, 14-day, 30-day, 90-day, one-year, and all-time ranges, and needs at least two entries. Daily Pace needs at least three entries on different dates.
- **Forecast comparisons:** Compare character and weapon forecasts, including success probabilities, expected costs, and hard-pity worst cases. The combined goal forecast uses a shared wish budget and includes an 80%-odds cost ceiling.
- **Personal statistics:** Optionally enter personal banner statistics. Historical pity averages are descriptive; custom character 50:50 and weapon target success rates affect estimates only.
- **Version schedule:** Browse the built-in version and phase schedule, with a countdown for target versions in the schedule. Upcoming dates are estimates.

### Management & updates
- **Data control:** Export and restore JSON backups, manage forecast settings, or delete this installation's saved tracker data.
- **Release checks:** The app can show links to available releases and a **What's New** dialog after an update; an unavailable release feed does not prevent normal app use.

## Docker Compose

### Local development

`pnpm dev` loads `APP_PASSWORD` from `private/DEV.ENV` so you can test the login locally. Keep this file private; it is excluded from Git.

### Requirements

Docker Engine and the Docker Compose plugin (Compose v2).

### Publishing

The `publish.ps1` release flow publishes version and channel tags to GitHub Container Registry. Its `GITHUB_TOKEN` must have GitHub Packages write access and access to the repository. Make the package public to allow anonymous pulls.

### Install

1. Create a folder for the installation and place the project's [Docker Compose file](docker-compose.yaml) in it.
2. Open `docker-compose.yaml` and replace `your_secure_password` with a strong, private password.
3. From that folder, start the app:

   ```sh
   docker compose up -d
   ```

4. Open [http://localhost:3000](http://localhost:3000) and sign in with the password you configured.

### At a glance

| Setting | Details |
| --- | --- |
| **Published image** | `ghcr.io/zknld/paimon-ledger:stable` |
| **Local build** | `docker-compose.local.yaml` builds `paimons-ledger:local` from the included `Dockerfile` |
| **Port** | Publishes port `3000` |
| **Authentication** | One password for the entire installation; there are no separate user accounts |
| **`./data`** | Persistent application data beside the Compose file, including the SQLite database and session key |
| **`./backup`** | Automatic SQLite snapshots made before a detected app-version change or legacy database filename migration |

Keep both `./data` and `./backup` when upgrading or moving the installation.

### Build locally from the Dockerfile

If you cannot access the published image, download or clone the project source. In `docker-compose.local.yaml`, replace `your_secure_password` with a strong, private password under `environment.APP_PASSWORD`, then build and start the image. No `.env` file is used. Do not commit or publish a real password.

Stop any existing Paimon's Ledger container first, then build and start the local image from the project folder:

```sh
docker compose -f docker-compose.local.yaml up -d --build
```

### Update and stop

To pull the latest published image and recreate the container:

```sh
docker compose pull
docker compose up -d
```

For a local build, update the project source and run `docker compose -f docker-compose.local.yaml up -d --build` instead.

To stop the app without deleting its data:

```sh
docker compose down
```

### Network access

For access beyond your own machine, put the app behind HTTPS and restrict access to a network you trust.

If using a trusted reverse proxy, you may set `APP_TRUSTED_CLIENT_IP_HEADER` in the Compose file to a header that the proxy overwrites with the visitor's IP address (for example, `x-real-ip`). Leave it unset for direct access; do not trust a client-supplied header.

## Data and forecasts

- **Backups & storage:** Use **Settings** to export a JSON backup or restore one. Importing a full backup replaces the saved tracker data, so export first if you need to keep the current data. Settings can also delete all saved tracker data. Docker stores the database and session key in `./data` and automatic version-change snapshots in `./backup`; keep both folders and periodically store a JSON export separately. Automatic snapshots are an extra safeguard, not a replacement for independent backups.
- **Manual entry:** All savings and banner entries are recorded manually. Paimon's Ledger does not connect to your game account or import wish history. Forecasts are estimates, not guarantees, and game rules or the version schedule may change. Check the in-game Wish Details for current banner rules.
- **Calculation details:** Forecast probabilities use whole executable wishes: Primogems are converted with `floor(Primogems / 160)`, while any remainder stays in your balance. Historical average pity is descriptive and does not change the standard soft-pity curve; optional personal success rates affect estimates only.

## Project information

| | |
| --- | --- |
| **Repository** | [GitHub](https://github.com/zknld/paimon-ledger) |
| **Release history** | See the [changelog](CHANGELOG.md) |
| **License** | Original code licensed under the GNU Affero General Public License v3.0 ([AGPL-3.0](LICENSE)). Third-party software and materials remain subject to their own licenses. |
| **Copyright** | Copyright (C) 2026 Sparkle. |

---

## Disclaimer

Paimon's Ledger is an independent project and is not affiliated with or endorsed by HoYoverse. Genshin Impact and related names belong to their respective owners. Projections are for guidance only.