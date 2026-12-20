# Especificación de Cálculos y Probabilidades — Paimon's Ledger

Este documento describe con exactitud toda la lógica matemática, constantes, modelos de probabilidad, reglas de banner y métricas implementadas en **Paimon's Ledger** (versión `1.9.0`).

Su propósito es permitir una **auditoría independiente** (por ejemplo, por otra IA o desarrollador) para verificar si las fórmulas, transiciones de estado y suposiciones coinciden con las mecánicas reales de *Genshin Impact* y detectar posibles errores o mejoras.

---

## Archivos fuente cubiertos

- `lib/calculations.ts` — Constantes, distribuciones de probabilidad, convoluciones, Capturing Radiance, armas, Lightrace, promedios diarios y resumen de cambios.
- `lib/user-profile.ts` — Normalización de estadísticas personales del usuario y cálculo de tasa 50/50.
- `lib/goal-characters.ts` — Cálculo del total de copias de personajes requeridas para una meta.
- `lib/versions.ts` — Fechas, zonas horarias (`Europe/Madrid`) y cálculo de días restantes hasta una versión objetivo.
- `app/dashboard/page.tsx` — Integración de las funciones de proyección con los datos del usuario.

---

## 1. Constantes del modelo

| Constante | Valor | Significado |
|---|---:|---|
| Coste por deseo | `160` | Protogemas necesarias para 1 deseo |
| `CHARACTER_FEATURED_RATE` | `0.5` | Probabilidad base de ganar el 50/50 en banner de personaje |
| `CHARACTER_BASE_RATE` | `0.006` | Probabilidad base de 5★ antes del soft pity en personaje |
| `CHARACTER_HARD_PITY` | `90` | Pity máximo garantizado para 5★ en personaje |
| `CHARACTER_SOFT_PITY_START` | `74` | Tirada en la que empieza el soft pity de personaje |
| `CHARACTER_SOFT_PITY_INCREMENT` | `0.06` | Incremento lineal de probabilidad por tirada desde el soft pity |
| `CAPTURING_RADIANCE_MIN` | `0` | Límite inferior interno |
| `CAPTURING_RADIANCE_MAX` | `3` | Contador máximo (garantía de Capturing Radiance) |
| `CAPTURING_RADIANCE_LEVEL_TWO_RATE` | `0.10` | Probabilidad modelada cuando `CR = 2` |
| `CAPTURING_RADIANCE_LEVEL_TWO_ESTIMATE_MIN` | `0.10` | Mínimo mostrado en UI para `CR = 2` (10%) |
| `CAPTURING_RADIANCE_LEVEL_TWO_ESTIMATE_MAX` | `0.35` | Máximo mostrado en UI para `CR = 2` (35%) |
| `WEAPON_TARGET_RATE` | `0.375` | Probabilidad de obtener el arma deseada al salir un 5★ (75% promocional × 50%) |
| `WEAPON_BASE_RATE` | `0.007` | Probabilidad base de 5★ antes del soft pity en armas |
| `WEAPON_HARD_PITY` | `80` | Pity máximo garantizado para 5★ en armas |
| `WEAPON_SOFT_PITY_START` | `63` | Tirada en la que empieza el soft pity de armas |
| Incremento soft pity armas | `WEAPON_BASE_RATE * 10 = 0.07` | Incremento lineal por tirada desde la tirada 63 |

---

## 2. Conversión de recursos y copias necesarias

### 2.1 Deseos disponibles

- **Para proyecciones probabilísticas y progreso de metas (`availableWishes`):**
  $$\text{primogemWishes} = \left\lfloor \frac{\max(0, \text{primogems})}{160} \right\rfloor$$
  $$\text{availableWishes} = \text{primogemWishes} + \max(0, \text{directWishes})$$
  (Solo deseos enteros.)
- **Para el gráfico de acumulación (`GrowthChart`):**
  $$\text{totalWishes} = \frac{\text{primogems}}{160} + \text{directWishes}$$
  (Deseos fraccionarios para no ocultar ganancias parciales de protogemas.)

### 2.2 Copias requeridas de personaje (`getCharacterCopiesRequired`)

