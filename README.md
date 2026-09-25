# Paimon's Ledger

**Version 1.0.0A · Alpha**

Paimon's Ledger is a personal planner for organizing your Genshin Impact wish savings. Set goals, record Primogems and pity, and view an estimate of how many featured characters you could obtain with your resources.

> **Alpha status:** The application is still in development. Features, schedules, and estimates may change. Back up your data regularly.

## Features

- Create savings goals with a wish target, characters, constellations, and an optional target version.
- Keep multiple goals and choose which one is active. Only one goal can be active at a time.
- Record a goal's status by date: Primogems, available wishes, character-banner pity, and whether the next featured 5-star is guaranteed.
- View your available wishes, goal progress, recorded pity, recent activity, and savings pace on the dashboard.
- See an estimate of featured characters in favorable, average, and unfavorable scenarios.
- Review, search, and delete entries in the log.
- Export goals, characters, and entries to a JSON file, restore them from a backup, or delete all data for this installation.
- Check the integrated version and phase calendar.

## How it works

1. Sign in with the password for this installation.
2. Create a goal and add the characters you want to include, along with their constellations and, if known, their version.
3. Record your resource totals periodically. Each goal can have one entry per date.
4. Use the dashboard to track the active goal; the log keeps the history for your goals.

Available wishes are calculated as direct wishes plus the number of whole wishes available from your recorded Primogems: **160 Primogems equal 1 wish**. Any remaining Primogems that do not make up a full wish are not included in this total.

The dashboard uses the most recent entry for the active goal. Each entry should therefore reflect your total resources on that date, not just what you have earned since the previous entry.

## Estimates

Projections are estimates, not exact probabilities. As a reference, the favorable scenario uses about 80 wishes per featured character, assuming you win the 50/50; the average scenario uses 100 wishes per character; and the unfavorable scenario accounts for losing the 50/50 and reaching the hard pity limit. Your recorded pity is applied to the next 5-star and is not added again for later copies.

Results are capped at the number of copies specified in the goal. The application does not access your account or import the game's wish history, and it cannot guarantee any outcome. The version calendar may also become outdated.

## Your data

Your data belongs to the installation you are using. In **Settings**, you can export a JSON backup, import a previous backup, or delete everything. Importing a backup replaces the current data for that installation.

## Docker Compose

The project includes a [Docker Compose configuration](docker-compose.yaml) for running Paimon's Ledger. It uses the published `stable` image, makes the app available on port `3000`, and stores its data in the local `./data` directory. The container prepares the directory permissions automatically. Before starting the app, replace the example `APP_PASSWORD` value in the Compose file with a secure password.

For release history, see the [changelog](CHANGELOG.md) and the [1.0.0A release notes](.changelog/1.0.0A.md).

## License

Paimon's Ledger is distributed under the [Paimon's Ledger Non-Commercial Share-Alike License](LICENSE). It permits free non-commercial use and modification, requires attribution to the original project, and requires publicly sharing modified source when distributing or hosting modifications. This is a custom source-available license, not an OSI-approved Open Source license.

## Disclaimer

Paimon's Ledger is an independent project and is not affiliated with or endorsed by HoYoverse. Genshin Impact and related names belong to their respective owners. Projections are for guidance only.
