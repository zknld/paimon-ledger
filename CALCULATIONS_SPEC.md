# Paimon's Ledger — Calculations Specification (`CALCULATIONS_SPEC.md`)

**Version:** `2.0.0`  
**Source of truth:** `lib/calculations.ts`  
**Verified by:** `lib/calculations.test.ts`

This document describes the exact probabilistic model, constants, state transitions, worst-case rules, and Golden Tests implemented in `lib/calculations.ts`. All probability distributions are computed via **exact discrete convolution** (no Monte Carlo sampling).

---

## 1. Constants

| Constant | Value | Description |
| --- | --- | --- |
| `CHARACTER_FEATURED_RATE` | `0.5` | Base 50/50 probability of obtaining the featured 5★ character |
| `CHARACTER_HARD_PITY` | `90` | Guaranteed 5★ character pull |
| `CHARACTER_SOFT_PITY_START` | `74` | First pull with increased character 5★ rate |
| `CHARACTER_SOFT_PITY_INCREMENT` | `0.06` | Linear rate increase per pull starting at pull 74 (base `0.006`) |
| `CAPTURING_RADIANCE_MIN` | `0` | Minimum Capturing Radiance counter |
| `CAPTURING_RADIANCE_MAX` | `3` | Maximum Capturing Radiance counter (guaranteed next 50/50) |
| `CAPTURING_RADIANCE_LEVEL_TWO_RATE` | `1 / 22` (`≈ 4.545%`) | Rescue probability on a lost 50/50 when `CR = 2` |
| `CAPTURING_RADIANCE_LEVEL_TWO_TOTAL_RATE` | `23 / 44` (`≈ 52.273%`) | Total featured success rate when `CR = 2` (`0.5 + 0.5 * (1/22)`) |
| `WEAPON_TARGET_RATE` | `0.375` | Base target weapon rate (`75%` featured × `50%` chosen weapon) |
| `WEAPON_BASE_RATE` | `0.007` | Base 5★ weapon rate |
| `WEAPON_HARD_PITY` | `80` | Guaranteed 5★ weapon pull |
| `WEAPON_SOFT_PITY_START` | `63` | First pull with increased weapon 5★ rate (`+0.07` per pull = `WEAPON_BASE_RATE * 10`) |

> **Note on `pityAverage` in Settings:** Personal historical pity average is strictly descriptive/informational and does **not** shift `CHARACTER_SOFT_PITY_START` or `WEAPON_SOFT_PITY_START`. Only personal `win50Percent` rates alter the probabilistic projections.

---

## 2. Capturing Radiance State Machine

States: `c ∈ {0, 1, 2, 3}` (default initial state: `1`).

| Current Event | Next State |
| --- | --- |
| Normal guarantee (`guaranteed === true`) | `c` (unchanged; Capturing Radiance does not trigger) |
| Natural 50/50 win | `max(0, c - 1)` |
| 50/50 loss with Capturing Radiance rescue | `1` |
| 50/50 loss without Capturing Radiance rescue | `min(3, c + 1)` |

### Rescue Probability by State (`getCapturingRadianceProbability`)
- `c = 0`: `0` (`0%`)
- `c = 1`: `0` (`0%`)
- `c = 2`: `1 / 22` (`~52.3% total (~4.5% rescue)`)
- `c = 3`: `1` (`100%`)

---

## 3. Worst-Case Cost Rules

- **Character (`getCharacterWorstCaseWishes`):** Simulated copy by copy:
  - If `guaranteed === true`: adds `90 - pity`, sets `guaranteed = false`, preserves `c`.
  - Else if `c === 3`: adds `90 - pity`, resets `c = 1`.
  - Else: adds `180 - pity`, advances `c = min(3, c + 1)`.
  - For subsequent copies, `pity = 0`.
- **Weapon (`calculateWeaponGuaranteedCost`):** Max `1` Fate Point:
  - First copy: `80 - pity` if `fatePoints === 1`, else `160 - pity`.
  - Each additional copy: `160`.
- **Combined Goal (`calculateGoalProjection`):**
  - Convolves character and weapon distributions against a single shared wish budget.
  - `worstCaseWishes = characterWorstCase + weaponWorstCase`.

---

## 4. Daily Pace Formulas

- **`calculateAverageDailyWishChange`:** Requires at least 2 logs on distinct dates. Uses `(latest.primogems - first.primogems) / 160 + latest.directWishes - first.directWishes`, divided by elapsed days, rounded to 2 decimals.
- **`calculateAverageDailyPrimogemChange`:** Requires at least 3 logs (skips the very first snapshot to avoid baseline skew). Uses Primogem-equivalent totals (`primogems + directWishes * 160`), divided by elapsed days, rounded to 2 decimals.

---

## 5. Golden Tests (`lib/calculations.test.ts`)

### Character Scenarios (base rate `0.5`, `r₂ = 1/22`)

| Scenario | Mean | P50 | P80 | P90 | Worst Case |
| --- | ---: | ---: | ---: | ---: | ---: |
| C0 (`pity=0, CR=1, G=false`) | `93.45` | `80` | `150` | `155` | `180` |
| C0 (`pity=0, CR=0, G=false`) | `93.45` | `80` | `150` | `155` | `180` |
| C0 (`pity=0, CR=2, G=false`) | `92.03` | `80` | `149` | `155` | `180` |
| C0 (`pity=0, CR=3, G=false`) | `62.30` | `76` | `79` | `80` | `90` |
| C1 (`pity=0, CR=1, G=false`) | `186.18` | `182` | `235` | `263` | `360` |
| C2 (`pity=0, CR=1, G=false`) | `272.20` | `275` | `329` | `361` | `450` |
| C2 (`pity=40, CR=1, G=true`) | `220.08` | `217` | `272` | `297` | `410` |
| C6 (`pity=0, CR=1, G=false`) | `633.02` | `637` | `719` | `760` | `1080` |

### Weapon & Combined Scenarios (weapon base rate `0.375`)

| Scenario | Mean | P50 | P80 | P90 | Worst Case |
| --- | ---: | ---: | ---: | ---: | ---: |
| Weapon R1 (`pity=0, FP=0`) | `86.53` | `79` | `130` | `133` | `160` |
| Weapon R5 (`pity=0, FP=0`) | `432.66` | `434` | `504` | `538` | `800` |
| C2 + R1 (`pity=0, CR=1, G=false, FP=0`) | `358.73` | `362` | `427` | `455` | `610` |

### Constellation Estimate Helper (`calculateCharacterWishEstimate`)
- `C0` (from none): `94` wishes
- `C6` (from none): `634` wishes
- `C6` (from `C2`): `366` wishes
- `C2` (from `C6`): `0` wishes