Sean `target` y `current` truncados y acotados a `[0, 6]`:

- Si `currentConstellations === null` (personaje no obtenido):
  $$\text{copias} = \text{target} + 1$$
  *(Ejemplo: objetivo C0 → 1 copia; objetivo C6 → 7 copias.)*
- Si el personaje ya se posee:
  $$\text{copias} = \max(0, \text{target} - \text{current})$$
  *(Ejemplo: C2 → C6 requiere 4 copias; C6 → C2 requiere 0 copias.)*

El total de copias de personaje de una meta es la suma sobre todos los personajes en `goal_characters` (`getGoalCharacterCopies`).

---

## 3. Probabilidad por tirada de obtener un 5★

Función interna: `getCharacterFiveStarProbabilityWithSoftPityStart(pullsSinceFiveStar, softPityStart, softPityIncrement, hardPity, baseRate)`.

Sea $n = \max(1, \lfloor \text{pullsSinceFiveStar} \rfloor + 1)$ el número de la siguiente tirada:

$$P(n) = \begin{cases}
\text{baseRate} & \text{si } n \le \text{softPityStart} - 1 \\
1 & \text{si } n \ge \text{hardPity} \\
\min\big(1,\; \text{baseRate} + \text{softPityIncrement} \cdot (n - (\text{softPityStart} - 1))\big) & \text{en otro caso}
\end{cases}$$

### 3.1 Valores para banner de personaje

- `baseRate = 0.006`, `softPityStart = 74`, `softPityIncrement = 0.06`, `hardPity = 90`.
- Tiradas 1 a 73 (`pullsSinceFiveStar` 0 a 72): $P(n) = 0.006$ (0.6%).
- Tirada 74 (`pullsSinceFiveStar = 73`): $P(74) = 0.006 + 0.06 \cdot 1 = 0.066$ (6.6%).
- Tirada 75: $0.126$ (12.6%).
- ...
- Tirada 89 (`pullsSinceFiveStar = 88`): $P(89) = 0.006 + 0.06 \cdot 16 = 0.966$ (96.6%).
- Tirada 90 (`pullsSinceFiveStar = 89`): $P(90) = 1.0$ (100%).

### 3.2 Valores para banner de armas

- `baseRate = 0.007`, `softPityStart = 63`, `softPityIncrement = 0.07`, `hardPity = 80`.
- Tiradas 1 a 62 (`pullsSinceFiveStar` 0 a 61): $P(n) = 0.007$ (0.7%).
- Tirada 63 (`pullsSinceFiveStar = 62`): $P(63) = 0.007 + 0.07 \cdot 1 = 0.077$ (7.7%).
- Tirada 73 (`pullsSinceFiveStar = 72`): $P(73) = 0.007 + 0.07 \cdot 11 = 0.777$ (77.7%).
- Tirada 77 (`pullsSinceFiveStar = 76`): $\min(1,\; 0.007 + 0.07 \cdot 15) = 1.0$ (100%).
- Tiradas 78 a 80: $1.0$ (100%).

---

## 4. Distribuciones discretas y convolución

Para un pity inicial $p$ acotado a $[0, \text{hardPity} - 1]$ y `remainingPulls = hardPity - p`:

Se construye un array `distribution[k]` para $k = 1 \dots \text{remainingPulls}$ (con `distribution[0] = 0`):

$$\text{survival}_0 = 1$$
$$D[k] = \text{survival}_{k-1} \cdot P(p + k)$$
$$\text{survival}_k = \text{survival}_{k-1} \cdot (1 - P(p + k))$$

Así, $D[k]$ es la probabilidad exacta de obtener el próximo 5★ **exactamente** en la tirada número $k$ adicional.

### 4.1 Operaciones sobre distribuciones

- **Convolución discreta (`convolve(A, B)`):** suma de variables aleatorias independientes:
  $$C[i + j] = \sum_{i, j} A[i] \cdot B[j]$$
- **Esperanza matemática (`expectedPulls(D)`):**
  $$E[X] = \sum_{k=0}^{|D|-1} k \cdot D[k]$$
