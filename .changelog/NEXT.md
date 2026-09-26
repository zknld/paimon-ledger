# 1.1.0A · Alpha

## Added

- Added a fixed bottom navigation for mobile layouts, with links to all main sections.
- Goal cards are now keyboard-operable, and goal/log forms use native modal dialogs with focus management and Escape handling.
- Added a character forecast with expected cost, 80th-percentile cost, target probability, and a separate hard-pity guarantee ceiling.
- Added current/target constellation tracking, weapon hard-pity planning, and Lightrace designated-item planning.
- Daily snapshots now capture known Capturing Radiance, weapon, and Lightrace state.

## Changed

- Concurrent page and sidebar requests for goals and logs now share an in-flight request; data-change events invalidate affected requests.
- Goal copy estimates now count only the missing constellations and use the modeled expected promotional-character cost.
- Soft pity is identified as community-estimated; weapon forecast displays only a hard-pity bound.

## Fixed

- Added a confirmation before importing a backup that replaces existing data.
- Login throttling now trusts a client IP header only when explicitly configured for a trusted reverse proxy.
- The dashboard now calculates average daily wish-equivalent changes across the elapsed days, includes direct wishes, and uses matching labels and units.
- Dashboard keeps the chronologically newest snapshot selected after a historical entry is added.
- Editing a goal now saves its character list atomically with the goal details and recalculates the target character copies from constellation counts. Invalid character data is rejected.
- SQLite migrations preserve existing installations while adding account state; version-one backups still import with safe defaults.
- Tests cover pity boundaries, projection probability, weapon/Lightrace guarantees, snapshots, migrations, and backup rollback.