- **Probabilidad acumulada con presupuesto $B$ (`probabilityWithin(D, B)`):**
  $$P(X \le B) = \min\left(1,\; \sum_{k=0}^{\min(|D|-1, \lfloor B \rfloor)} D[k]\right)$$
- **Percentil (`percentile(D, q)`):** el menor entero $k$ tal que $\sum_{i=0}^{k} D[i] \ge q$. Para el techo al 80% se usa $q = 0.8$.

---

## 5. Modelo de personajes y Capturing Radiance

### 5.1 Probabilidad de activación de Capturing Radiance (`getCapturingRadianceProbability`)

El contador `capturingRadianceCounter` (`CR`) se normaliza al rango entero `[1, 3]`:

| `CR` | Significado en la UI | Probabilidad usada en el modelo | Etiqueta en UI |
|---:|---|---:|---|
| `1` | Sin derrotas consecutivas de 50/50 desde la última victoria de 50/50 | `0` (0%) | `0%` |
| `2` | 1 derrota de 50/50 | `0.10` (10%) | `10%-35%` (estimación no oficial; modelo usa `10%`) |
| `3` | 2 derrotas de 50/50 | `1.0` (100%) | `100%` |

*(Si llega `CR = 0`, se acota a `1` → `0%`.)*

### 5.2 Transiciones de estado por copia (`getCharacterTargetDistribution`)

Se mantiene un mapa `paths: Map<estadoCR, distribución>` que empieza en `{ [counterInicial]: [1] }`.
Para cada copia $c = 1 \dots \text{copies}$ y cada estado `state` en `paths`:

- `currentPity = (c === 1) ? pity : 0`.
- `firstFiveStar = getCharacterFiveStarPullDistribution(currentPity, softPityStart)`.

**Caso A — Primera copia con garantizado normal (`c === 1 && guaranteed === true`):**
- Se obtiene el promocional en `firstFiveStar` con probabilidad `1`.
- El contador `CR` **NO se modifica** (pasa al mismo `state`).
- *Justificación documentada en la app:* ganar mediante garantía normal no cuenta como ganar el 50/50 ni rompe la racha de Capturing Radiance.

**Caso B — No garantizado (50/50):**
Sea `featuredRate` (por defecto `0.5`, o la tasa personal del usuario) y `radianceRate = getCapturingRadianceProbability(state)`:

1. **Gana el 50/50:**
   - Probabilidad: `featuredRate`
   - Coste: `firstFiveStar`
   - Siguiente estado: `CAPTURING_RADIANCE_MIN + 1 = 1` (reinicia la racha).
2. **Pierde el 50/50, pero se activa Capturing Radiance:**
   - Probabilidad: `(1 - featuredRate) * radianceRate`
   - Coste: `firstFiveStar`
   - Siguiente estado: `1` (reinicia la racha).
3. **Pierde el 50/50 y NO se activa Capturing Radiance:**
   - Probabilidad: `(1 - featuredRate) * (1 - radianceRate)`
   - Coste: `convolve(firstFiveStar, getCharacterFiveStarPullDistribution(0, softPityStart))` (un 5★ estándar + un segundo 5★ garantizado desde pity 0).
   - Siguiente estado: `min(3, state + 1)`.

Al terminar las `copies` copias, la distribución final es la suma de todas las distribuciones de `paths.values()`.

### 5.3 Peor caso garantizado de personajes (`getCharacterWorstCaseWishes`)

Para `copies === 0`, devuelve `0`. Para `copies >= 1`:

1. **Primera copia:**
   - Si `guaranteed === true` **o** `CR === 3`: `90 - pity`.
   - En caso contrario: `180 - pity`.
2. **Si `guaranteed === true` Y `CR === 3` Y quedan copias (`copies - 1 > 0`):**
   - La segunda copia también tiene garantía por `CR = 3`: suma `90` (y descuenta 1 de `remainingCopies`).
3. **Resto de copias:**
   - Cada copia adicional suma `2 * 90 = 180`.

### 5.4 Métricas devueltas por `calculateGachaProjection`

- `expectedCharacterWishes`: $E[X]$ sobre la distribución de `targetCharacterCopies`.
- `characterP80Wishes`: percentil 80 de la distribución.
- `characterTargetProbability`: `1` si `copies === 0`, o `probabilityWithin(targetDistribution, availableWishes)`.
- `expectedPromotionalCopies`: suma de $P(\text{copias} \ge c \text{ con } \text{availableWishes})$ para $c = 1 \dots \text{targetCharacterCopies}$.
- `characterWorstCaseWishes`: peor caso exacto descrito en 5.3.
- `guaranteedCharacterCopies`: mayor $c \in [0, \text{targetCharacterCopies}]$ cuyo peor caso $\le \text{availableWishes}$.
- `characterPromoGuaranteed`: `guaranteed || CR === 3`.
- `nextCharacterFiveStar`: $\max(0, 90 - \text{pity})$.
- `missingWorstCase`: $\max(0, \text{characterWorstCaseWishes} - \text{availableWishes})$.

*(Nota: la estimación rápida `calculateCharacterWishEstimate` usada en el formulario de metas usa la copia típica desde pity 0 sin garantía ni CR, con `featuredRate = 0.5`: `Math.ceil(expectedPulls(typicalCopy) * copies)` ≈ `94` deseos para C0, `655` para C6.)*

---

## 6. Modelo de armas (`calculateWeaponGuaranteedCost`)

No utiliza Capturing Radiance. El máximo de Fate Points es **1** (regla vigente desde *Genshin Impact* 5.0).

### 6.1 Distribución por copia (`getWeaponTargetDistribution`)

Sea `firstFiveStar = getWeaponFiveStarPullDistribution(pity, softPityStart)`:

- Si `guaranteed === true` (i.e., `fatePoints === 1` en la primera copia):
  - Distribución = `firstFiveStar`.
- Si no está garantizada (`fatePoints === 0`):
  - `afterLosing = convolve(firstFiveStar, getWeaponFiveStarPullDistribution(0, softPityStart))`
  - Distribución = `targetRate * firstFiveStar + (1 - targetRate) * afterLosing`, donde `targetRate` es `0.375` por defecto (o la tasa personal de armas del usuario).

Para $c$ copias, se convoluciona `firstCopyDistribution` (con `pity` y `fatePoints === 1`) con `c - 1` veces `laterCopyDistribution` (con pity `0` y `fatePoints = 0`).

### 6.2 Peor caso y copias garantizadas

- `firstCopyWorstCase`: `(fatePoints === 1) ? (80 - pity) : (160 - pity)`.
- `worstCaseWishes`: `0` si `targetCopies === 0`, si no: `firstCopyWorstCase + (targetCopies - 1) * 160`.
- `guaranteedCopies`:
  - `0` si `targetCopies === 0` o `availableWishes < firstCopyWorstCase`.
  - Si no: `min(targetCopies, 1 + floor((availableWishes - firstCopyWorstCase) / 160))`.
- `missingWorstCase`: `max(0, worstCaseWishes - availableWishes)`.

---

## 7. Proyección combinada de meta (`calculateGoalProjection`)

Combina personaje y arma compartiendo un **único presupuesto** `availableWishes`:

1. Calcula `characterDistribution` (o `[1]` si `targetCharacterCopies === 0`).
2. Calcula `weaponDistribution` (o `[1]` si `targetWeaponCopies === 0`).
3. Distribución conjunta por independencia:
   $$\text{combinedDistribution} = \text{convolve}(\text{characterDistribution},\; \text{weaponDistribution})$$
4. Resultados:
   - `expectedWishes = expectedPulls(combinedDistribution)`
   - `p80Wishes = percentile(combinedDistribution, 0.8)`
   - `targetProbability = probabilityWithin(combinedDistribution, availableWishes)`
   - `worstCaseWishes = characterWorstCaseWishes + weaponWorstCaseWishes`
   - `missingWorstCase = max(0, worstCaseWishes - availableWishes)`

*(Nota: la proyección combinada no incluye Lightrace.)*

---

## 8. Modelo de Lightrace (`calculateLightraceProjection`)

Modela una senda separada de 50/50 con su propio Fate Point (máximo `1`), sin Capturing Radiance y sin calibración de perfil personal:

- Usa pity duro `90`, soft pity `74`, `featuredRate = 0.5`.
- Primera copia: `getPromotionalCopyDistribution(pity, fatePoints === 1, 0.5)`.
- Copias siguientes: `getPromotionalCopyDistribution(0, false, 0.5)`.
- Peor caso primera copia: `(fatePoints === 1) ? (90 - pity) : (180 - pity)`.
- Peor caso total: `0` si `targetCopies === 0`, si no: `firstCopyWorstCase + (targetCopies - 1) * 180`.
- `guaranteedCopies`: `0` si `targetCopies === 0` o `availableWishes < firstCopyWorstCase`, si no: `min(targetCopies, 1 + floor((availableWishes - firstCopyWorstCase) / 180))`.

---

## 9. Personalización con historial del usuario

Definido en `lib/user-profile.ts` y aplicado en `lib/calculations.ts`.

### 9.1 Tasa personal de éxito (`getWin50Percent`)

1. Si `win50Percent` está definido y es finito, se acota a `[0, 100]`.
2. Si no, y `win50Wins` y `win50Attempts` están definidos con `win50Attempts > 0` y `win50Wins <= win50Attempts`:
   $$\text{win50Percent} = \frac{\text{win50Wins}}{\text{win50Attempts}} \times 100$$
3. En caso contrario devuelve `undefined` y se usa la tasa por defecto (`0.5` en personajes, `0.375` en armas).

### 9.2 Calibración del pity promedio (`getSoftPityStartForAverage` / `getWeaponSoftPityStartForAverage`)

Cuando el usuario define `pityAverage > 0`:

1. Se acota `targetAverage` a `[1, hardPity]`.
2. Se busca por **bisección (40 iteraciones)** el valor continuo `softPityStart` en `[1, hardPity]` tal que:
   $$E\big[\text{tiradas hasta 5★ desde pity 0 con } \text{softPityStart}\big] \approx \text{targetAverage}$$
3. **Se mantienen fijos** `baseRate`, `softPityIncrement` y `hardPity`; solo se desplaza el punto de inicio del soft pity.

---

## 10. Estadísticas temporales y resúmenes de cambio

### 10.1 Cambio diario medio en deseos (`calculateAverageDailyWishChange`)

- Requiere al menos `2` registros en fechas distintas y válidas (`elapsedDays > 0`).
- Ordena cronológicamente y compara el **primero** y el **último**:
  $$\frac{\frac{\text{primos}_{\text{último}} - \text{primos}_{\text{primero}}}{160} + (\text{wishes}_{\text{último}} - \text{wishes}_{\text{primero}})}{\text{elapsedDays}}$$
- Redondea a 2 decimales.

### 10.2 Ritmo diario de protogemas (`calculateAverageDailyPrimogemChange`)

- **Usado en el KPI "Daily Pace" del Dashboard.**
- Requiere al menos **`3` registros** (`logs.length < 3` devuelve `null`).
- Ordena cronológicamente e **ignora intencionadamente el primer registro** (`chronologicalLogs[1]` hasta `chronologicalLogs[last]`), porque el primer snapshot suele representar el saldo acumulado inicial y distorsionaría el ritmo diario.
- Solo considera `primogems` (no incluye deseos directos):
  $$\text{round}_2\left(\frac{\text{primos}_{\text{último}} - \text{primos}_{\text{segundo}}}{\text{elapsedDays}}\right)$$

### 10.3 Resumen de cambio entre entradas consecutivas (`summarizeBalanceChange`)

Usado en *Recent Entries* (Dashboard) y en el *Logbook*.

- `deltaPrimogems = current.primos - (previous?.primos ?? 0)`
- `deltaWishes = current.wishes - (previous?.wishes ?? 0)`
- Clasificación:
  - `'gain'`: hay al menos un delta `> 0` y ninguno `< 0`.
  - `'spend'`: hay al menos un delta `< 0` y ninguno `> 0`.
  - `'mixed'`: un delta es `> 0` y el otro es `< 0` (por ejemplo, convertir protogemas a deseos).
  - `'none'`: ambos deltas son `0`.

### 10.4 Cuenta atrás de versión (`getTargetVersionTiming` en `lib/versions.ts`)

- Usa la fecha actual en la zona horaria **`Europe/Madrid`**.
- Compara contra la primera fase (`startsOn`) y la última fase (`endsOn`) de la versión objetivo:
  - `'upcoming'` si `today < firstPhase.startsOn`
  - `'past'` si `today > lastPhase.endsOn`
  - `'current'` en otro caso.
- `daysRemaining = ceil((Date.parse(startsOn + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86_400_000)`.

---

## 11. Puntos clave para revisar en la auditoría

Para facilitar la revisión por parte de otra IA, estos son los puntos con mayor probabilidad de contener suposiciones discutibles o edge cases:

1. **Mecánica de Capturing Radiance (sección 5.1 y 5.2):**
   - El modelo usa escala `CR ∈ {1, 2, 3}` (1 = 0%, 2 = 10%, 3 = 100%).
   - Cuando se gana un 50/50 o salta CR, el contador se **reinicia directamente a `1`** (en vez de decrementar en 1).
   - Cuando se pierde el 50/50 y NO salta CR, el contador sube en `+1` (tope `3`).
   - Cuando `CR = 2`, se usa un `10%` fijo como valor conservador dentro del rango comunitario estimado `10%-35%`.
   - ¿Coincide con el comportamiento empírico más aceptado en *Genshin Impact* 5.0+?
2. **Soft pity de armas (sección 3.2):**
   - Se usa incremento lineal `0.07` (`WEAPON_BASE_RATE * 10`) desde la tirada 63, lo que alcanza `100%` en la tirada 77 (algunos modelos comunitarios usan un cambio de pendiente en la tirada 74 con `+0.035` y tope en 80).
3. **Calibración personal de pity promedio (sección 9.2):**
   - Al desplazar `softPityStart` de forma continua con `baseRate` e incremento fijos, ¿se distorsiona la forma de la cola si el usuario tiene un `pityAverage` muy bajo (p. ej., 30) o muy alto (p. ej., 78)?
   - Además, cuando `softPityStart` no es entero, `nextPull <= softPityStart - 1` funciona como umbral continuo en la comparación numérica, pero el primer salto puede no ser `0.06` exacto.
4. **Probabilidad de `CR = 3` combinada con `win50Percent` personal (sección 5.2):**
   - Si el usuario tiene `win50Percent = 40%`, la probabilidad efectiva de conseguir el personaje promocional en el primer 5★ con `CR = 3` es `0.40 + 0.60 * 1.0 = 1.0` (100% — correcto).
5. **Peor caso de `calculateGoalProjection`:**
   - Asume correctamente que la suma de los peores casos independientes (`characterWorstCase + weaponWorstCase`) es el peor caso conjunto, ya que comparten el mismo presupuesto.
6. **Cálculo de `expectedPromotionalCopies` (sección 5.4):**
   - Usa la identidad $E[\min(N, X)] = \sum_{c=1}^{N} P(X \ge c)$, lo cual es matemáticamente exacto.
7. **Función sin uso (`calculateCharactersWishEstimate` en `lib/calculations.ts`):**
   - Actualmente devuelve la suma de **copias**, no de deseos; no se usa en la interfaz (se usa `getGoalCharacterCopies` de `lib/goal-characters.ts`), pero su nombre puede inducir a confusión.
8. **Límite de `availableWishes` en `calculateGoalProjection`:**
   - `primogems` se convierte con `floor(primogems / 160)` antes de pasar a las distribuciones, por lo que `159` protogemas sobrantes no cuentan como tirada parcial.
9. **Daily Pace (`calculateAverageDailyPrimogemChange`):**
   - Ignora el primer registro y los `directWishes`, por lo que si un usuario convierte protogemas en deseos entre el segundo y el último registro, el ritmo diario de protogemas puede verse negativo aunque sus deseos totales hayan subido.
10. **Lightrace (`calculateLightraceProjection`):**
    - Actualmente implementado y probado en `lib/calculations.ts`, pero no está expuesto en la proyección combinada ni en las tarjetas del Dashboard.
